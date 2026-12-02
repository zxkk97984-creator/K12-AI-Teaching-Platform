import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.jobs.memory_worker import run_once
from app.modules.ai.models import AIConfiguration
from app.modules.ai.schemas import RegistryData
from app.modules.ai.service import initial_data, resolve
from app.modules.memory.automatic import (
    KeywordMemoryRetriever,
    apply_extraction,
    delete_chat_memory,
    enqueue_run,
    history_backfill,
    item_action,
    settings_update,
    state_for,
)
from app.modules.memory.automatic_models import MemoryTask, PersonalMemoryItem
from app.modules.memory.contracts import ExtractionResponse, SourceMessage
from app.modules.memory.service import get_memory_context_revision
from app.modules.teaching.models import ConversationMessage
from app.modules.teaching.service import create_free_session, create_turn
from tests.identity_helpers import create_synthetic_user


async def student(settings, name="auto.memory"):
    return await create_synthetic_user(settings, username=name, password="synthetic-pass-1")


def source(text="我喜欢天文。", session_id=None):
    return SourceMessage(
        id=str(uuid.uuid4()),
        session_id=str(session_id or uuid.uuid4()),
        text=text,
        observed_at=datetime.now(UTC).isoformat(),
    )


async def saved_source(db, user, text="我喜欢天文。", *, session_id=None, observed_at=None):
    from app.config import Settings

    if session_id is None:
        session = await create_free_session(db, settings=Settings(), user=user)
        session_id = session.id
    row = ConversationMessage(
        owner_user_id=user.id,
        session_id=session_id,
        role="USER",
        content_markdown=text,
        created_at=observed_at or datetime.now(UTC),
    )
    db.add(row)
    await db.flush()
    return SourceMessage(
        id=str(row.id),
        session_id=str(row.session_id),
        observed_at=row.created_at.isoformat(),
        text=text,
    )


def response(s, statement="喜欢天文", key="interest:天文", certainty="EXPLICIT"):
    return ExtractionResponse(
        request_id="test",
        facts=[
            dict(
                key=key,
                category="INTEREST",
                statement=statement,
                source_message_id=s.id,
                quote=s.text,
                certainty=certainty,
                valid_until=None,
            )
        ],
    )


@pytest.mark.asyncio
async def test_auto_update_does_not_invalidate_chat_and_manual_edit_wins(
    content_session, test_settings
):
    db = content_session
    user = await student(test_settings)
    await state_for(db, user.id)
    s = await saved_source(db, user)
    assert await apply_extraction(db, user.id, response(s), [s]) == 1
    await db.commit()
    assert await get_memory_context_revision(db, owner_user_id=user.id) == 0
    item = await db.scalar(select(PersonalMemoryItem))
    await item_action(
        db, user.id, item.id, base_revision=1, action="EDIT", statement="现在更喜欢生物"
    )
    assert await get_memory_context_revision(db, owner_user_id=user.id) > 0
    assert await apply_extraction(db, user.id, response(source()), [s]) == 0
    new = await saved_source(db, user, "我喜欢天文。")
    assert await apply_extraction(db, user.id, response(new), [new]) == 0
    assert item.statement == "现在更喜欢生物"


@pytest.mark.asyncio
async def test_forget_blocks_replay_and_owner_context(content_session, test_settings):
    db = content_session
    user = await student(test_settings)
    other = await student(test_settings, "auto.other")
    s = await saved_source(db, user)
    await apply_extraction(db, user.id, response(s), [s])
    await db.commit()
    item = await db.scalar(select(PersonalMemoryItem))
    assert await KeywordMemoryRetriever().retrieve(db, other.id, "天文") == []
    item_id = item.id
    with pytest.raises(LookupError):
        await item_action(db, other.id, item.id, base_revision=1, action="FORGET")
    await db.rollback()
    await item_action(db, user.id, item_id, base_revision=1, action="FORGET")
    assert await apply_extraction(db, user.id, response(s), [s]) == 0
    assert await KeywordMemoryRetriever().retrieve(db, user.id, "天文") == []


