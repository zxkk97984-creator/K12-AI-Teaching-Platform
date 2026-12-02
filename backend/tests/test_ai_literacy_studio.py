"""AI literacy studio: package boundaries, chapter binding and student catalogues."""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

import httpx
import pytest
from bs4 import BeautifulSoup
from sqlalchemy import select

from app.main import create_app
from app.modules.content.importer import import_package
from app.modules.content.package import load_package
from app.modules.identity.models import UserRole
from app.modules.interactive.learning_bundle import import_learning_activities, package_bytes
from app.modules.interactive.package import build_document, read_package
from app.modules.resources.models import Resource
from tests.identity_helpers import create_synthetic_user, login

ROOT = Path(__file__).resolve().parents[2] / "curriculum/interactive/ai-literacy-studio-v1"
COURSES = ROOT.parents[1] / "source/imported/ai-literacy-k12-v1"
ITEMS = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8"))["items"]


def test_catalogue_has_five_items_per_stage_and_purpose() -> None:
    import tinycss2

    counts = Counter()
    lower_game_titles: list[str] = []
    lower_game_covers: set[bytes] = set()
    for item in ITEMS:
        folder = ROOT / item["folder"]
        source = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
        raw = package_bytes(folder)
        assert raw == package_bytes(folder)
        files, manifest = read_package(raw, "studio.zip", default=source)
        counts[manifest.stage, manifest.purpose] += 1
        assert manifest.stage == item["stage"]
        assert item["course_slug"] == "ai-literacy-k12"
        assert item["chapter_slug"].startswith("ch-")
        document = build_document(
            files,
            manifest,
            (ROOT.parents[2] / "backend/app/modules/interactive/bridge.js").read_text(
                encoding="utf-8"
            ),
        )
        assert "connect-src 'none'" in document
        soup = BeautifulSoup(document, "html.parser")
        assert not soup.select("script[src], iframe, form")
        for style_tag in soup.select("style"):
            if style_tag.string:
                nodes = tinycss2.parse_stylesheet(style_tag.string, skip_comments=True)
                assert not any(node.type == "error" for node in nodes), (
                    f"{manifest.content_key} has invalid CSS"
                )
        assert "合成教学数据" in document and "未经人工教学审校" in document
        assert manifest.purpose in {"GAME", "EXPERIMENT"}
        assert len(manifest.scenes) == len(manifest.prompts) == 4
        assert manifest.capabilities == ["SCENES", "CHECKPOINTS", "COMPLETION"]
        assert "确认完成" in document or "领取发现徽章" in document
        if manifest.stage == "PRIMARY_LOWER" and manifest.purpose == "GAME":
            lower_game_titles.append(manifest.title)
            lower_game_covers.add(files["assets/cover.svg"])
    assert len(ITEMS) == 40
    assert len(lower_game_covers) == 5
    assert "语音小管家：听话帮帮忙" in lower_game_titles
    assert "涂鸦猜猜乐：神笔小 AI" in lower_game_titles
    assert "AI 垃圾分类小卫士：环保小分队" in lower_game_titles
    assert "动物猜猜树：3 步锁定小伙伴" in lower_game_titles
    assert "隐私防御盾：守护我的小秘密" in lower_game_titles
    for stage in ["PRIMARY_LOWER", "PRIMARY_UPPER", "JUNIOR", "SENIOR"]:
        assert counts[stage, "LESSON"] == 0
        assert counts[stage, "GAME"] == 5
        assert counts[stage, "EXPERIMENT"] == 5


