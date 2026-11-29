"""Convert the authored AI-literacy course into a reproducible curriculum package.

The package is authoring data, not runtime content: Markdown chapters plus a
manifest that declares stage, grade band, objectives and knowledge points. This
converter archives the exact source bytes (by hash), packs the Markdown into the
bounded block schema the importer already validates, and writes the same
course/chapter/release JSON shape as ``markdown_import.py``. It never touches the
database.

Editing rules mirror the rest of the content pipeline: changing a chapter creates
a new revision; an unchanged chapter keeps its revision number.
"""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

from app.modules.content.markdown_import import (
    markdown_blocks,
    normalize_markdown,
    write_json,
)
from app.modules.content.package import PackageValidationError, canonical_json
from app.modules.identity.models import Stage

BASE_KEY = "ai-literacy-k12-v1"
COURSE_SLUG = "ai-literacy-k12"
CONVERSION = "ai-literacy-v1"
MANIFEST_SCHEMA = "k12.ai-literacy.manifest.v1"
COURSE_SCHEMA = "k12.content.course.v1"
CHAPTER_SCHEMA = "k12.content.chapter-blocks.v1"
RELEASE_SCHEMA = "k12.content.release.v1"

STAGE_BOUNDS: dict[str, tuple[int, int]] = {
    Stage.PRIMARY_LOWER.value: (1, 3),
    Stage.PRIMARY_UPPER.value: (4, 6),
    Stage.JUNIOR.value: (7, 9),
    Stage.SENIOR.value: (10, 12),
}
STAGE_LABEL = {
    Stage.PRIMARY_LOWER.value: "小学低段",
    Stage.PRIMARY_UPPER.value: "小学高段",
    Stage.JUNIOR.value: "初中",
    Stage.SENIOR.value: "高中",
}
# (min, max) Chinese characters per chapter body. Bands are deliberately a little
# wider than the authoring target so a good chapter is not rejected for ±10%.
HAN_BANDS: dict[str, tuple[int, int]] = {
    Stage.PRIMARY_LOWER.value: (1800, 3400),
    Stage.PRIMARY_UPPER.value: (2800, 4400),
    Stage.JUNIOR.value: (3400, 5400),
    Stage.SENIOR.value: (4000, 6600),
}
REQUIRED_SECTIONS = (
    "学习目标",
    "情境导入",
    "知识讲解",
    "动手实践",
    "常见误区",
    "自测与思考",
    "本章小结",
    "来源与改编说明",
)
SLUG_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
SHA_RE = re.compile(r"^[0-9a-f]{64}$")
HAN_RE = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff]")
LINK_RE = re.compile(r"https?://", re.IGNORECASE)
HTML_RE = re.compile(r"<[A-Za-z]")
FENCE_RE = re.compile(r"^\s{0,3}(`{3,}|~{3,})")

CH_KEYS = {
    "id",
    "stable_slug",
    "order_index",
    "stage",
    "grade_min",
    "grade_max",
    "title",
    "estimated_minutes",
    "modules",
    "framework_ref",
    "objectives",
    "knowledge_points",
    "markdown_path",
    "source_note",
}
KP_KEYS = {"slug", "name", "topic", "description"}


def _fail(message: str, where: str) -> PackageValidationError:
    return PackageValidationError(message, where=where)


def _safe_relative(value: str) -> bool:
    if not value or value.startswith("/") or ".." in value.split("/"):
        return False
    return all(part not in {"", "."} for part in value.split("/"))


def _han_chars(text: str) -> int:
    return len(HAN_RE.findall(text))


def _check_text(value, *, where: str, field: str, low: int, high: int) -> str:
    if not isinstance(value, str):
        raise _fail(f"{field} must be a string", where)
    cleaned = value.strip()
    if not low <= len(cleaned) <= high:
        raise _fail(f"{field} length must be {low}-{high}, got {len(cleaned)}", where)
    return cleaned


