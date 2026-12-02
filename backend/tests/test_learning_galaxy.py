"""Tests for GET /api/v1/learning/galaxy (owner-scoped 3D galaxy read model)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy import func, select

from app.config import Settings
from app.modules.content.importer import import_package
from app.modules.content.package import load_package
from app.modules.identity.models import UserRole
from app.modules.learning.models import EvidenceItem
from app.modules.memory.automatic_models import PersonalMemoryItem, PersonalMemoryState
from tests.content_helpers import FIXTURE_PACKAGE, revision_by_slug
from tests.identity_helpers import create_synthetic_user, login
from tests.teaching_helpers import create_app_client, csrf_headers, teaching_settings
from tests.test_quiz_sessions import (
    _answer,
    _auto_validated_draft,
    _hint,
    _open_quiz,
    _single_choice,
    _source_refs,
)
from tests.test_recommendation import _forbidden_paths

PASSWORD = "synthetic-pass-1"


async def _material(db, chapter_id):
    from app.modules.assessment.specs import load_chapter_material

    return await load_chapter_material(db, chapter_id=chapter_id)


@pytest.mark.asyncio
async def test_galaxy_requires_student_and_stage(content_session, test_settings: Settings):
    settings = teaching_settings(test_settings)
    await create_synthetic_user(
        settings, username="galaxy.nostage", password=PASSWORD, stage=None, grade=None
    )
    await create_synthetic_user(
        settings,
        username="galaxy.admin",
        password=PASSWORD,
        role=UserRole.ADMIN,
        stage=None,
        grade=None,
    )

    client = create_app_client(settings)
    async with client:
        unauth = await client.get("/api/v1/learning/galaxy")
        assert unauth.status_code == 401

        await login(client, "galaxy.admin", PASSWORD)
        forbidden = await client.get("/api/v1/learning/galaxy")
        assert forbidden.status_code == 403

        await login(client, "galaxy.nostage", PASSWORD)
        no_stage = await client.get("/api/v1/learning/galaxy")
        assert no_stage.status_code == 409


@pytest.mark.asyncio
async def test_galaxy_cold_start_stage_visibility_and_no_mastery_percent(
    content_session, test_settings: Settings
):
    settings = teaching_settings(test_settings)
    await import_package(content_session, load_package(FIXTURE_PACKAGE), dry_run=False)
    await create_synthetic_user(
        settings, username="galaxy.lower", password=PASSWORD, stage="PRIMARY_LOWER", grade=2
    )

    client = create_app_client(settings)
    async with client:
        await login(client, "galaxy.lower", PASSWORD)
        response = await client.get("/api/v1/learning/galaxy")
        assert response.status_code == 200, response.text
        body = response.json()

        assert body["owner_scoped"] is True
        assert body["stage"] == "PRIMARY_LOWER"
        assert body["grade"] == 2
        assert body["totals"]["courses"] >= 1
        assert body["totals"]["chapters"] >= 1
        assert body["totals"]["chapters_read"] == 0
        assert body["totals"]["answers"] == 0
        assert body["totals"]["open_mistakes"] == 0
        assert not _forbidden_paths(body), _forbidden_paths(body)

        # Fixture course has ch01 (PRIMARY_LOWER) and ch02 (JUNIOR); lower only sees ch01.
        chapter_slugs = [
            chapter["slug"] for course in body["courses"] for chapter in course["chapters"]
        ]
        assert "ch01" in chapter_slugs
        assert "ch02" not in chapter_slugs

        # Read-only: must not project evidence items.
        assert (
            int(await content_session.scalar(select(func.count()).select_from(EvidenceItem))) == 0
        )


@pytest.mark.asyncio
async def test_galaxy_tracks_reading_levels_mistakes_and_correction(
    content_session, test_settings: Settings
):
    settings = teaching_settings(test_settings)
    await import_package(content_session, load_package(FIXTURE_PACKAGE), dry_run=False)
    revision = await revision_by_slug(content_session, "t06-fixture-course", "ch02", 1)
    assert revision is not None
    material = await _material(content_session, revision.chapter_id)
    objective = material.objectives[0] if material.objectives else "obj-1"
    refs = _source_refs(material)
    await _auto_validated_draft(
        content_session,
        settings,
        revision.chapter_id,
        [_single_choice(f"g{i}", objective, refs, "A") for i in range(1, 4)],
    )

    await create_synthetic_user(
        settings, username="galaxy.learner", password=PASSWORD, stage="JUNIOR", grade=8
    )
    client = create_app_client(settings)
    async with client:
        await login(client, "galaxy.learner", PASSWORD)

        # 1. Reading event lights up reading state.
        read_res = await client.post(
            "/api/v1/reading-events",
            json={
                "client_event_id": "galaxy-read-0001",
                "chapter_id": str(revision.chapter_id),
                "revision": 1,
                "event_kind": "ENTER",
            },
            headers=await csrf_headers(client),
        )
        assert read_res.status_code == 200, read_res.text

        # 2. Open quiz, view hint, answer q1 wrong and q2 right.
        quiz = await _open_quiz(client, revision.chapter_id)
        q1, q2 = quiz["questions"][0], quiz["questions"][1]
        hint_res = await _hint(client, quiz["id"], q1["id"], 1, "galaxy-hint-1")
        assert hint_res.status_code == 200, hint_res.text
        wrong_res = await _answer(client, quiz["id"], q1["id"], "B", "galaxy-ans-1")
        assert wrong_res.status_code == 200 and wrong_res.json()["is_correct"] is False
        right_res = await _answer(client, quiz["id"], q2["id"], "A", "galaxy-ans-2")
        assert right_res.status_code == 200 and right_res.json()["is_correct"] is True

        mid = (await client.get("/api/v1/learning/galaxy")).json()
        chapter = mid["courses"][0]["chapters"][0]
        assert chapter["read"]["events"] == 1
        assert chapter["read"]["first_at"] is not None
        assert chapter["level"] == "EMERGING"
        assert chapter["answered"] == 2
        assert chapter["correct"] == 1
        assert chapter["hints"] == 1
        assert chapter["open_mistakes"] == 1
        assert chapter["latest_mistake_quiz_id"] == quiz["id"]
        assert chapter["latest_mistake_position"] == q1["position"]
        assert chapter["knowledge_points"]
        assert chapter["knowledge_points"][0]["open_mistakes"] == 1
        assert chapter["knowledge_points"][0]["level"] == "EMERGING"

        # 3. Correct q1 -> open mistake clears, 2 correct answers -> CONSISTENT.
        fix_res = await _answer(client, quiz["id"], q1["id"], "A", "galaxy-ans-3")
        assert fix_res.status_code == 200 and fix_res.json()["is_correct"] is True

        after = (await client.get("/api/v1/learning/galaxy")).json()
        chapter_after = after["courses"][0]["chapters"][0]
        assert chapter_after["open_mistakes"] == 0
        assert chapter_after["correct"] == 2
        assert chapter_after["answered"] == 3
        assert chapter_after["level"] == "CONSISTENT"
        assert chapter_after["latest_mistake_quiz_id"] is None
        assert after["totals"]["open_mistakes"] == 0
        assert after["totals"]["points_consistent"] == len(chapter_after["knowledge_points"])
        assert not _forbidden_paths(after), _forbidden_paths(after)


@pytest.mark.asyncio
async def test_galaxy_is_owner_scoped_and_honours_memory_use_toggle(
    content_session, test_settings: Settings
):
    settings = teaching_settings(test_settings)
    await import_package(content_session, load_package(FIXTURE_PACKAGE), dry_run=False)
    revision = await revision_by_slug(content_session, "t06-fixture-course", "ch01", 1)
    assert revision is not None

    user_a = await create_synthetic_user(
        settings, username="galaxy.owner.a", password=PASSWORD, stage="PRIMARY_LOWER", grade=2
    )
    await create_synthetic_user(
        settings, username="galaxy.owner.b", password=PASSWORD, stage="PRIMARY_LOWER", grade=2
    )

    content_session.add(
        PersonalMemoryItem(
            id=uuid.uuid4(),
            owner_user_id=user_a.id,
            key="interest-1",
            category="INTEREST",
            statement="喜欢观察星星和探索人工智能",
            statement_basis="EXPLICIT",
            status="ACTIVE",
            manual=False,
            observed_at=datetime.now(UTC),
        )
    )
    await content_session.commit()

    client = create_app_client(settings)
    async with client:
        await login(client, "galaxy.owner.a", PASSWORD)
        read_res = await client.post(
            "/api/v1/reading-events",
            json={
                "client_event_id": "galaxy-owner-read-1",
                "chapter_id": str(revision.chapter_id),
                "revision": 1,
                "event_kind": "ENTER",
            },
            headers=await csrf_headers(client),
        )
        assert read_res.status_code == 200

        galaxy_a = (await client.get("/api/v1/learning/galaxy")).json()
        assert galaxy_a["totals"]["chapters_read"] == 1
        assert galaxy_a["memory"]["use_enabled"] is True
        assert len(galaxy_a["memory"]["interests"]) == 1
        assert galaxy_a["memory"]["interests"][0]["credibility"] == "STATED"

        # Disable memory usage for tutoring -> interests hidden from galaxy nebulae.
        content_session.add(
            PersonalMemoryState(owner_user_id=user_a.id, auto_enabled=True, use_enabled=False)
        )
        await content_session.commit()
        galaxy_a_off = (await client.get("/api/v1/learning/galaxy")).json()
        assert galaxy_a_off["memory"]["use_enabled"] is False
        assert galaxy_a_off["memory"]["interests"] == []

        # Student B sees none of Student A's reading or memory.
        await login(client, "galaxy.owner.b", PASSWORD)
        galaxy_b = (await client.get("/api/v1/learning/galaxy")).json()
        assert galaxy_b["totals"]["chapters_read"] == 0
        assert galaxy_b["memory"]["interests"] == []
        assert galaxy_b["memory"]["categories"] == {}


@pytest.mark.asyncio
async def test_chapter_quiz_generation_reuses_inflight_job_and_reports_progress(
    content_session, test_settings: Settings
):
    settings = teaching_settings(test_settings).model_copy(update={"assessment_autorun": False})
    await import_package(content_session, load_package(FIXTURE_PACKAGE), dry_run=False)
    revision = await revision_by_slug(content_session, "t06-fixture-course", "ch02", 1)
    assert revision is not None
    await create_synthetic_user(
        settings, username="galaxy.reuse", password=PASSWORD, stage="JUNIOR", grade=8
    )

    client = create_app_client(settings)
    async with client:
        await login(client, "galaxy.reuse", PASSWORD)
        headers = await csrf_headers(client)
        first = await client.post(
            "/api/v1/quiz-generation-jobs",
            json={"chapter_id": str(revision.chapter_id), "idempotency_key": "reuse-job-key-01"},
            headers=headers,
        )
        assert first.status_code == 202, first.text
        job1 = first.json()["job"]
        assert job1["status"] == "QUEUED"
        assert job1["request_summary"]["count"] == 3
        assert job1["request_summary"]["generated_count"] == 0
        assert job1["request_summary"]["topic"]

        # Re-entering with a brand new idempotency key while still QUEUED reuses the same job.
        second = await client.post(
            "/api/v1/quiz-generation-jobs",
            json={"chapter_id": str(revision.chapter_id), "idempotency_key": "reuse-job-key-02"},
            headers=headers,
        )
        assert second.status_code == 202, second.text
        assert second.json()["job"]["id"] == job1["id"]

        listed = await client.get(f"/api/v1/quiz-generation-jobs?chapter_id={revision.chapter_id}")
        assert listed.status_code == 200
        assert [item["id"] for item in listed.json()["items"]] == [job1["id"]]