@pytest.mark.asyncio
async def test_rejects_sensitive_hypothetical_and_invalid_sources(content_session, test_settings):
    db = content_session
    user = await student(test_settings)
    for text in ["假如我喜欢天文。", "我喜欢天文，密码是 ABC。"]:
        s = await saved_source(db, user, text)
        assert await apply_extraction(db, user.id, response(s), [s]) == 0
    s = await saved_source(db, user)
    assert await apply_extraction(db, user.id, response(s), []) == 0
    uncertain = response(s, certainty="UNCERTAIN")
    await apply_extraction(db, user.id, uncertain, [s])
    await db.commit()
    assert await KeywordMemoryRetriever().retrieve(db, user.id, "天文") == []


@pytest.mark.asyncio
async def test_duplicate_and_older_backfill_do_not_overwrite_current(
    content_session, test_settings
):
    db = content_session
    user = await student(test_settings)
    s = await saved_source(db, user)
    assert await apply_extraction(db, user.id, response(s), [s]) == 1
    assert await apply_extraction(db, user.id, response(s), [s]) == 0
    old = await saved_source(
        db, user, "我喜欢物理。", observed_at=datetime.now(UTC) - timedelta(days=2)
    )
    assert await apply_extraction(db, user.id, response(old, "喜欢物理"), [old]) == 0
    item = await db.scalar(select(PersonalMemoryItem))
    assert item.statement == "喜欢天文"


@pytest.mark.asyncio
async def test_durable_worker_and_backfill_are_idempotent(content_session, test_settings):
    db = content_session
    settings = test_settings.model_copy(
        update={"gateway_mode": "fixture", "memory_coalesce_seconds": 0}
    )
    user = await student(settings)
    session = await create_free_session(db, settings=settings, user=user)
    run, _ = await create_turn(
        db,
        user=user,
        session=session,
        operation="TEACH_TURN",
        message="我喜欢天文。",
        idempotency_key="auto-worker-1",
    )
    run.status = "SUCCEEDED"
    await enqueue_run(db, run, immediate=True)
    await enqueue_run(db, run, immediate=True)
    await db.commit()
    assert await run_once(settings) == 1
    assert await run_once(settings) == 0
    session_id = session.id
    db.expire_all()
    item = await db.scalar(select(PersonalMemoryItem))
    assert item.statement == "喜欢天文"
    await history_backfill(db, user.id, [session_id])
    assert await run_once(settings) == 0
    tasks = list(await db.scalars(select(MemoryTask)))
    assert len(tasks) == 1 and tasks[0].status == "SUCCEEDED"


@pytest.mark.asyncio
async def test_late_extraction_cannot_resurrect_after_disable(content_session, test_settings):
    db = content_session
    settings = test_settings.model_copy(update={"gateway_mode": "fixture"})
    user = await student(settings)
    session = await create_free_session(db, settings=settings, user=user)
    run, _ = await create_turn(
        db,
        user=user,
        session=session,
        operation="TEACH_TURN",
        message="我喜欢天文。",
        idempotency_key="auto-late-1",
    )
    run.status = "SUCCEEDED"
    await enqueue_run(db, run, immediate=True)
    await db.commit()

    async def delayed(settings, payload, target):
        await settings_update(db, user.id, 1, False, False)
        return response(payload.sources[0])

    await run_once(settings, extractor=delayed)
    assert await db.scalar(select(PersonalMemoryItem)) is None


@pytest.mark.asyncio
async def test_chat_delete_keep_and_forget(content_session, test_settings):
    db = content_session
    user = await student(test_settings)
    s = await saved_source(db, user)
    await apply_extraction(db, user.id, response(s), [s])
    await db.commit()
    await delete_chat_memory(db, user.id, uuid.UUID(s.session_id), False)
    row = await db.scalar(select(PersonalMemoryItem))
    assert row.status == "ACTIVE" and row.sources[0]["deleted"]
    await delete_chat_memory(db, user.id, uuid.UUID(s.session_id), True)
    assert row.status == "REMOVED"


