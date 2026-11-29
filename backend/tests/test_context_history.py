"""V4 phase 3: lesson continuity and on-demand episodic retrieval.

The acceptance points are the ones that were previously impossible on the local
runtime: a chapter lesson continues across turns, and an older turn is recovered
only when the student refers back — never for another account, never after the
forget cutoff, and never at the cost of the current message.
"""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from pathlib import Path

import pytest

from app.integrations.knodo.fixture import teaching_response_payload
from app.integrations.knodo.operations import Operation
from app.integrations.knodo.types import GatewayResult, GatewayStatus, GatewayUsage
from app.jobs import teaching_worker
from app.modules.context import history as history_module
from app.modules.context.aliases import expand, phrases, terms
from app.modules.memory.automatic import state_for
from app.modules.teaching.models import AgentRun
from app.modules.teaching.service import create_free_session, create_session, create_turn
from tests.identity_helpers import create_synthetic_user
from tests.teaching_helpers import prepare_fixture_course, teaching_settings

CASES = Path(__file__).resolve().parent / "fixtures" / "context_retrieval_cases.json"


class CaptureGateway:
    def __init__(self) -> None:
        self.requests: list[dict] = []

    def continuation_scope(self, *_args, **_kwargs):
        return None

    async def invoke(self, operation: Operation, request: dict, **_kwargs) -> GatewayResult:
        self.requests.append(request)
        payload = teaching_response_payload(Operation(operation), request)
        payload["source_refs"] = []
        payload["evidence_refs"] = []
        payload["action"] = None
        payload["followup_question"] = None
        return GatewayResult(
            invocation_id=str(uuid.uuid4()),
            operation=Operation(operation),
            mode="fixture",
            status=GatewayStatus.OK,
            output=payload,
            error=None,
            usage=GatewayUsage(input_bytes=1, output_bytes=1, duration_ms=1, upstream_calls=1),
            remote_metadata={
                "provider": "fixture",
                "usage": {"input_tokens": 9, "output_tokens": 2},
            },
            fixture=True,
        )


async def _user(settings, name: str):
    return await create_synthetic_user(
        settings, username=name, password="synthetic-pass-1", stage="PRIMARY_LOWER", grade=2
    )


async def _turn(db, user, session, message: str, key: str) -> AgentRun:
    run, _created = await create_turn(
        db,
        user=user,
        session=session,
        operation=Operation.TEACH_TURN.value,
        message=message,
        idempotency_key=key,
    )
    return run


def test_retrieval_fixture_matches_the_alias_rules() -> None:
    document = json.loads(CASES.read_text(encoding="utf-8"))
    for case in document["cases"]:
        assert history_module.referential_intent(case["query"]) is case["trigger"], case["name"]
        alias_names, concepts = expand(case["query"], terms(case["query"]))
        assert list(concepts) == case["alias_concepts"], case["name"]
        history_terms = set(terms(case["history"]))
        base = set(terms(case["query"]))
        alias_in_history = [name for name in alias_names if name in case["history"]]
        if case["overlap"] == "base":
            assert base & history_terms, case["name"]
        elif case["overlap"] == "alias":
            assert alias_in_history, case["name"]
        else:
            assert not alias_in_history, case["name"]


def test_referential_intent_families() -> None:
    assert history_module.referential_intent("刚才那个方法为什么成立？")
    assert history_module.referential_intent("接着之前的内容讲")
    assert history_module.referential_intent("你讲过第二种解法吗")
    assert not history_module.referential_intent("请解释一下导数的定义")
    assert not history_module.referential_intent("")


def test_phrase_bonus_is_bounded_and_content_only() -> None:
    assert "单调性" in phrases("单调性怎么判断")
    assert len(phrases("函数" * 200)) <= 16


@pytest.mark.asyncio
async def test_lesson_turn_now_continues_the_previous_turn(content_session, test_settings) -> None:
    settings = teaching_settings(
        test_settings,
        context_builder_mode="on",
        context_history_mode="all",
    )
    revision = await prepare_fixture_course(content_session)
    user = await _user(settings, "ctx.history.lesson")
    session = await create_session(
        content_session, settings=settings, user=user, chapter_id=revision.chapter_id
    )
    first = await _turn(content_session, user, session, "第一步先讲什么", "ctx-lesson-1")
    assert (
        await teaching_worker.execute_run(settings, CaptureGateway(), str(first.id)) == "SUCCEEDED"
    )

    second = await _turn(content_session, user, session, "刚才第一步讲了什么", "ctx-lesson-2")
    gateway = CaptureGateway()
    assert await teaching_worker.execute_run(settings, gateway, str(second.id)) == "SUCCEEDED"
    student_input = gateway.requests[-1]["student_input"]
    assert student_input.endswith("刚才第一步讲了什么")
    assert "先前对话记录" in student_input
    assert "第一步先讲什么" in student_input


