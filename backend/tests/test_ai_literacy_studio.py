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
    counts = Counter()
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
        assert not BeautifulSoup(document, "html.parser").select("script[src], iframe, form")
        assert "合成教学数据" in document and "未经人工教学审校" in document
        if manifest.purpose == "LESSON":
            assert len(manifest.scenes) >= 4
            assert len(manifest.scenes) == len(manifest.prompts)
            assert manifest.capabilities == ["SCENES", "CHECKPOINTS"]
        else:
            assert len(manifest.scenes) == len(manifest.prompts) == 4
            assert manifest.capabilities == ["SCENES", "CHECKPOINTS", "COMPLETION"]
            assert "确认完成" in document or "领取发现徽章" in document
    assert len(ITEMS) == 60
    for stage in ["PRIMARY_LOWER", "PRIMARY_UPPER", "JUNIOR", "SENIOR"]:
        assert counts[stage, "LESSON"] == 5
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
    assert first["resources_created"] == first["versions_created"] == 60
    rows = list(await content_session.scalars(select(Resource)))
    assert len(rows) == 60
    assert all(r.review_status == "UNREVIEWED" and r.publication_status == "DRAFT" for r in rows)
    assert all(r.local_demo_visible and r.license_code == "PROJECT-ORIGINAL" for r in rows)
    second = await import_learning_activities(
        content_session, actor=admin, settings=settings, root=ROOT
    )
    assert second == dict(
        resources_created=0, versions_created=0, versions_reused=60, files_restored=0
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
            for purpose in ("LESSON", "GAME", "EXPERIMENT"):
                items = (
                    await client.get(f"/api/v1/interactive/resources?purpose={purpose}")
                ).json()["items"]
                assert len(items) == 5, (stage, purpose, len(items))
                assert all(item["stage"] == stage for item in items)
                assert all(item["chapter_revision_ids"] for item in items)