def _split_sections(text: str, where: str) -> tuple[str, list[tuple[str, str]]]:
    """Split a chapter into its H1 title and ordered ``##`` sections."""

    lines = text.splitlines()
    fence = None
    title = None
    sections: list[tuple[str, list[str]]] = []
    current = None
    for line in lines:
        marker = FENCE_RE.match(line)
        if marker:
            fence = None if fence else marker.group(1)[0]
        if fence is None:
            if title is None and line.startswith("# "):
                title = line[2:].strip()
                continue
            if line.startswith("## "):
                current = [line[3:].strip(), []]
                sections.append((current[0], current[1]))
                continue
        if current is not None:
            current[1].append(line)
        elif title is not None and line.strip():
            raise _fail("chapter preamble must be empty after the H1 title", where)
    if not title:
        raise _fail("chapter must start with a single H1 title", where)
    if fence:
        raise _fail("unclosed Markdown code fence", where)
    result = [(name, "\n".join(body).strip()) for name, body in sections]
    if not result:
        raise _fail("chapter has no ## sections", where)
    return title, result


def _validate_manifest(manifest: dict, root: Path) -> tuple[dict, list[dict]]:
    where = "source/manifest.json"
    if not isinstance(manifest, dict):
        raise _fail("manifest must be a JSON object", where)
    if set(manifest) != {"schema_version", "release", "course", "chapters"}:
        raise _fail("manifest keys must be exactly schema_version/release/course/chapters", where)
    if manifest["schema_version"] != MANIFEST_SCHEMA:
        raise _fail(f"unsupported manifest schema_version: {manifest['schema_version']!r}", where)

    release = manifest["release"]
    if not isinstance(release, dict) or set(release) != {
        "release_key_base",
        "description",
        "license_code",
        "license_notes",
    }:
        raise _fail(
            "release must declare release_key_base/description/license_code/license_notes",
            where,
        )
    if release["license_code"] != "UNKNOWN":
        raise _fail(
            "this package must stay UNKNOWN: upstream content has no redistribution licence",
            where,
        )
    _check_text(release["description"], where=where, field="release.description", low=5, high=2000)
    _check_text(
        release["license_notes"], where=where, field="release.license_notes", low=2, high=200
    )
    course = manifest["course"]
    if not isinstance(course, dict) or set(course) != {
        "stable_slug",
        "title",
        "topic",
        "description",
        "upstream",
    }:
        raise _fail("course must declare stable_slug/title/topic/description/upstream", where)
    if course["stable_slug"] != COURSE_SLUG:
        raise _fail(f"course slug must be {COURSE_SLUG!r}", where)
    for field, high in (("title", 200), ("topic", 200), ("description", 2000)):
        _check_text(course[field], where=where, field=f"course.{field}", low=2, high=high)
    if not isinstance(course["upstream"], list) or not course["upstream"]:
        raise _fail("course.upstream must be a non-empty list", where)
    for item in course["upstream"]:
        if not isinstance(item, dict) or not {
            "id",
            "repo",
            "ref",
            "url",
            "license",
            "retrieved_at",
            "usage",
        } <= set(item):
            raise _fail(
                "each upstream entry needs id/repo/ref/url/license/retrieved_at/usage", where
            )

    chapters = manifest["chapters"]
    if not isinstance(chapters, list) or len(chapters) != 16:
        raise _fail("the course must declare exactly 16 chapters", where)
    seen_slugs: set[str] = set()
    seen_kps: set[str] = set()
    per_stage: dict[str, int] = {stage: 0 for stage in STAGE_BOUNDS}
    for index, chapter in enumerate(chapters, 1):
        item_where = f"{where}#{index}"
        if not isinstance(chapter, dict) or set(chapter) != CH_KEYS:
            raise _fail(f"chapter keys must be exactly {sorted(CH_KEYS)}", item_where)
        _check_text(chapter["id"], where=item_where, field="id", low=2, high=80)
        slug = _check_text(
            chapter["stable_slug"], where=item_where, field="stable_slug", low=2, high=120
        )
        if not SLUG_RE.match(slug):
            raise _fail(f"stable_slug is not a slug: {slug!r}", item_where)
        if slug in seen_slugs:
            raise _fail(f"duplicate chapter stable_slug: {slug}", item_where)
        seen_slugs.add(slug)
        if chapter["order_index"] != index:
            raise _fail("order_index must run 1..16 in manifest order", item_where)
        stage = chapter["stage"]
        if stage not in STAGE_BOUNDS:
            raise _fail(f"unknown stage: {stage!r}", item_where)
        per_stage[stage] += 1
        low, high = STAGE_BOUNDS[stage]
        grade_min, grade_max = chapter["grade_min"], chapter["grade_max"]
        if not (isinstance(grade_min, int) and isinstance(grade_max, int)):
            raise _fail("grade_min/grade_max must be integers", item_where)
        if grade_min < low or grade_max > high or grade_min > grade_max:
            raise _fail(f"grade range must stay inside {low}-{high}", item_where)
        _check_text(chapter["title"], where=item_where, field="title", low=2, high=200)
        if (
            not isinstance(chapter["estimated_minutes"], int)
            or not 5 <= chapter["estimated_minutes"] <= 120
        ):
            raise _fail("estimated_minutes must be 5-120", item_where)
        modules = chapter["modules"]
        if (
            not isinstance(modules, list)
            or not modules
            or not all(isinstance(m, str) and m.strip() for m in modules)
        ):
            raise _fail("modules must be a non-empty list of strings", item_where)
        _check_text(
            chapter["framework_ref"], where=item_where, field="framework_ref", low=2, high=200
        )
        objectives = chapter["objectives"]
        if not isinstance(objectives, list) or len(objectives) != 3:
            raise _fail("every chapter needs exactly three objectives", item_where)
        for objective in objectives:
            _check_text(objective, where=item_where, field="objective", low=2, high=200)
        kps = chapter["knowledge_points"]
        if not isinstance(kps, list) or len(kps) != 3:
            raise _fail("every chapter needs exactly three knowledge points", item_where)
        for kp in kps:
            if not isinstance(kp, dict) or set(kp) != KP_KEYS:
                raise _fail(
                    "knowledge point keys must be exactly slug/name/topic/description", item_where
                )
            kp_slug = _check_text(kp["slug"], where=item_where, field="kp.slug", low=2, high=120)
            if not SLUG_RE.match(kp_slug):
                raise _fail(f"knowledge point slug is not a slug: {kp_slug!r}", item_where)
            if kp_slug in seen_kps:
                raise _fail(f"duplicate knowledge point slug: {kp_slug}", item_where)
            seen_kps.add(kp_slug)
            _check_text(kp["name"], where=item_where, field="kp.name", low=2, high=200)
            _check_text(kp["topic"], where=item_where, field="kp.topic", low=2, high=200)
            _check_text(
                kp["description"], where=item_where, field="kp.description", low=2, high=4000
            )
        markdown_path = _check_text(
            chapter["markdown_path"], where=item_where, field="markdown_path", low=3, high=400
        )
        if not markdown_path.startswith("source/chapters/") or not _safe_relative(markdown_path):
            raise _fail("markdown_path must be a safe path under source/chapters/", item_where)
        if not (root / markdown_path).is_file():
            raise _fail(f"declared Markdown file is missing: {markdown_path}", item_where)
        _check_text(chapter["source_note"], where=item_where, field="source_note", low=2, high=400)
    for stage, count in per_stage.items():
        if count != 4:
            raise _fail(f"stage {stage} needs four chapters, got {count}", where)
    return course, chapters


