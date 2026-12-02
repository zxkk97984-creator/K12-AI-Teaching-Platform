"""Shared reading retains publication, user ownership and fixed revisions."""

from __future__ import annotations

import httpx
import pytest

from app.main import create_app
from app.modules.content.importer import import_package
from app.modules.content.models import ContentProfile
from app.modules.content.package import load_package
from app.modules.content.schemas import ViewerScope
from app.modules.content.service import visible_chapter_detail, visible_chapters, withdraw_revision
from app.modules.identity.models import UserRole
from tests.content_helpers import FIXTURE_PACKAGE, revision_by_slug
from tests.identity_helpers import auth_headers, create_synthetic_user, login
from tests.teaching_helpers import csrf_headers
from tests.test_resources import MP4, as_admin, as_student, make_published, sign_in
from tests.test_resources import rctx as rctx  # noqa: F401


@pytest.mark.asyncio
async def test_shared_chapter_reads_all_stages_but_keeps_publication_rules(content_session):
    await import_package(content_session, load_package(FIXTURE_PACKAGE), dry_run=False)
    default = ViewerScope(stage="PRIMARY_LOWER", grade=2, profile=ContentProfile.DEVELOPMENT)
    shared = default.model_copy(update={"access_scope": "library"})
    all_stages = await visible_chapters(content_session, shared)
    assert {item.stage.value for item in all_stages} == {"PRIMARY_LOWER", "JUNIOR"}
    junior = await revision_by_slug(content_session, "t06-fixture-course", "ch02")
    assert (
        await visible_chapter_detail(content_session, chapter_id=junior.chapter_id, viewer=default)
        is None
    )
    detail = await visible_chapter_detail(
        content_session, chapter_id=junior.chapter_id, viewer=shared
    )
    assert detail is not None
    assert detail.is_test_fixture is True
    assert "reference_answer" not in detail.model_dump()
    formal = shared.model_copy(update={"profile": ContentProfile.FORMAL})
    assert await visible_chapters(content_session, formal) == []
    await withdraw_revision(content_session, revision_id=junior.id, actor="shared-test")
    assert (
        await visible_chapter_detail(content_session, chapter_id=junior.chapter_id, viewer=shared)
        is None
    )
    assert await visible_chapters(content_session, ViewerScope(stage=None)) == []
    assert await visible_chapters(
        content_session, shared.model_copy(update={"stage": None, "grade": None})
    )


@pytest.mark.asyncio
async def test_shared_resource_bytes_ticket_admin_and_withdrawal(rctx):
    token = await as_admin(rctx)
    resource_id = await make_published(
        rctx, token, slug="shared-video", kind="VIDEO", revision_id=None, path=MP4
    )
    # Authenticated administrators may read the same student-visible library bytes.
    assert (
        await rctx.client.get(f"/api/v1/resources/{resource_id}?scope=library")
    ).status_code == 200
    assert (await rctx.client.get(f"/api/v1/resources/{resource_id}")).status_code == 403
    token = await as_student(rctx, username="shared.lower", stage="PRIMARY_LOWER", grade=2)
    url = f"/api/v1/resources/{resource_id}/content"
    assert (await rctx.client.get(url)).status_code == 404
    received = await rctx.client.get(url + "?scope=library")
    assert received.status_code == 200
    assert received.content == MP4.read_bytes()
    ticket = await rctx.client.post(
        f"/api/v1/resources/{resource_id}/tickets?scope=library", headers=auth_headers(token)
    )
    assert ticket.status_code == 200, ticket.text
    ticket_url = ticket.json()["url"]
    assert "scope=library" in ticket_url
    assert (await rctx.client.get(ticket_url)).status_code == 200
    await as_student(rctx, username="shared.other", stage="PRIMARY_LOWER", grade=2)
    assert (await rctx.client.get(ticket_url)).status_code == 403
    token = await sign_in(rctx, "t20.admin", "synthetic-Admin-T20-1234")
    withdrawn = await rctx.client.patch(
        f"/api/v1/admin/resources/{resource_id}",
        json={"publication_status": "WITHDRAWN"},
        headers=auth_headers(token),
    )
    assert withdrawn.status_code == 200, withdrawn.text
    await sign_in(rctx, "shared.lower", "synthetic-Student-T20-1234")
    assert (await rctx.client.get(url + "?scope=library")).status_code == 404
    assert (await rctx.client.get(ticket_url)).status_code == 404


