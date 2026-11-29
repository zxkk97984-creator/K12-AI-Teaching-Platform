"""The authored AI-literacy package stays complete, reproducible and demo-visible."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest
from sqlalchemy import func, select

from app.modules.content.ai_literacy_import import (
    HAN_BANDS,
    REQUIRED_SECTIONS,
    chinese_chars,
    convert_ai_literacy,
)
from app.modules.content.importer import import_package
from app.modules.content.models import (
    ChapterRevision,
    ContentProfile,
    Course,
    KnowledgePoint,
    LicenseCode,
    Stage,
)
from app.modules.content.package import PackageValidationError, load_package
from app.modules.content.schemas import BlockType, ViewerScope
from app.modules.content.service import visible_courses

ROOT = Path(__file__).resolve().parents[2] / "curriculum/source/imported/ai-literacy-k12-v1"


def _copy_sources(tmp_path: Path) -> Path:
    shutil.copytree(ROOT / "source", tmp_path / "source")
    return tmp_path


def _chapter_body(chapter) -> str:
    return "\n".join(
        block.text or "" for block in chapter.blocks if block.type is BlockType.MARKDOWN
    )


def test_package_is_complete_and_reproducible(tmp_path):
    package = load_package(ROOT)
    assert package.release.license_code is LicenseCode.UNKNOWN
    assert package.release.local_demo_visible is True
    assert package.release.is_test_fixture is False
    assert len(package.chapters) == 16
    assert {chapter.spec.stage for chapter in package.chapters} == set(Stage)
    for stage in Stage:
        assert sum(1 for chapter in package.chapters if chapter.spec.stage is stage) == 4
    knowledge_points = {
        point.slug for chapter in package.chapters for point in chapter.knowledge_points
    }
    assert len(knowledge_points) == 48

    for chapter in package.chapters:
        assert len(chapter.spec.objectives) == 3
        assert len(chapter.spec.knowledge_points) == 3
        assert chapter.blocks[0].type is BlockType.TITLE
        assert chapter.blocks[-1].type is BlockType.CALLOUT
        assert chapter.blocks[-1].title == "来源与改编说明"
        body = _chapter_body(chapter)
        for section in REQUIRED_SECTIONS[:-1]:
            assert f"## {section}" in body
        assert "http://" not in body and "https://" not in body
        low, high = HAN_BANDS[chapter.spec.stage.value]
        chars = chinese_chars(body)
        assert low <= chars <= high, f"{chapter.spec.stable_slug}: {chars} chars"

    inventory = json.loads((ROOT / "inventory.json").read_text(encoding="utf-8"))
    assert inventory["chapter_versions"] == 16
    assert inventory["body_han_chars"] >= 55_000
    assert inventory["body_han_chars"] <= 90_000
    assert set(inventory["stages"].values()) == {4}

    work = _copy_sources(tmp_path)
    first = convert_ai_literacy(work, work)
    second = convert_ai_literacy(work, work)
    assert second == first
    converted = load_package(work)
    assert len(converted.chapters) == 16
    assert {chapter.spec.stage for chapter in converted.chapters} == set(Stage)
    # Revision numbers legitimately differ between the checked-in package and a
    # fresh conversion; the rendered content must not.
    repo_by_slug = {chapter.spec.stable_slug: chapter for chapter in package.chapters}
    for chapter in converted.chapters:
        original = repo_by_slug[chapter.spec.stable_slug]
        assert [(block.type, block.text) for block in chapter.blocks] == [
            (block.type, block.text) for block in original.blocks
        ]


@pytest.mark.parametrize("mutation", ["missing-section", "external-link", "wrong-chars"])
def test_bad_chapter_is_rejected_before_output(tmp_path, mutation):
    source = _copy_sources(tmp_path)
    manifest = json.loads((source / "source/manifest.json").read_text(encoding="utf-8"))
    chapter = source / manifest["chapters"][0]["markdown_path"]
    text = chapter.read_text(encoding="utf-8")
    if mutation == "missing-section":
        text = text.replace("## 常见误区", "## 常见错误")
    elif mutation == "external-link":
        text = text.replace("## 情境导入", "## 情境导入\n\n参考链接：https://example.com/ai", 1)
    else:
        text = "# 与 manifest 不一致的标题\n\n## 学习目标\n\n- 一项\n"
    chapter.write_text(text, encoding="utf-8")
    with pytest.raises(PackageValidationError):
        convert_ai_literacy(source, tmp_path / "converted")
    assert not (tmp_path / "converted").exists()


@pytest.mark.asyncio
async def test_import_is_idempotent_and_stage_scoped(content_session):
    package = load_package(ROOT)
    created = await import_package(content_session, package, dry_run=False)
    assert created.counters["courses_created"] == 1
    assert created.counters["revisions_created"] == 16
    again = await import_package(content_session, package, dry_run=False)
    assert again.counters["revisions_created"] == 0
    assert await content_session.scalar(select(func.count()).select_from(ChapterRevision)) == 16
    assert await content_session.scalar(select(func.count()).select_from(Course)) == 1
    assert await content_session.scalar(select(func.count()).select_from(KnowledgePoint)) == 48

    for stage in Stage:
        viewer = ViewerScope(stage=stage, grade=None, profile=ContentProfile.DEVELOPMENT)
        courses = await visible_courses(content_session, viewer)
        assert len(courses) == 1
        course = courses[0]
        assert course.slug == "ai-literacy-k12"
        assert len(course.chapters) == 4
        assert {chapter.stage for chapter in course.chapters} == {stage}
        assert [chapter.order_index for chapter in course.chapters] == sorted(
            chapter.order_index for chapter in course.chapters
        )
        assert all(not chapter.is_test_fixture for chapter in course.chapters)
        assert all("本地学习讲义" in (chapter.content_notice or "") for chapter in course.chapters)
        formal = ViewerScope(stage=stage, grade=None, profile=ContentProfile.FORMAL)
        assert await visible_courses(content_session, formal) == []
