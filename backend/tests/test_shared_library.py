"""Shared catalogue access without sharing personal learning records."""

from __future__ import annotations

import hashlib
import json
import uuid
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select

from app.main import create_app
from app.modules.content.importer import import_package
from app.modules.content.models import ContentProfile, Course
from app.modules.content.package import load_package
from app.modules.content.schemas import ViewerScope
from app.modules.identity.models import LearnerProfile, UserRole
from app.modules.interactive.learning_bundle import import_learning_activities
from app.modules.learning.models import LearningBookmark
from app.modules.resources.models import Resource, ResourceVariant
from app.modules.resources.service import list_student_resources
from tests.identity_helpers import create_synthetic_user, login
from tests.teaching_helpers import csrf_headers

ROOT = Path(__file__).resolve().parents[2]
COURSES = ROOT / "curriculum/source/imported/computing-ai-md-v1"
TEXTBOOKS = ROOT / "curriculum/source/original/original-books-v1"
MP4_BYTES = (Path(__file__).parent / "fixtures/t20/synthetic-clip.mp4").read_bytes()
WORD_BYTES = (Path(__file__).parent / "fixtures/t20/synthetic-lesson.docx").read_bytes()
PASSWORD = "synthetic-library-pass-1"
STAGES = {"PRIMARY_LOWER": 2, "PRIMARY_UPPER": 5, "JUNIOR": 8, "SENIOR": 11}


@pytest_asyncio.fixture
async def library_context(test_settings, tmp_path):
    settings = test_settings.model_copy(
        update={"resource_storage_root": str(tmp_path / "library-resources")}
    )
    admin = await create_synthetic_user(
        settings,
        username="library.admin",
        password=PASSWORD,
        role=UserRole.ADMIN,
        stage=None,
        grade=None,
    )
    return SimpleNamespace(settings=settings, admin=admin, app=create_app(settings))


def _client(context):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=context.app), base_url="http://127.0.0.1:15173"
    )


async def _student(context, client, username, stage="PRIMARY_LOWER"):
    user = await create_synthetic_user(
        context.settings,
        username=username,
        password=PASSWORD,
        stage=stage,
        grade=STAGES[stage],
    )
    signed_in = await login(client, user.username, PASSWORD)
    assert signed_in.status_code == 200, signed_in.text
    return user


async def _resource(
    db,
    context,
    *,
    slug,
    stage="JUNIOR",
    title=None,
    description="共享目录回归验证",
    kind="VIDEO",
    raw=None,
    fixture=False,
    local_demo=True,
    withdrawn=False,
    with_file=True,
):
    """Seed only the isolated test DB and a per-test file store.

    The default represents an explicitly visible local demo, not a fabricated
    human approval or a published fixture. Registration IDs remain distinct.
    """
    resource = Resource(
        id=uuid.uuid4(),
        stable_slug=slug,
        title=title or f"共享回归资料 {slug}",
        description=description,
        kind=kind,
        stage=stage,
        source_kind="SYNTHETIC_FIXTURE" if fixture else "NEW_SOURCE",
        source_note="Only synthetic test data in an isolated test database",
        license_code="SYNTHETIC-FIXTURE" if fixture else "PROJECT-ORIGINAL",
        license_note="Synthetic test data",
        review_status="UNREVIEWED",
        publication_status="WITHDRAWN" if withdrawn else "DRAFT",
        is_test_fixture=fixture,
        local_demo_visible=local_demo,
        uploaded_by_user_id=context.admin.id,
    )
    db.add(resource)
    payload = raw if raw is not None else (MP4_BYTES if kind == "VIDEO" else WORD_BYTES)
    extension = "mp4" if kind == "VIDEO" else "docx"
    key = f"shared-library/{resource.id}.{extension}"
    variant = ResourceVariant(
        resource_id=resource.id,
        variant="SOURCE",
        storage_key=key,
        original_filename=f"{slug}.{extension}",
        declared_mime="application/octet-stream",
        detected_mime="video/mp4"
        if kind == "VIDEO"
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size_bytes=len(payload),
        sha256=hashlib.sha256(payload).hexdigest(),
    )
    db.add(variant)
    if with_file:
        destination = Path(context.settings.resource_storage_root) / key
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(payload)
    await db.flush()
    return resource