@pytest.mark.asyncio
async def test_shared_html_session_restores_without_scope_and_keeps_owner(test_settings, tmp_path):
    settings = test_settings.model_copy(
        update={"resource_storage_root": str(tmp_path / "shared-html")}
    )
    for username, role, stage, grade in [
        ("shared.html.admin", UserRole.ADMIN, None, None),
        ("shared.html.child", UserRole.STUDENT, "SENIOR", 11),
        ("shared.html.other", UserRole.STUDENT, "SENIOR", 11),
    ]:
        await create_synthetic_user(
            settings,
            username=username,
            password="synthetic-shared-pass",
            role=role,
            stage=stage,
            grade=grade,
        )
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=create_app(settings)), base_url="http://127.0.0.1:15173"
    ) as client:
        await login(client, "shared.html.admin", "synthetic-shared-pass")
        created = await client.post(
            "/api/v1/admin/resources",
            json={
                "slug": "shared-html",
                "title": "共享动画",
                "kind": "INTERACTIVE",
                "interactive_purpose": "LESSON",
                "interactive_subject": "人工智能",
                "stage": "PRIMARY_LOWER",
                "source_kind": "NEW_SOURCE",
                "license_code": "PROJECT-ORIGINAL",
            },
            headers=await csrf_headers(client),
        )
        resource_id = created.json()["id"]
        uploaded = await client.post(
            f"/api/v1/admin/resources/{resource_id}/interactive-revisions",
            content=b"<html><body>Shared</body></html>",
            headers={**await csrf_headers(client), "X-Filename": "shared.html"},
        )
        assert uploaded.status_code == 201, uploaded.text
        published = await client.patch(
            f"/api/v1/admin/resources/{resource_id}",
            json={"review_status": "HUMAN_APPROVED", "publication_status": "PUBLISHED"},
            headers=await csrf_headers(client),
        )
        assert published.status_code == 200, published.text
        await login(client, "shared.html.child", "synthetic-shared-pass")
        body = {"resource_id": resource_id}
        assert (
            await client.post(
                "/api/v1/interactive/sessions", json=body, headers=await csrf_headers(client)
            )
        ).status_code == 404
        # The shared mode does not bypass CSRF.
        assert (
            await client.post("/api/v1/interactive/sessions?scope=library", json=body)
        ).status_code == 403
        started = await client.post(
            "/api/v1/interactive/sessions?scope=library",
            json=body,
            headers=await csrf_headers(client),
        )
        assert started.status_code == 201, started.text
        session_id = started.json()["id"]
        assert started.json()["host_state"]["_access_scope"] == "library"
        assert (
            await client.get(f"/api/v1/interactive/sessions/{session_id}/document")
        ).status_code == 200
        history = await client.get("/api/v1/interactive/sessions")
        assert history.json()["items"][0]["id"] == session_id
        assert history.json()["items"][0]["resource_available"] is True
        viewed = await client.post(
            f"/api/v1/interactive/sessions/{session_id}/viewed",
            json={"base_revision": 0, "event_id": "shared-view-event"},
            headers=await csrf_headers(client),
        )
        assert viewed.status_code == 200, viewed.text
        assert viewed.json()["completed_at"] is None
        await login(client, "shared.html.other", "synthetic-shared-pass")
        assert (
            await client.get(f"/api/v1/interactive/sessions/{session_id}?scope=library")
        ).status_code == 404
        assert (await client.get("/api/v1/interactive/sessions?scope=library")).json()[
            "items"
        ] == []


@pytest.mark.asyncio
async def test_shared_chapter_context_and_reading_position_remain_owner_scoped(
    content_session, client, test_settings
):
    await import_package(content_session, load_package(FIXTURE_PACKAGE), dry_run=False)
    junior = await revision_by_slug(content_session, "t06-fixture-course", "ch02")
    for username in ["shared.reader.a", "shared.reader.b"]:
        await create_synthetic_user(
            test_settings,
            username=username,
            password="synthetic-reader-pass",
            stage="PRIMARY_LOWER",
            grade=2,
        )
    await login(client, "shared.reader.a", "synthetic-reader-pass")
    chapter_url = f"/api/v1/chapters/{junior.chapter_id}"
    assert (await client.get(chapter_url)).status_code == 404
    detail = await client.get(chapter_url + "?scope=library")
    assert detail.status_code == 200, detail.text
    assert detail.json()["chapter_id"] == str(junior.chapter_id)
    context_body = {"chapter_id": str(junior.chapter_id), "revision": 1}
    resolved = await client.post(
        "/api/v1/content/page-context?scope=library",
        json=context_body,
        headers=await csrf_headers(client),
    )
    assert resolved.status_code == 200, resolved.text
    forged = await client.post(
        "/api/v1/content/page-context?scope=library",
        json={**context_body, "selected_text": "FORGED TEXT NOT IN CHAPTER"},
        headers=await csrf_headers(client),
    )
    assert forged.status_code == 422
    recorded = await client.post(
        "/api/v1/reading-events?scope=library",
        json={
            **context_body,
            "client_event_id": "shared-block-view-event",
            "event_kind": "BLOCK_VIEW",
            "block_id": detail.json()["blocks"][0]["block_id"],
        },
        headers=await csrf_headers(client),
    )
    assert recorded.status_code == 200, recorded.text
    state_url = chapter_url + "/reading-state?scope=library"
    assert (await client.get(state_url)).json()["chapter_id"] == str(junior.chapter_id)
    await login(client, "shared.reader.b", "synthetic-reader-pass")
    assert (await client.get(state_url)).json() is None