@pytest.mark.asyncio
async def test_lesson_continuity_stays_off_by_default(content_session, test_settings) -> None:
    settings = teaching_settings(test_settings, context_builder_mode="on")
    revision = await prepare_fixture_course(content_session)
    user = await _user(settings, "ctx.history.default")
    session = await create_session(
        content_session, settings=settings, user=user, chapter_id=revision.chapter_id
    )
    first = await _turn(content_session, user, session, "第一章的问题", "ctx-def-1")
    assert (
        await teaching_worker.execute_run(settings, CaptureGateway(), str(first.id)) == "SUCCEEDED"
    )
    second = await _turn(content_session, user, session, "第一章的追问", "ctx-def-2")
    gateway = CaptureGateway()
    assert await teaching_worker.execute_run(settings, gateway, str(second.id)) == "SUCCEEDED"
    assert "先前对话记录" not in gateway.requests[-1]["student_input"]


@pytest.mark.asyncio
async def test_cross_session_history_is_recovered_for_a_referential_question(
    content_session, test_settings
) -> None:
    settings = teaching_settings(
        test_settings,
        context_builder_mode="on",
        context_episodic_mode="on",
    )
    user = await _user(settings, "ctx.episodic")
    old_session = await create_free_session(content_session, settings=settings, user=user)
    old = await _turn(
        content_session, user, old_session, "请讲一下函数单调性的判断方法", "ctx-epi-1"
    )
    assert await teaching_worker.execute_run(settings, CaptureGateway(), str(old.id)) == "SUCCEEDED"

    new_session = await create_free_session(content_session, settings=settings, user=user)
    question = await _turn(
        content_session, user, new_session, "之前你讲过的函数增减性判断方法是什么？", "ctx-epi-2"
    )
    gateway = CaptureGateway()
    assert await teaching_worker.execute_run(settings, gateway, str(question.id)) == "SUCCEEDED"
    student_input = gateway.requests[-1]["student_input"]
    assert "相关历史片段" in student_input
    assert "单调性" in student_input
    assert str(old.id) not in student_input  # run ids are never leaked into the prompt


@pytest.mark.asyncio
async def test_history_is_never_taken_from_another_account(content_session, test_settings) -> None:
    settings = teaching_settings(
        test_settings, context_builder_mode="on", context_episodic_mode="on"
    )
    owner = await _user(settings, "ctx.episodic.owner")
    other = await _user(settings, "ctx.episodic.other")
    other_session = await create_free_session(content_session, settings=settings, user=other)
    other_run = await _turn(
        content_session, other, other_session, "别的学生的函数单调性问题", "ctx-other-1"
    )
    assert (
        await teaching_worker.execute_run(settings, CaptureGateway(), str(other_run.id))
        == "SUCCEEDED"
    )

    session = await create_free_session(content_session, settings=settings, user=owner)
    question = await _turn(
        content_session, owner, session, "之前你讲过的函数增减性判断方法是什么？", "ctx-own-1"
    )
    gateway = CaptureGateway()
    assert await teaching_worker.execute_run(settings, gateway, str(question.id)) == "SUCCEEDED"
    assert "别的学生" not in gateway.requests[-1]["student_input"]


@pytest.mark.asyncio
async def test_forget_cutoff_stops_both_recent_and_retrieved_history(
    content_session, test_settings
) -> None:
    settings = teaching_settings(
        test_settings,
        context_builder_mode="on",
        context_history_mode="all",
        context_episodic_mode="on",
    )
    user = await _user(settings, "ctx.forget")
    session = await create_free_session(content_session, settings=settings, user=user)
    first = await _turn(content_session, user, session, "请讲一下函数单调性", "ctx-forget-1")
    assert (
        await teaching_worker.execute_run(settings, CaptureGateway(), str(first.id)) == "SUCCEEDED"
    )

    state = await state_for(content_session, user.id, create=False)
    assert state is not None
    state.history_after = datetime.now(UTC)
    await content_session.commit()

    question = await _turn(
        content_session, user, session, "之前讲过的函数增减性方法", "ctx-forget-2"
    )
    gateway = CaptureGateway()
    assert await teaching_worker.execute_run(settings, gateway, str(question.id)) == "SUCCEEDED"
    student_input = gateway.requests[-1]["student_input"]
    assert "先前对话记录" not in student_input
    assert "相关历史片段" not in student_input


@pytest.mark.asyncio
async def test_a_full_length_message_leaves_no_room_for_history(
    content_session, test_settings
) -> None:
    settings = teaching_settings(
        test_settings,
        context_builder_mode="on",
        context_history_mode="all",
        context_episodic_mode="on",
    )
    user = await _user(settings, "ctx.full")
    session = await create_free_session(content_session, settings=settings, user=user)
    first = await _turn(content_session, user, session, "先讲单调性", "ctx-full-1")
    assert (
        await teaching_worker.execute_run(settings, CaptureGateway(), str(first.id)) == "SUCCEEDED"
    )

    message = "问" * 8000
    question = await _turn(content_session, user, session, message, "ctx-full-2")
    gateway = CaptureGateway()
    assert await teaching_worker.execute_run(settings, gateway, str(question.id)) == "SUCCEEDED"
    assert gateway.requests[-1]["student_input"] == message
