"""V4 phase 5: credibility, the strict basis backfill and the five-layer map."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, text

from app.modules.learning.models import EvidenceItem
from app.modules.memory.automatic import KeywordMemoryRetriever
from app.modules.memory.automatic_models import PersonalMemoryEvent, PersonalMemoryItem
from app.modules.memory.layers import (
    BASIS_BACKFILL_SQL,
    CREDIBILITY_CONFIRMED,
    CREDIBILITY_STATED,
    CREDIBILITY_UNKNOWN,
    DELETED_MARKER,
    PROVENANCE_SOURCE_DELETED,
    PROVENANCE_UNKNOWN,
    PROVENANCE_VERIFIED,
    UNKNOWN_MARKER,
    credibility_for,
    injection_marker,
    item_flags,
    memory_map,
    provenance_state,
)
from app.modules.teaching.models import ConversationMessage
from app.modules.teaching.service import create_free_session
from tests.identity_helpers import create_synthetic_user
from tests.teaching_helpers import teaching_settings

NOW = datetime.now(UTC)


def _item(**overrides) -> PersonalMemoryItem:
    values = {
        "owner_user_id": uuid.uuid4(),
        "key": "preference:example",
        "category": "PREFERENCE",
        "statement": "学生表达过的偏好",
        "status": "ACTIVE",
        "manual": False,
        "revision": 1,
        "sources": [],
        "observed_at": NOW,
        "statement_basis": "UNKNOWN",
    }
    values.update(overrides)
    return PersonalMemoryItem(**values)


def test_credibility_never_comes_from_status() -> None:
    manual = _item(manual=True, statement_basis="UNKNOWN")
    assert credibility_for(manual) == CREDIBILITY_CONFIRMED

    stated = _item(statement_basis="EXPLICIT", sources=[{"message_id": "m", "deleted": False}])
    assert credibility_for(stated) == CREDIBILITY_STATED
    assert provenance_state(stated) == PROVENANCE_VERIFIED
    assert injection_marker(CREDIBILITY_STATED, PROVENANCE_VERIFIED) == ""

    unknown_active = _item(status="ACTIVE", statement_basis="UNKNOWN")
    assert credibility_for(unknown_active) == CREDIBILITY_UNKNOWN
    assert provenance_state(unknown_active) == PROVENANCE_UNKNOWN
    assert injection_marker(CREDIBILITY_UNKNOWN, PROVENANCE_UNKNOWN) == UNKNOWN_MARKER

    deleted = _item(sources=[{"message_id": "m", "deleted": True}])
    assert provenance_state(deleted) == PROVENANCE_SOURCE_DELETED
    assert injection_marker(CREDIBILITY_UNKNOWN, PROVENANCE_SOURCE_DELETED) == DELETED_MARKER


def test_item_flags_separate_expiry_from_credibility() -> None:
    expired = _item(valid_until=NOW - timedelta(days=1), statement_basis="EXPLICIT")
    flags = item_flags(expired)
    assert flags["injectable"] is False
    assert flags["credibility"] == CREDIBILITY_STATED


async def _owner(settings, name: str):
    return await create_synthetic_user(settings, username=name, password="synthetic-pass-1")


async def _session_message(db, settings, user, *, role: str = "USER", text: str = "原话"):
    session = await create_free_session(db, settings=settings, user=user)
    message = ConversationMessage(
        owner_user_id=user.id,
        session_id=session.id,
        role=role,
        content_markdown=text,
        created_at=datetime.now(UTC),
    )
    db.add(message)
    await db.commit()
    return message


async def _add_item(
    db, owner, *, sources: list[dict], basis: str = "UNKNOWN"
) -> PersonalMemoryItem:
    item = _item(
        owner_user_id=owner.id,
        key=f"preference:{uuid.uuid4().hex[:12]}",
        sources=sources,
        statement_basis=basis,
    )
    db.add(item)
    await db.commit()
    return item


@pytest.mark.asyncio
async def test_backfill_only_marks_verifiable_user_messages(content_session, test_settings) -> None:
    settings = teaching_settings(test_settings)
    owner = await _owner(settings, "layers.backfill")
    other = await _owner(settings, "layers.backfill.other")

    user_message = await _session_message(content_session, settings, owner, role="USER")
    assistant_message = await _session_message(
        content_session, settings, owner, role="ASSISTANT", text="老师的话"
    )
    other_message = await _session_message(content_session, settings, other, role="USER")

    explicit = await _add_item(
        content_session,
        owner,
        sources=[
            {
                "message_id": str(user_message.id),
                "session_id": str(user_message.session_id),
                "deleted": False,
            }
        ],
    )
    role_wrong = await _add_item(
        content_session,
        owner,
        sources=[{"message_id": str(assistant_message.id), "deleted": False}],
    )
    deleted = await _add_item(
        content_session,
        owner,
        sources=[{"message_id": str(user_message.id), "deleted": True}],
    )
    empty = await _add_item(content_session, owner, sources=[])
    cross_owner = await _add_item(
        content_session,
        owner,
        sources=[{"message_id": str(other_message.id), "deleted": False}],
    )
    malformed = await _add_item(
        content_session, owner, sources=[{"message_id": "not-a-uuid", "deleted": False}]
    )
    edited = await _add_item(
        content_session,
        owner,
        sources=[{"message_id": str(user_message.id), "deleted": False}],
    )
    content_session.add(
        PersonalMemoryEvent(
            owner_user_id=owner.id,
            item_id=edited.id,
            revision=2,
            action="EDIT",
            statement="学生改写过的内容",
        )
    )
    # A model inference with a perfectly valid source must never be promoted by
    # the historical backfill; an operator re-running the SQL must be safe.
    inferred = await _add_item(
        content_session,
        owner,
        sources=[{"message_id": str(user_message.id), "deleted": False}],
        basis="INFERRED",
    )
    uppercase_deleted = await _add_item(
        content_session,
        owner,
        sources=[{"message_id": str(user_message.id), "deleted": "TRUE"}],
    )
    weird_sources = await _add_item(content_session, owner, sources=[])
    await content_session.execute(
        text("UPDATE personal_memory_items SET sources = '{}'::jsonb WHERE id = :id"),
        {"id": weird_sources.id},
    )
    await content_session.commit()

    for _ in range(2):  # idempotent: the second run must change nothing
        await content_session.execute(text(BASIS_BACKFILL_SQL))
        await content_session.commit()
    # The test session was created with expire_on_commit=False, so refresh the
    # identity map before reading the values the SQL rewrote.
    content_session.expire_all()

    by_id = {
        item.id: item.statement_basis
        for item in await content_session.scalars(
            select(PersonalMemoryItem).where(PersonalMemoryItem.owner_user_id == owner.id)
        )
    }
    assert by_id[explicit.id] == "EXPLICIT"
    assert by_id[inferred.id] == "INFERRED"
    for item in (
        role_wrong,
        deleted,
        empty,
        cross_owner,
        malformed,
        edited,
        uppercase_deleted,
        weird_sources,
    ):
        assert by_id[item.id] == "UNKNOWN"


@pytest.mark.asyncio
async def test_retriever_marks_unknown_and_deleted_sources(content_session, test_settings) -> None:
    settings = teaching_settings(test_settings)
    owner = await _owner(settings, "layers.markers")
    message = await _session_message(content_session, settings, owner, role="USER")
    unknown = await _add_item(content_session, owner, sources=[])
    deleted = await _add_item(
        content_session,
        owner,
        sources=[{"message_id": str(message.id), "deleted": True}],
    )
    verified = await _add_item(
        content_session,
        owner,
        sources=[{"message_id": str(message.id), "deleted": False}],
        basis="EXPLICIT",
    )

    items = await KeywordMemoryRetriever().retrieve(
        content_session, owner.id, "我的偏好", limit=6, settings=settings
    )
    summaries = {item["id"]: item["summary"] for item in items}
    assert summaries[f"personal-memory:{unknown.id}:v1"].startswith(UNKNOWN_MARKER)
    assert summaries[f"personal-memory:{deleted.id}:v1"].startswith(DELETED_MARKER)
    assert UNKNOWN_MARKER not in summaries[f"personal-memory:{verified.id}:v1"]

    strict = teaching_settings(
        test_settings,
        memory_inject_unknown_basis=False,
        memory_inject_source_deleted=False,
    )
    kept = await KeywordMemoryRetriever().retrieve(
        content_session, owner.id, "我的偏好", limit=6, settings=strict
    )
    assert [item["id"] for item in kept] == [f"personal-memory:{verified.id}:v1"]


@pytest.mark.asyncio
async def test_memory_map_reports_five_layers_and_only_real_links(
    content_session, test_settings
) -> None:
    settings = teaching_settings(test_settings)
    owner = await _owner(settings, "layers.map")
    other = await _owner(settings, "layers.map.other")
    message = await _session_message(content_session, settings, owner, role="USER")
    item = await _add_item(
        content_session,
        owner,
        sources=[
            {"message_id": str(message.id), "session_id": str(message.session_id), "deleted": False}
        ],
        basis="EXPLICIT",
    )
    await _add_item(content_session, other, sources=[])

    evidence = EvidenceItem(
        owner_user_id=owner.id,
        source_kind="QUIZ_ANSWERED",
        source_event_id=uuid.uuid4(),
        dedup_key=f"quiz:QUIZ_ANSWERED:{uuid.uuid4()}",
        outcome="CORRECT",
        objective_id="obj-monotonic",
        knowledge_point_slugs=["monotonicity"],
        source_ref={"question_id": "q1"},
        projection_rule_version="k12.evidence.projection.v1",
        observed_at=datetime.now(UTC),
    )
    content_session.add(evidence)
    await content_session.commit()

    payload = await memory_map(content_session, owner_user_id=owner.id)
    assert [layer["id"] for layer in payload["layers"]] == [
        "WORKING",
        "EPISODIC",
        "SEMANTIC",
        "LEARNING",
        "KNOWLEDGE",
    ]
    semantic = next(layer for layer in payload["layers"] if layer["id"] == "SEMANTIC")
    assert semantic["count"] >= 1
    assert payload["totals"]["semantic"]["stated"] == 1
    assert payload["totals"]["semantic"]["unknown"] == 0
    types = {link["type"] for link in payload["links"]}
    assert "SOURCED_FROM" in types
    assert "TARGETS_OBJECTIVE" in types
    assert any(link["from"]["id"] == str(item.id) for link in payload["links"])
    assert str(other.id) not in json.dumps(payload)
    serialized = json.dumps(payload, ensure_ascii=False)
    assert "%" not in serialized