@pytest.mark.parametrize(
    "kind,content_id", [("PICTUREBOOK", "cloud-backpack"), ("GUIDED_ANIMATION", "shape")]
)
def test_shared_native_scene_uses_fixed_content_and_rejects_stale_ids(kind, content_id):
    from app.modules.learning.study_content import bind_scene, catalog

    scene = {
        "content_kind": kind,
        "content_id": content_id,
        "content_version": catalog()["version"],
        "section_index": 0,
        "selected_text": "FORGED CLIENT TEXT",
    }
    with pytest.raises(ValueError, match="学段不可用"):
        bind_scene(scene, stage="SENIOR")
    shared = bind_scene({**scene, "access_scope": "library"}, stage="SENIOR")
    assert shared["selected_text"] != "FORGED CLIENT TEXT"
    with pytest.raises(ValueError, match="版本已变化"):
        bind_scene({**scene, "access_scope": "library", "content_version": "stale"}, stage="SENIOR")
    with pytest.raises(ValueError, match="学段不可用"):
        bind_scene(
            {**scene, "access_scope": "library", "content_id": "unregistered"}, stage="SENIOR"
        )


@pytest.mark.asyncio
async def test_legacy_html_session_remembers_shared_access_without_rewriting_progress(
    test_settings, content_session, tmp_path
):
    from app.modules.identity.models import LearnerProfile
    from app.modules.interactive.models import InteractiveSession
    from tests.test_interactive_session_upgrade import prepare

    (
        settings,
        learner,
        resource_id,
        session_id,
        _history_id,
        _event_id,
        source_revision_id,
        _latest_revision_id,
    ) = await prepare(test_settings, content_session, tmp_path)
    profile = await content_session.get(LearnerProfile, learner.id)
    profile.stage = "SENIOR"
    profile.grade = 11
    await content_session.commit()
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=create_app(settings)),
        base_url="http://127.0.0.1:15173",
    ) as client:
        await login(client, learner.username, "synthetic-pass-1")
        url = f"/api/v1/interactive/sessions/{session_id}"
        assert (await client.get(url)).status_code == 404
        explicit = await client.get(url + "?scope=library")
        assert explicit.status_code == 200, explicit.text
        activity = explicit.json()["session"]
        assert "_access_scope" not in activity["host_state"]
        assert (await client.get(url)).status_code == 404
        assert (await client.get(url + "/document?scope=library")).status_code == 200
        failed_checkpoint = await client.patch(
            url + "/checkpoint?scope=library",
            json={"base_revision": 99, "event_id": "shared-rejected-legacy-event"},
            headers=await csrf_headers(client),
        )
        assert failed_checkpoint.status_code == 409
        assert (await client.get(url)).status_code == 404
        denied = await client.post(
            "/api/v1/interactive/sessions?scope=library",
            json={"resource_id": str(resource_id)},
        )
        assert denied.status_code == 403
        assert (await client.get(url)).status_code == 404
        resumed = await client.post(
            "/api/v1/interactive/sessions?scope=library",
            json={"resource_id": str(resource_id)},
            headers=await csrf_headers(client),
        )
        assert resumed.status_code == 201, resumed.text
        assert resumed.json()["id"] == str(session_id)
        activity = resumed.json()
        assert activity["host_state"]["_access_scope"] == "library"
        assert activity["base_revision"] == 3
        assert activity["revision_id"] == str(source_revision_id)
        assert activity["game_state"] == {"n": 8, "step": 3}
        assert activity["current_scene_id"] == "condition"
        assert (await client.get(url)).status_code == 200
        assert (await client.get(url + "/document")).status_code == 200
        records = (await client.get("/api/v1/interactive/sessions")).json()["items"]
        assert any(item["id"] == str(session_id) and item["resource_available"] for item in records)
    session = await content_session.get(InteractiveSession, session_id)
    await content_session.refresh(session)
    assert session.host_state["_access_scope"] == "library"
    assert session.base_revision == 3 and session.game_state == {"n": 8, "step": 3}