def chinese_chars(text: str) -> int:
    return _han_chars(text)


def _chapter_blocks(
    chapter: dict, title: str, sections: list[tuple[str, str]]
) -> tuple[list[dict], str]:
    if title != chapter["title"].strip():
        raise _fail(
            f"H1 title {title!r} does not match manifest title {chapter['title']!r}",
            chapter["markdown_path"],
        )
    names = [name for name, _ in sections]
    if tuple(names) != REQUIRED_SECTIONS:
        raise _fail(
            f"sections must be exactly {list(REQUIRED_SECTIONS)}, got {names}",
            chapter["markdown_path"],
        )
    empty = [name for name, body in sections if not body.strip()]
    if empty:
        raise _fail(f"required sections are empty: {empty}", chapter["markdown_path"])
    where = chapter["markdown_path"]
    # The source headings are the reader's structure, so pack them back into the
    # Markdown blocks instead of dropping the ``##`` lines during the split.
    body = "\n\n".join(f"## {name}\n\n{text}" for name, text in sections[:-1])
    if not body.strip():
        raise _fail("chapter body is empty", where)
    stage = chapter["stage"]
    low, high = HAN_BANDS[stage]
    chars = _han_chars(body)
    if not low <= chars <= high:
        raise _fail(
            f"body has {chars} Chinese characters; {stage} expects {low}-{high}",
            where,
        )
    if LINK_RE.search(body):
        raise _fail("chapter body must not contain external links", where)
    if HTML_RE.search(body):
        raise _fail("chapter body must not contain HTML tags", where)
    if stage != Stage.SENIOR.value and "```" in body:
        raise _fail("only senior chapters may contain fenced blocks", where)

    paragraphs = [
        f"第 {chapter['order_index']} 课 · {STAGE_LABEL[stage]} {chapter['grade_min']}–"
        f"{chapter['grade_max']} 年级 · 建议 {chapter['estimated_minutes']} 分钟。"
        f"本课对应：{chapter['framework_ref']}。先读情境，再动手，最后用自己的话复述一遍。"
    ]
    blocks: list[dict] = [{"type": "TITLE", "text": chapter["title"].strip()}]
    blocks.extend({"type": "PARAGRAPH", "text": text} for text in paragraphs)
    blocks.extend(markdown_blocks(body))

    source_note = sections[-1][1].strip()
    callout = (
        "本课属于《人工智能通识课》，课程框架改编自 Datawhale《面向中小学的人工智能通识课程》"
        "（CC BY-NC-SA 4.0；本项目仅作非商业比赛演示，改编部分以相同方式共享），正文为原创改写。"
        f"{source_note} 本课未经人工教学审校。"
    ).strip()
    blocks.append({"type": "CALLOUT", "title": "来源与改编说明", "text": callout[:4000]})
    return blocks, body