async def _library(client, **params):
    response = await client.get("/api/v1/learning/library", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def _private_keys_absent(value):
    if isinstance(value, dict):
        assert not {
            "reference_answer",
            "correct_options",
            "hidden_tests",
            "storage_key",
            "answer_path",
        }.intersection(value)
        for nested in value.values():
            _private_keys_absent(nested)
    elif isinstance(value, list):
        for nested in value:
            _private_keys_absent(nested)


@pytest.mark.asyncio
async def test_shared_inventory_is_identical_for_four_stages_and_admin(
    library_context, content_session
):
    ctx = library_context
    resources = [
        await _resource(
            content_session,
            ctx,
            slug=f"inventory-{stage.lower().replace('_', '-')}",
            stage=stage,
        )
        for stage in STAGES
    ]
    await content_session.commit()
    async with _client(ctx) as client:
        assert (await client.get("/api/v1/learning/library")).status_code == 401

    reference = None
    for stage in STAGES:
        async with _client(ctx) as client:
            await _student(ctx, client, f"library.inventory.{stage.lower()}", stage)
            catalog = await _library(client)
            inventory = [(row["kind"], row["id"], row["category"]) for row in catalog["items"]]
            if reference is None:
                reference = inventory
            assert inventory == reference
            assert catalog["total"] == len(inventory)
            assert {str(row.id) for row in resources}.issubset(
                {row["id"] for row in catalog["items"]}
            )
            assert all("scope=library" in row["route"] for row in catalog["items"])
            assert all(not row["is_bookmarked"] for row in catalog["items"])
            _private_keys_absent(catalog)

    async with _client(ctx) as client:
        assert (await login(client, ctx.admin.username, PASSWORD)).status_code == 200
        catalog = await _library(client)
        assert [(row["kind"], row["id"], row["category"]) for row in catalog["items"]] == reference
        assert all(not row["can_bookmark"] for row in catalog["items"])
        # Administrative catalogue read does not grant student writes.
        denied = await client.put(
            f"/api/v1/learning/bookshelf/RESOURCE/{resources[0].id}?scope=library",
            headers=await csrf_headers(client),
        )
        assert denied.status_code == 403


@pytest.mark.asyncio
async def test_classification_separates_lectures_html_experiments_games_and_documents(
    library_context, content_session
):
    ctx = library_context
    await import_package(content_session, load_package(COURSES), dry_run=False)
    await import_learning_activities(content_session, actor=ctx.admin, settings=ctx.settings)
    document = await _resource(content_session, ctx, slug="category-document", kind="WORD")
    video = await _resource(content_session, ctx, slug="category-mp4")
    await content_session.commit()
    async with _client(ctx) as client:
        await _student(ctx, client, "library.categories", "SENIOR")
        catalog = await _library(client)
        by_id = {item["id"]: item for item in catalog["items"]}
        assert by_id[str(document.id)]["category"] == "DOCUMENT"
        assert by_id[str(video.id)]["category"] == "ANIMATION"
        assert not by_id[str(video.id)]["title"].startswith("（html）")
        assert any(
            row["kind"] == "COURSE" and row["category"] == "COURSE" for row in catalog["items"]
        )
        assert any(
            row["kind"] == "BOOK" and row["category"] == "TEXTBOOK" for row in catalog["items"]
        )
        books = {row["id"]: row for row in catalog["items"] if row["kind"] == "BOOK"}
        assert books["python3"]["title"] == "Python 3：从基础到项目"
        assert books["ai-agent"]["title"] == "AI Agent：从工具调用到可靠工作流"
        assert books["vibe-coding"]["title"] == "Vibe Coding：从想法到可交付作品"
        assert {slug: row["chapter_count"] for slug, row in books.items()} == {
            "python3": 16,
            "ai-agent": 12,
            "vibe-coding": 13,
        }
        assert any(
            row["kind"] == "PICTUREBOOK" and row["category"] == "PICTUREBOOK"
            for row in catalog["items"]
        )

        interactive = list(
            await content_session.scalars(select(Resource).where(Resource.kind == "INTERACTIVE"))
        )
        assert {row.interactive_purpose for row in interactive} == {"LESSON", "EXPERIMENT", "GAME"}
        for resource in interactive:
            item = by_id[str(resource.id)]
            expected = {"LESSON": "ANIMATION", "EXPERIMENT": "EXPERIMENT", "GAME": "GAME"}
            assert item["category"] == expected[resource.interactive_purpose]
            assert item["format"].upper() == "HTML"
            if resource.interactive_purpose == "LESSON":
                assert item["title"].startswith("（html）")
            scoped = await client.get(f"/api/v1/interactive/resources/{resource.id}?scope=library")
            assert scoped.status_code == 200, scoped.text

        for category in (
            "TEXTBOOK",
            "PICTUREBOOK",
            "COURSE",
            "ANIMATION",
            "EXPERIMENT",
            "GAME",
            "DOCUMENT",
        ):
            filtered = await _library(client, category=category)
            assert filtered["total"] > 0
            assert all(row["category"] == category for row in filtered["items"])


@pytest.mark.asyncio
async def test_video_aliases_merge_by_title_and_bytes_before_search_and_stage_filters(
    library_context, content_session
):
    ctx = library_context
    title = "图像分类共享视频"
    # Create the upper alias first to ensure creation order does not pick the card ID.
    upper = await _resource(
        content_session,
        ctx,
        slug="video-z-upper",
        stage="PRIMARY_UPPER",
        title=title,
        description="用标签查找练习理解训练数据",
    )
    lower = await _resource(
        content_session,
        ctx,
        slug="video-a-lower",
        stage="PRIMARY_LOWER",
        title=title,
        description="用标签查找练习理解训练数据",
    )
    different = await _resource(
        content_session,
        ctx,
        slug="video-junior-different",
        stage="JUNIOR",
        title=title,
        raw=MP4_BYTES + b"different synthetic source bytes",
    )
    await content_session.commit()
    async with _client(ctx) as client:
        user = await _student(ctx, client, "library.video.search", "SENIOR")
        catalog = await _library(client, q=title, category="ANIMATION")
        assert catalog["total"] == 2
        merged = next(row for row in catalog["items"] if str(lower.id) in row["source_ids"])
        assert merged["id"] == str(lower.id)
        assert set(merged["source_ids"]) == {str(lower.id), str(upper.id)}
        assert merged["recommended_stages"] == ["PRIMARY_LOWER", "PRIMARY_UPPER"]
        assert merged["format"].upper() == "MP4"
        assert different.id != lower.id

        for stage in ("PRIMARY_LOWER", "PRIMARY_UPPER"):
            filtered = await _library(client, q="标签查找", category="ANIMATION", stage=stage)
            assert filtered["total"] == 1
            assert filtered["items"][0]["id"] == str(lower.id)
            assert filtered["items"][0]["recommended_stages"] == merged["recommended_stages"]
        assert (await _library(client, q=title, category="ANIMATION", stage="SENIOR"))["total"] == 0
        assert (await _library(client, q=title, category="DOCUMENT"))["total"] == 0
        profile = await content_session.scalar(
            select(LearnerProfile).where(LearnerProfile.user_id == user.id)
        )
        assert profile.stage == "SENIOR" and profile.grade == 11


@pytest.mark.asyncio
async def test_library_excludes_unavailable_withdrawn_and_unpermitted_drafts(
    library_context, content_session
):
    ctx = library_context
    visible = await _resource(content_session, ctx, slug="visibility-ready")
    await _resource(content_session, ctx, slug="visibility-no-file", with_file=False)
    await _resource(content_session, ctx, slug="visibility-withdrawn", withdrawn=True)
    await _resource(content_session, ctx, slug="visibility-private-draft", local_demo=False)
    fixture = await _resource(content_session, ctx, slug="visibility-example", fixture=True)
    await content_session.commit()
    async with _client(ctx) as client:
        await _student(ctx, client, "library.visibility", "PRIMARY_LOWER")
        default = await _library(client, q="visibility-")
        assert {row["id"] for row in default["items"]} == {str(visible.id)}
        examples = await _library(client, q="visibility-", include_examples=True)
        assert {row["id"] for row in examples["items"]} == {str(visible.id), str(fixture.id)}
        example = next(row for row in examples["items"] if row["id"] == str(fixture.id))
        assert example["is_test_fixture"] and example["content_notice"]
        # A library scope does not weaken the production publication gate.
        formal = ViewerScope(
            stage="PRIMARY_LOWER", grade=2, profile=ContentProfile.FORMAL, access_scope="library"
        )
        assert (
            await list_student_resources(content_session, viewer=formal, settings=ctx.settings)
        ).items == []


@pytest.mark.asyncio
async def test_merged_bookmarks_cancel_only_current_owners_aliases(
    library_context, content_session
):
    ctx = library_context
    lower = await _resource(
        content_session, ctx, slug="saved-a-lower", stage="PRIMARY_LOWER", title="可收藏共享视频"
    )
    upper = await _resource(
        content_session, ctx, slug="saved-z-upper", stage="PRIMARY_UPPER", title="可收藏共享视频"
    )
    await content_session.commit()
    async with _client(ctx) as first, _client(ctx) as second:
        owner = await _student(ctx, first, "library.bookmark.first")
        other = await _student(ctx, second, "library.bookmark.second", "SENIOR")
        # Preserve the old alias IDs that historical bookmarks already refer to.
        for user, resource in ((owner, lower), (owner, upper), (other, upper)):
            content_session.add(
                LearningBookmark(
                    owner_user_id=user.id,
                    target_kind="RESOURCE",
                    target_id=str(resource.id),
                    target_title=resource.title,
                    target_type="VIDEO",
                )
            )
        await content_session.commit()
        first_card = (await _library(first, q="可收藏共享视频"))["items"][0]
        assert first_card["is_bookmarked"]
        assert (await _library(second, q="可收藏共享视频"))["items"][0]["is_bookmarked"]
        url = f"/api/v1/learning/bookshelf/RESOURCE/{first_card['id']}?scope=library"
        assert (await first.delete(url)).status_code == 403
        removed = await first.delete(url, headers=await csrf_headers(first))
        assert removed.status_code == 200 and removed.json()["deleted"]
        assert not (await _library(first, q="可收藏共享视频"))["items"][0]["is_bookmarked"]
        assert (await _library(second, q="可收藏共享视频"))["items"][0]["is_bookmarked"]
        remaining = list(await content_session.scalars(select(LearningBookmark)))
        assert len(remaining) == 1 and remaining[0].owner_user_id == other.id
        saved = await first.put(url, headers=await csrf_headers(first))
        assert saved.status_code == 201, saved.text
        assert (await _library(first, q="可收藏共享视频"))["items"][0]["is_bookmarked"]


@pytest.mark.asyncio
async def test_cross_stage_download_tickets_and_open_history_remain_owner_scoped(
    library_context, content_session
):
    ctx = library_context
    resource = await _resource(content_session, ctx, slug="cross-stage-video", stage="SENIOR")
    await content_session.commit()
    async with _client(ctx) as first, _client(ctx) as second:
        await _student(ctx, first, "library.open.first", "PRIMARY_LOWER")
        await _student(ctx, second, "library.open.second", "JUNIOR")
        for suffix in ("", "/content"):
            assert (await first.get(f"/api/v1/resources/{resource.id}{suffix}")).status_code == 404
            shared = await first.get(f"/api/v1/resources/{resource.id}{suffix}?scope=library")
            assert shared.status_code == 200, shared.text
            if suffix:
                assert shared.content == MP4_BYTES
                assert shared.headers["x-content-type-options"] == "nosniff"

        ticket = await first.post(
            f"/api/v1/resources/{resource.id}/tickets?scope=library",
            headers=await csrf_headers(first),
        )
        assert ticket.status_code == 200, ticket.text
        content = await first.get(ticket.json()["url"])
        assert content.status_code == 200 and content.content == MP4_BYTES
        assert (await second.get(ticket.json()["url"])).status_code == 403
        opened = await first.post(
            "/api/v1/learning/open-events?scope=library",
            json={
                "target_kind": "RESOURCE",
                "target_id": str(resource.id),
                "client_event_id": "shared-library-open-01",
            },
            headers=await csrf_headers(first),
        )
        assert opened.status_code == 201, opened.text
        history = await first.get("/api/v1/learning/history?kind=OPEN&scope=library")
        assert history.status_code == 200, history.text
        assert history.json()["total"] == 1
        assert history.json()["items"][0]["available"]
        assert "scope=library" in history.json()["items"][0]["route"]
        other_history = await second.get("/api/v1/learning/history?kind=OPEN&scope=library")
        assert other_history.status_code == 200 and other_history.json()["total"] == 0
        assert (await second.get("/api/v1/learning/bookshelf?scope=library")).json()["total"] == 0


@pytest.mark.asyncio
async def test_library_paginates_all_resources_after_filtering_without_source_cap(
    library_context, content_session
):
    ctx = library_context
    seeded = [
        await _resource(content_session, ctx, slug=f"pagination-{index:03d}", kind="WORD")
        for index in range(105)
    ]
    await content_session.commit()
    async with _client(ctx) as client:
        await _student(ctx, client, "library.pagination")
        first = await _library(client, q="pagination-", category="DOCUMENT")
        assert first["limit"] == 100 and first["offset"] == 0
        assert first["total"] == 105 and len(first["items"]) == 100
        last = await _library(client, q="pagination-", category="DOCUMENT", offset=100)
        assert last["total"] == 105 and len(last["items"]) == 5
        assert {row["id"] for row in first["items"]}.isdisjoint(
            {row["id"] for row in last["items"]}
        )
        assert {row["id"] for row in first["items"] + last["items"]} == {
            str(row.id) for row in seeded
        }
        assert (await _library(client, q="pagination-", category="DOCUMENT", offset=105))[
            "items"
        ] == []
        exact = await _library(client, q="pagination-104", category="DOCUMENT", limit=1)
        assert exact["total"] == 1 and exact["items"][0]["id"] == str(seeded[-1].id)


@pytest.mark.asyncio
async def test_shared_textbook_deduplicates_equal_chapters_and_keeps_answers_private(
    library_context, content_session
):
    ctx = library_context
    await import_package(content_session, load_package(TEXTBOOKS), dry_run=False)
    course = await content_session.scalar(
        select(Course).where(Course.stable_slug == "book-primary-ai")
    )
    assert course is not None
    async with _client(ctx) as client:
        await _student(ctx, client, "library.textbook.senior", "SENIOR")
        assert (await client.get(f"/api/v1/courses/{course.id}")).status_code == 404
        inventory = await _library(client, category="TEXTBOOK")
        item = next(row for row in inventory["items"] if row["id"] == str(course.id))
        assert item["chapter_count"] == 12
        assert item["recommended_stages"] == ["PRIMARY_LOWER", "PRIMARY_UPPER"]
        for stage in ("PRIMARY_LOWER", "PRIMARY_UPPER"):
            detail = await client.get(f"/api/v1/courses/{course.id}?scope=library&stage={stage}")
            assert detail.status_code == 200, detail.text
            chapters = detail.json()["chapters"]
            assert len(chapters) == 12
            assert all(chapter["stage"] == stage for chapter in chapters)
            chapter = await client.get(
                f"/api/v1/chapters/{chapters[0]['chapter_id']}?scope=library&stage={stage}"
            )
            assert chapter.status_code == 200, chapter.text
            assert chapter.json()["stage"] == stage
            _private_keys_absent(chapter.json())
            _private_keys_absent(detail.json())
        _private_keys_absent(inventory)
        assert "answers/" not in json.dumps(inventory, ensure_ascii=False)


@pytest.mark.asyncio
async def test_shared_interactive_session_restores_without_cross_owner_access(
    library_context, content_session
):
    ctx = library_context
    await import_package(content_session, load_package(COURSES), dry_run=False)
    await import_learning_activities(content_session, actor=ctx.admin, settings=ctx.settings)
    game = await content_session.scalar(
        select(Resource).where(Resource.interactive_purpose == "GAME")
    )
    assert game is not None
    async with _client(ctx) as first, _client(ctx) as second:
        await _student(ctx, first, "library.activity.first", "SENIOR")
        await _student(ctx, second, "library.activity.second", "PRIMARY_LOWER")
        denied = await first.post(
            "/api/v1/interactive/sessions",
            json={"resource_id": str(game.id)},
            headers=await csrf_headers(first),
        )
        assert denied.status_code == 404
        started = await first.post(
            "/api/v1/interactive/sessions?scope=library",
            json={"resource_id": str(game.id)},
            headers=await csrf_headers(first),
        )
        assert started.status_code == 201, started.text
        session = started.json()
        document = await first.get(
            f"/api/v1/interactive/sessions/{session['id']}/document?scope=library"
        )
        assert document.status_code == 200, document.text
        scene = document.json()["manifest"]["scenes"][1]["id"]
        saved = await first.patch(
            f"/api/v1/interactive/sessions/{session['id']}/checkpoint?scope=library",
            json={
                "base_revision": session["base_revision"],
                "event_id": str(uuid.uuid4()),
                "scene_id": scene,
                "game_state": {"step": 2},
            },
            headers=await csrf_headers(first),
        )
        assert saved.status_code == 200, saved.text
        restored = await first.get(f"/api/v1/interactive/sessions/{session['id']}?scope=library")
        assert restored.status_code == 200 and restored.json()["session"]["game_state"] == {
            "step": 2
        }
        assert (
            await second.get(f"/api/v1/interactive/sessions/{session['id']}?scope=library")
        ).status_code == 404
        assert (
            await second.get(f"/api/v1/interactive/sessions/{session['id']}/document?scope=library")
        ).status_code == 404


@pytest.mark.asyncio
async def test_aggregate_cancellation_removes_owners_missing_alias_bookmark(
    library_context, content_session
):
    ctx = library_context
    available = await _resource(
        content_session,
        ctx,
        slug="missing-alias-a-ready",
        stage="PRIMARY_LOWER",
        title="有缺失登记的共用视频",
    )
    missing = await _resource(
        content_session,
        ctx,
        slug="missing-alias-z-missing",
        stage="PRIMARY_UPPER",
        title=available.title,
        with_file=False,
    )
    await content_session.commit()
    async with _client(ctx) as first, _client(ctx) as second:
        owner = await _student(ctx, first, "library.missing-alias.first")
        other = await _student(ctx, second, "library.missing-alias.second", "SENIOR")
        for user, resource in ((owner, available), (owner, missing), (other, missing)):
            content_session.add(
                LearningBookmark(
                    owner_user_id=user.id,
                    target_kind="RESOURCE",
                    target_id=str(resource.id),
                    target_title=resource.title,
                    target_type="VIDEO",
                )
            )
        await content_session.commit()

        catalog = await _library(first, q=available.title)
        assert catalog["total"] == 1
        card = catalog["items"][0]
        assert card["id"] == str(available.id) and card["is_bookmarked"]
        removed = await first.delete(
            f"/api/v1/learning/bookshelf/RESOURCE/{card['id']}?scope=library",
            headers=await csrf_headers(first),
        )
        assert removed.status_code == 200 and removed.json()["deleted"]
        assert (await first.get("/api/v1/learning/bookshelf")).json()["total"] == 0
        remaining = list(await content_session.scalars(select(LearningBookmark)))
        assert len(remaining) == 1
        assert remaining[0].owner_user_id == other.id
        assert remaining[0].target_id == str(missing.id)


@pytest.mark.asyncio
async def test_open_history_marks_shared_resource_unavailable_when_file_disappears(
    library_context, content_session
):
    ctx = library_context
    resource = await _resource(content_session, ctx, slug="history-file-disappears", stage="SENIOR")
    await content_session.commit()
    async with _client(ctx) as client:
        await _student(ctx, client, "library.history.missing-file")
        opened = await client.post(
            "/api/v1/learning/open-events?scope=library",
            json={
                "target_kind": "RESOURCE",
                "target_id": str(resource.id),
                "client_event_id": "shared-history-file-disappears",
            },
            headers=await csrf_headers(client),
        )
        assert opened.status_code == 201, opened.text
        variant = await content_session.scalar(
            select(ResourceVariant).where(
                ResourceVariant.resource_id == resource.id, ResourceVariant.variant == "SOURCE"
            )
        )
        assert variant is not None
        (Path(ctx.settings.resource_storage_root) / variant.storage_key).unlink()

        assert (await _library(client, q="history-file-disappears"))["total"] == 0
        assert (
            await client.get(f"/api/v1/resources/{resource.id}/content?scope=library")
        ).status_code == 404
        history = await client.get("/api/v1/learning/history?kind=OPEN&scope=library")
        assert history.status_code == 200, history.text
        assert history.json()["total"] == 1
        row = history.json()["items"][0]
        assert row["target_id"] == str(resource.id)
        assert row["available"] is False
        assert row["unavailable_reason"] == "RESOURCE_FILE_MISSING"