@pytest.mark.asyncio
async def test_import_binds_chapters_and_preserves_student_boundaries(
    test_settings, content_session, tmp_path
) -> None:
    settings = test_settings.model_copy(
        update={"resource_storage_root": str(tmp_path / "resources")}
    )
    admin = await create_synthetic_user(
        settings,
        username="studio.admin",
        password="synthetic-pass-1",
        role=UserRole.ADMIN,
        stage=None,
        grade=None,
    )
    await import_package(content_session, load_package(COURSES), dry_run=False)
    first = await import_learning_activities(
        content_session, actor=admin, settings=settings, root=ROOT
    )
    assert first["resources_created"] == first["versions_created"] == 40
    rows = list(await content_session.scalars(select(Resource)))
    assert len(rows) == 40
    assert all(r.review_status == "UNREVIEWED" and r.publication_status == "DRAFT" for r in rows)
    assert all(r.local_demo_visible and r.license_code == "PROJECT-ORIGINAL" for r in rows)
    second = await import_learning_activities(
        content_session, actor=admin, settings=settings, root=ROOT
    )
    assert second == dict(
        resources_created=0, versions_created=0, versions_reused=40, files_restored=0
    )

    app = create_app(settings)
    for stage, grade in [
        ("PRIMARY_LOWER", 1),
        ("PRIMARY_UPPER", 4),
        ("JUNIOR", 7),
        ("SENIOR", 10),
    ]:
        user = await create_synthetic_user(
            settings,
            username=f"studio.{stage}",
            password="synthetic-pass-1",
            stage=stage,
            grade=grade,
        )
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1:15173"
        ) as client:
            assert (await login(client, user.username, "synthetic-pass-1")).status_code == 200
            lessons = (await client.get("/api/v1/interactive/resources?purpose=LESSON")).json()[
                "items"
            ]
            assert lessons == []
            for purpose in ("GAME", "EXPERIMENT"):
                items = (
                    await client.get(f"/api/v1/interactive/resources?purpose={purpose}")
                ).json()["items"]
                assert len(items) == 5, (stage, purpose, len(items))
                assert all(item["stage"] == stage for item in items)
                assert all(item["chapter_revision_ids"] for item in items)


@pytest.mark.asyncio
async def test_upgrade_syncs_unedited_metadata_and_respects_admin_rename(
    test_settings, content_session, tmp_path
) -> None:
    import shutil

    settings = test_settings.model_copy(
        update={"resource_storage_root": str(tmp_path / "resources")}
    )
    admin = await create_synthetic_user(
        settings,
        username="studio.upgrade.admin",
        password="synthetic-pass-1",
        role=UserRole.ADMIN,
        stage=None,
        grade=None,
    )
    await import_package(content_session, load_package(COURSES), dry_run=False)
    pack_dir = tmp_path / "studio-copy"
    shutil.copytree(ROOT, pack_dir)

    await import_learning_activities(content_session, actor=admin, settings=settings, root=pack_dir)
    target_row = await content_session.scalar(
        select(Resource).where(Resource.stable_slug == "game-lower-sound-sample")
    )
    renamed_row = await content_session.scalar(
        select(Resource).where(Resource.stable_slug == "game-lower-privacy-gate")
    )
    assert target_row is not None and renamed_row is not None
    renamed_row.title = "管理员自定义游戏标题"
    await content_session.commit()

    # Simulate an upgraded built-in package for both items.
    for slug, new_title, new_chapter in [
        ("game-lower-sound-sample", "动物猜猜树：升级版", "ch-02-lower"),
        ("game-lower-privacy-gate", "隐私防御盾：升级版", "ch-04-lower"),
    ]:
        manifest_path = pack_dir / "packages" / slug / "manifest.json"
        m = json.loads(manifest_path.read_text(encoding="utf-8"))
        m["title"] = new_title
        m["summary"] = f"{new_title} 简介"
        manifest_path.write_text(json.dumps(m, ensure_ascii=False), encoding="utf-8")
        html_path = pack_dir / "packages" / slug / "index.html"
        html_path.write_text(
            html_path.read_text(encoding="utf-8") + "\n<!-- upgraded -->", encoding="utf-8"
        )
        cat_path = pack_dir / "catalog.json"
        cat = json.loads(cat_path.read_text(encoding="utf-8"))
        for entry in cat["items"]:
            if entry["folder"] == f"packages/{slug}":
                entry["chapter_slug"] = new_chapter
        cat_path.write_text(json.dumps(cat, ensure_ascii=False), encoding="utf-8")

    upgraded = await import_learning_activities(
        content_session, actor=admin, settings=settings, root=pack_dir
    )
    assert upgraded["versions_created"] == 2
    await content_session.refresh(target_row)
    await content_session.refresh(renamed_row)
    assert target_row.title == "动物猜猜树：升级版"
    assert target_row.description == "动物猜猜树：升级版 简介"
    assert renamed_row.title == "管理员自定义游戏标题"