@pytest.mark.asyncio
async def test_registry_routes_and_pinned_teacher_configuration(content_session, test_settings):
    data = initial_data(test_settings)
    for a in data["agents"]:
        if a["id"] in ("primary", "junior"):
            a.update(
                enabled=True,
                bot_id="bot-" + a["id"],
                workspace_id="workspace",
                remote_memory_disabled=True,
            )
    data["routes"] = [
        dict(operation="TEACH_TURN", stage="PRIMARY_LOWER", agent_id="primary"),
        dict(operation="TEACH_TURN", stage="JUNIOR", agent_id="junior"),
    ]
    RegistryData.model_validate(data)
    content_session.add(AIConfiguration(id=1, revision=1, data=data))
    await content_session.commit()
    primary = await resolve(content_session, "TEACH_TURN", "PRIMARY_LOWER")
    junior = await resolve(content_session, "TEACH_TURN", "JUNIOR")
    assert primary["bot_id"] != junior["bot_id"]
    assert (await resolve(content_session, "TEACH_TURN", "JUNIOR", primary))["id"] == "primary"
    data["routes"].append(data["routes"][0])
    with pytest.raises(ValueError):
        RegistryData.model_validate(data)


@pytest.mark.asyncio
async def test_admin_configuration_and_memory_http_ownership(
    client, content_session, test_settings
):
    from app.modules.identity.models import UserRole
    from tests.identity_helpers import auth_headers, csrf, login

    await student(test_settings, "auto.http.student")
    await login(client, "auto.http.student", "synthetic-pass-1")
    assert (await client.get("/api/v1/admin/ai/configuration")).status_code == 403
    initial = await client.get("/api/v1/growth/personal-memory")
    assert initial.status_code == 200 and initial.json()["settings"]["auto_enabled"]
    token = await csrf(client)
    changed = await client.patch(
        "/api/v1/growth/personal-memory/settings",
        json={"base_revision": 1, "auto_enabled": True, "use_enabled": False},
        headers=auth_headers(token),
    )
    assert changed.status_code == 200 and not changed.json()["settings"]["use_enabled"]
    stale = await client.patch(
        "/api/v1/growth/personal-memory/settings",
        json={"base_revision": 1, "auto_enabled": True, "use_enabled": True},
        headers=auth_headers(token),
    )
    assert stale.status_code == 409
    await client.post("/api/v1/auth/logout", headers=auth_headers(token))
    await create_synthetic_user(
        test_settings,
        username="auto.http.admin",
        password="synthetic-pass-1",
        role=UserRole.ADMIN,
        stage=None,
        grade=None,
    )
    await login(client, "auto.http.admin", "synthetic-pass-1")
    config = (await client.get("/api/v1/admin/ai/configuration")).json()
    token = await csrf(client)
    saved = await client.put(
        "/api/v1/admin/ai/configuration",
        json={"base_revision": config["revision"], "data": config["data"]},
        headers=auth_headers(token),
    )
    assert saved.status_code == 200
    assert "PAT" not in saved.text
    assert (await client.get("/api/v1/growth/personal-memory")).status_code == 403
    prompt = await client.get("/api/v1/admin/ai/agents/primary/prompt-template")
    assert prompt.status_code == 200 and "小学教师" in prompt.json()["prompt"]


@pytest.mark.asyncio
async def test_local_memory_admin_uses_the_registered_assets(
    client, app, content_session, test_settings, monkeypatch
):
    from app.modules.ai import extraction
    from app.modules.ai.models import AIConfiguration
    from app.modules.identity.models import UserRole
    from app.scripts.configure_local_agent import apply_local_routes, asset_revision
    from tests.identity_helpers import auth_headers, csrf, login

    revision = asset_revision()
    data = apply_local_routes({"agents": [], "routes": [], "capabilities": []}, revision)
    content_session.add(AIConfiguration(id=1, revision=1, data=data))
    await content_session.commit()
    app.state.settings = test_settings.model_copy(update={"gateway_mode": "local"})
    await create_synthetic_user(
        test_settings,
        username="auto.local.probe",
        password="synthetic-pass-1",
        role=UserRole.ADMIN,
        stage=None,
        grade=None,
    )
    await login(client, "auto.local.probe", "synthetic-pass-1")
    path = "/api/v1/admin/ai/agents/local-memory"
    template = await client.get(f"{path}/prompt-template")
    assert template.status_code == 200
    assert "记忆提取（MEMORY_EXTRACT）" in template.json()["prompt"]
    assert "本地 DSH" in template.json()["notice"]

    async def synthetic_extract(_settings, request, target):
        assert target["agent_key"] == "memory-curator" and target["asset_revision"] == revision
        observation = request.sources[0]
        return ExtractionResponse(
            request_id=request.request_id,
            facts=[
                dict(
                    key="interest:astronomy",
                    category="INTEREST",
                    statement="喜欢观察星星",
                    source_message_id=observation.id,
                    quote="我喜欢观察星星",
                    certainty="EXPLICIT",
                )
            ],
        )

    monkeypatch.setattr(extraction, "extract", synthetic_extract)
    token = await csrf(client)
    proof = await client.post(f"{path}/probe", headers=auth_headers(token))
    assert proof.status_code == 200
    assert proof.json()["mode"] == "local" and proof.json()["status"] == "PASSED"