def _previous_chapter(course_path: Path, slug: str) -> dict | None:
    if not course_path.is_file():
        return None
    payload = json.loads(course_path.read_text(encoding="utf-8"))
    for chapter in payload.get("chapters", []):
        if chapter.get("stable_slug") == slug:
            return chapter
    return None


def convert_ai_literacy(source_dir: Path, output_dir: Path) -> dict:
    """Validate the authored sources and write the importable package in place."""

    root = Path(source_dir).resolve()
    out = Path(output_dir).resolve()
    manifest_path = root / "source" / "manifest.json"
    if not manifest_path.is_file():
        raise _fail("manifest is missing", "source/manifest.json")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    course_data, chapters = _validate_manifest(manifest, root)

    course_path = out / "courses" / COURSE_SLUG / "course.json"
    chapter_specs: list[dict] = []
    knowledge_points: list[dict] = []
    inventory_chapters: list[dict] = []
    total_han = 0

    for chapter in chapters:
        markdown_path = chapter["markdown_path"]
        source_file = root / markdown_path
        raw = source_file.read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        normalized = normalize_markdown(raw.decode("utf-8-sig"))
        title, sections = _split_sections(normalized, markdown_path)
        blocks, body = _chapter_blocks(chapter, title, sections)
        chars = _han_chars(body)
        total_han += chars

        kp_slugs = [kp["slug"] for kp in chapter["knowledge_points"]]
        knowledge_points.extend(
            {
                "slug": kp["slug"],
                "name": kp["name"].strip(),
                "topic": kp["topic"].strip(),
                "description": kp["description"].strip(),
            }
            for kp in chapter["knowledge_points"]
        )
        source = {
            "source_commit": None,
            "source_path": markdown_path,
            "original_sha256": digest,
            "conversion": CONVERSION,
        }
        previous = _previous_chapter(course_path, chapter["stable_slug"])
        revision = 1
        if previous is not None:
            previous_revision = int(previous.get("revision", 1))
            previous_body_path = course_path.parent / str(previous.get("content_file", ""))
            same = (
                previous.get("title") == chapter["title"].strip()
                and previous.get("stage") == chapter["stage"]
                and previous.get("grade_min") == chapter["grade_min"]
                and previous.get("grade_max") == chapter["grade_max"]
                and previous.get("objectives") == [item.strip() for item in chapter["objectives"]]
                and previous.get("knowledge_points") == kp_slugs
                and previous.get("source") == source
                and previous_body_path.is_file()
                and json.loads(previous_body_path.read_text(encoding="utf-8")).get("blocks")
                == blocks
            )
            revision = previous_revision if same else previous_revision + 1

        content_file = f"chapters/{chapter['stable_slug']}-r{revision}.json"
        write_json(
            course_path.parent / content_file,
            {
                "schema_version": CHAPTER_SCHEMA,
                "chapter": chapter["stable_slug"],
                "revision": revision,
                "blocks": blocks,
                "observed_knowledge_point_marks": kp_slugs,
            },
        )
        chapter_specs.append(
            {
                "stable_slug": chapter["stable_slug"],
                "revision": revision,
                "order_index": chapter["order_index"],
                "title": chapter["title"].strip(),
                "stage": chapter["stage"],
                "grade_min": chapter["grade_min"],
                "grade_max": chapter["grade_max"],
                "objectives": [item.strip() for item in chapter["objectives"]],
                "knowledge_points": kp_slugs,
                "license_code": "UNKNOWN",
                "license_notes": (
                    "框架改编自 Datawhale 中小学 AI 通识课（CC BY-NC-SA 4.0）；"
                    "正文原创改写；仅非商业比赛演示，未作人工教学审校。"
                ),
                "source": source,
                "content_file": content_file,
            }
        )
        inventory_chapters.append(
            {
                "stable_slug": chapter["stable_slug"],
                "title": chapter["title"].strip(),
                "stage": chapter["stage"],
                "order_index": chapter["order_index"],
                "han_chars": chars,
                "markdown_path": markdown_path,
                "sha256": digest,
            }
        )

    chapter_specs.sort(key=lambda item: item["order_index"])
    course = {
        "schema_version": COURSE_SCHEMA,
        "stable_slug": COURSE_SLUG,
        "title": course_data["title"].strip(),
        "topic": course_data["topic"].strip(),
        "description": course_data["description"].strip(),
        "knowledge_points": knowledge_points,
        "chapters": chapter_specs,
    }
    write_json(course_path, course)
    fingerprint = hashlib.sha256(canonical_json([course]).encode("utf-8")).hexdigest()[:12]
    release_key = f"{BASE_KEY}-{fingerprint}"
    write_json(
        out / "release.json",
        {
            "schema_version": RELEASE_SCHEMA,
            "release_key": release_key,
            "source_kind": "NEW_SOURCE",
            "is_test_fixture": False,
            "local_demo_visible": True,
            "description": manifest["release"]["description"].strip(),
            "license_code": "UNKNOWN",
            "license_notes": manifest["release"]["license_notes"].strip(),
            "course_files": [f"courses/{COURSE_SLUG}/course.json"],
        },
    )
    write_json(
        out / "inventory.json",
        {
            "release_key": release_key,
            "course": COURSE_SLUG,
            "courses": 1,
            "chapter_versions": len(chapter_specs),
            "stages": {
                stage: sum(1 for item in chapter_specs if item["stage"] == stage)
                for stage in STAGE_BOUNDS
            },
            "body_han_chars": total_han,
            "chapters": inventory_chapters,
            "upstream": course_data["upstream"],
        },
    )
    return {
        "release_key": release_key,
        "chapters": len(chapter_specs),
        "knowledge_points": len(knowledge_points),
        "body_han_chars": total_han,
    }


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


__all__ = [
    "BASE_KEY",
    "CONVERSION",
    "COURSE_SLUG",
    "HAN_BANDS",
    "REQUIRED_SECTIONS",
    "convert_ai_literacy",
    "chinese_chars",
    "sha256_bytes",
]
