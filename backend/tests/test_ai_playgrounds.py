"""New offline teaching content: import safety, ownership and recoverable progress."""

from __future__ import annotations

import json
import uuid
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
from app.modules.interactive.models import InteractiveRevision
from app.modules.interactive.package import build_document, read_package
from app.modules.interactive.service import activate_version, clone_draft, update_draft
from app.modules.resources.models import Resource
from tests.identity_helpers import create_synthetic_user, login
from tests.teaching_helpers import csrf_headers

ROOT = Path(__file__).resolve().parents[2] / "curriculum/interactive/ai-playgrounds-v1"
COURSES = ROOT.parents[1] / "source/imported/computing-ai-md-v1"
ITEMS = json.loads((ROOT / "catalog.json").read_text())["items"]


def test_all_stages_have_original_games_and_secondary_experiments():
    counts = Counter()
    for item in ITEMS:
        folder = ROOT / item["folder"]
        source = json.loads((folder / "manifest.json").read_text())
        raw = package_bytes(folder)
        assert raw == package_bytes(folder)
        files, manifest = read_package(raw, "activity.zip", default=source)
        counts[manifest.stage, manifest.purpose] += 1
        assert manifest.stage == item["stage"]
        assert len(manifest.scenes) == len(manifest.prompts) == 4
        assert manifest.capabilities == ["SCENES", "CHECKPOINTS", "COMPLETION"]
        document = build_document(
            files,
            manifest,
            (ROOT.parents[2] / "backend/app/modules/interactive/bridge.js").read_text(),
        )
        assert "connect-src 'none'" in document
        assert not BeautifulSoup(document, "html.parser").select("script[src], iframe, form")
        assert "合成教学数据" in document and "未经人工教学审校" in document
        assert "确认完成" in document or "领取发现徽章" in document
    assert len(ITEMS) == 15
    for stage in ["PRIMARY_LOWER", "PRIMARY_UPPER", "JUNIOR", "SENIOR"]:
        assert counts[stage, "GAME"] == (0 if stage == "PRIMARY_LOWER" else 3)
        assert counts[stage, "EXPERIMENT"] == (3 if stage in {"JUNIOR", "SENIOR"} else 0)


@pytest.mark.asyncio
async def test_idempotent_import_preserves_edits_and_student_boundaries(
    test_settings, content_session, tmp_path
):
    settings = test_settings.model_copy(
        update={"resource_storage_root": str(tmp_path / "resources")}
    )
    admin = await create_synthetic_user(
        settings,
        username="playgrounds.admin",
        password="synthetic-pass-1",
        role=UserRole.ADMIN,
        stage=None,
        grade=None,
    )
    await import_package(content_session, load_package(COURSES), dry_run=False)
    first = await import_learning_activities(
        content_session, actor=admin, settings=settings, root=ROOT
    )
    assert first["resources_created"] == first["versions_created"] == 15
    rows = list(await content_session.scalars(select(Resource)))
    assert all(r.review_status == "UNREVIEWED" and r.publication_status == "DRAFT" for r in rows)
    assert all(r.local_demo_visible and r.license_code == "PROJECT-ORIGINAL" for r in rows)
    resource = next(r for r in rows if r.stable_slug == "lab-neighbor-map")
    draft = await clone_draft(
        content_session,
        resource_id=resource.id,
        revision_id=resource.active_interactive_revision_id,
        actor=admin,
        settings=settings,
    )
    manifest = draft["manifest"]
    manifest["prompts"][0]["text"] = "保留管理员改写的实验讲解，不用导入器覆盖。"
    await update_draft(
        content_session,
        resource_id=resource.id,
        revision_id=uuid.UUID(draft["id"]),
        manifest_data=manifest,
    )
    await activate_version(
        content_session,
        resource_id=resource.id,
        revision_id=uuid.UUID(draft["id"]),
        settings=settings,
    )
    second = await import_learning_activities(
        content_session, actor=admin, settings=settings, root=ROOT
    )
    assert second == dict(
        resources_created=0, versions_created=0, versions_reused=15, files_restored=0
    )
    edited = await content_session.get(InteractiveRevision, uuid.UUID(draft["id"]))
    assert edited.manifest["prompts"][0]["text"] == manifest["prompts"][0]["text"]
    app = create_app(settings)
    first_session = None
    for stage, grade in [("PRIMARY_LOWER", 1), ("PRIMARY_UPPER", 4), ("JUNIOR", 7), ("SENIOR", 10)]:
        user = await create_synthetic_user(
            settings,
            username=f"playgrounds.{stage}",
            password="synthetic-pass-1",
            stage=stage,
            grade=grade,
        )
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1:15173"
        ) as client:
            assert (await login(client, user.username, "synthetic-pass-1")).status_code == 200
            games = (await client.get("/api/v1/interactive/resources?purpose=GAME")).json()["items"]
            experiments = (
                await client.get("/api/v1/interactive/resources?purpose=EXPERIMENT")
            ).json()["items"]
            assert len(games) == (0 if stage == "PRIMARY_LOWER" else 3)
            assert len(experiments) == (3 if stage in {"JUNIOR", "SENIOR"} else 0)
            assert all(r["stage"] == stage for r in games + experiments)
            if not games:
                continue
            headers = await csrf_headers(client)
            started = await client.post(
                "/api/v1/interactive/sessions",
                json={"resource_id": games[0]["id"]},
                headers=headers,
            )
            assert started.status_code == 201, started.text
            activity = started.json()
            key = next(r.stable_slug for r in rows if str(r.id) == games[0]["id"])
            checkpoint = {
                "state_version": 1,
                "content_key": key,
                "scene": 0,
                "solved": [True, False, False],
                "inputs": [{"commands": ["R"]}],
            }
            saved = await client.patch(
                f"/api/v1/interactive/sessions/{activity['id']}/checkpoint",
                json={
                    "base_revision": activity["base_revision"],
                    "event_id": str(uuid.uuid4()),
                    "game_state": checkpoint,
                },
                headers=headers,
            )
            assert saved.status_code == 200, saved.text
            restored = (await client.get(f"/api/v1/interactive/sessions/{activity['id']}")).json()
            assert restored["session"]["game_state"] == checkpoint
            if first_session:
                assert (
                    await client.get(f"/api/v1/interactive/sessions/{first_session}")
                ).status_code == 404
            else:
                first_session = activity["id"]
    other = await create_synthetic_user(
        settings,
        username="playgrounds.same-stage-other",
        password="synthetic-pass-1",
        stage="PRIMARY_UPPER",
        grade=4,
    )
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1:15173"
    ) as client:
        await login(client, other.username, "synthetic-pass-1")
        assert (
            await client.get(f"/api/v1/interactive/sessions/{first_session}")
        ).status_code == 404