@pytest.mark.asyncio
async def test_worker_claims_an_account_once(content_session, test_settings):
    import asyncio

    db = content_session
    settings = test_settings.model_copy(
        update={"gateway_mode": "fixture", "memory_coalesce_seconds": 0}
    )
    user = await student(settings, "auto.concurrent")
    session = await create_free_session(db, settings=settings, user=user)
    run, _ = await create_turn(
        db,
        user=user,
        session=session,
        operation="TEACH_TURN",
        message="我喜欢画画。",
        idempotency_key="auto-concurrent",
    )
    run.status = "SUCCEEDED"
    await enqueue_run(db, run, immediate=True)
    await db.commit()
    assert sum(await asyncio.gather(run_once(settings), run_once(settings))) == 1
    assert len(list(await db.scalars(select(PersonalMemoryItem)))) == 1


def test_database_targets_do_not_require_legacy_environment_ids(test_settings, monkeypatch):
    from app.config import Settings

    monkeypatch.setenv("KNODO_PAT", "synthetic-test-token")
    values = test_settings.model_dump()
    values.update(
        gateway_mode="knodo",
        knodo_base_url="https://knodo.vip",
        knodo_tutor_bot_id=None,
        knodo_tutor_workspace_id=None,
        knodo_designer_bot_id=None,
        knodo_designer_workspace_id=None,
    )
    settings = Settings(**values)
    assert settings.knodo_tutor_bot_id is None


@pytest.mark.asyncio
async def test_memory_worker_defers_while_quiz_generation_is_running(
    content_session, test_settings
):
    from app.modules.assessment.models import DesignerSession, GenerationJob

    db = content_session
    settings = test_settings.model_copy(
        update={
            "gateway_mode": "fixture",
            "memory_coalesce_seconds": 0,
            "memory_max_wait_seconds": 120,
        }
    )
    user = await student(settings, "auto.defer.quiz")
    session = await create_free_session(db, settings=settings, user=user)
    run, _ = await create_turn(
        db,
        user=user,
        session=session,
        operation="TEACH_TURN",
        message="我喜欢机器人编程。",
        idempotency_key="auto-defer-turn",
    )
    run.status = "SUCCEEDED"
    await enqueue_run(db, run)
    designer_session = DesignerSession(
        owner_user_id=user.id,
        chapter_id=None,
        revision_id=None,
        source_conversation_id=session.id,
        curriculum_revision="conv:r1",
        stage="JUNIOR",
    )
    db.add(designer_session)
    await db.flush()
    active_job = GenerationJob(
        owner_user_id=user.id,
        designer_session_id=designer_session.id,
        chapter_id=None,
        revision_id=None,
        source_conversation_id=session.id,
        operation="QUIZ_DRAFT",
        purpose="STUDENT",
        request_id="defer-check-1",
        request_hash="h" * 64,
        request_config={},
        status="RUNNING",
        gateway_mode="fixture",
        fixture=True,
        request_summary={"count": 3, "generated_count": 0},
    )
    db.add(active_job)
    await db.commit()

    # While quiz generation is RUNNING, memory extraction defers without burning attempts.
    assert await run_once(settings) == 0
    queued_task = await db.scalar(select(MemoryTask).where(MemoryTask.owner_user_id == user.id))
    assert queued_task is not None and queued_task.status == "QUEUED" and queued_task.attempt == 0

    # Once the quiz job finishes, memory extraction runs on the very next poll.
    active_job.status = "SUCCEEDED"
    await db.commit()
    assert await run_once(settings) == 1
    assert len(list(await db.scalars(select(PersonalMemoryItem)))) == 1
