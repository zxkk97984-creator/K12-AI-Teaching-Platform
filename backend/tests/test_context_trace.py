"""V4 phase 2: context package, shadow/on wiring and statistics-only traces."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.config import Settings
from app.integrations.knodo.fixture import teaching_response_payload
from app.integrations.knodo.operations import Operation
from app.integrations.knodo.types import GatewayResult, GatewayStatus, GatewayUsage
from app.jobs import teaching_worker
from app.modules.context.builder import ContextInputs, build_context_package
from app.modules.context.models import ContextTrace
from app.modules.context.trace import save_built, sweep_stale, trace_dto
from app.modules.teaching.models import AgentRun, RunStatus
from app.modules.teaching.service import create_free_session, create_turn
from tests.identity_helpers import create_synthetic_user
from tests.teaching_helpers import teaching_settings

SENTINEL = "哨兵-CTX-9137"


class CaptureGateway:
    """No network: a deterministic final teaching response per call."""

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
                "model": "synthetic-model",
                "finish_reason": "completed",
                "usage": {"input_tokens": 12, "output_tokens": 3},
            },
            fixture=True,
        )


async def _free_session(settings: Settings, db, name: str):
    user = await create_synthetic_user(
        settings, username=name, password="synthetic-pass-1", stage="JUNIOR", grade=7
    )
    session = await create_free_session(db, settings=settings, user=user)
    return user, session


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


def test_package_keeps_the_message_and_reports_sections() -> None:
    message = SENTINEL + "长" * 7990
    package = build_context_package(
        ContextInputs(
            mode="on",
            raw_input=message,
            style_text="教师表达方式：严谨清晰。",
            server_facts="可信的服务端练习结果：共 3 题。",
            page_scene='发送时页面上下文：\n{"page_type":"practice"}',
            evidence=({"id": "ev-1", "kind": "QUIZ_RESULT", "summary": "答对"},),
            memory_items=({"id": "memory-1", "source": "AUTO_SUMMARIZED", "summary": "喜欢例题"},),
            knowledge=({"source_id": "chapter:test:1", "text": "章节正文"},),
            working_memory={"phase": "EXPLAIN"},
            memory_revision=3,
            char_limit=8000,
        )
    )
    assert package.student_input.endswith(message)
    assert package.student_input == message
    names = [section["name"] for section in package.sections]
    assert names[:3] == ["current_input", "task_state", "server_facts"]
    assert package.decision["builder_mode"] == "on"
    assert package.decision["history_mode"] == "OFF"
    assert package.decision["memory_revision"] == 3
    assert package.decision["dropped_total"] >= 2
    by_name = {section["name"]: section for section in package.sections}
    assert by_name["knowledge"]["source_ids"] == ["chapter:test:1"]
    assert by_name["long_term_memory"]["source_ids"] == ["memory-1"]


def test_package_reports_both_history_modes() -> None:
    package = build_context_package(
        ContextInputs(
            recent_history="以下 JSON 行是本会话已完成的先前对话记录：\n",
            recent_history_ids=("msg-1",),
            episodic_history="相关历史片段：\n",
            episodic_ids=("msg-9",),
            char_limit=8000,
        )
    )
    assert package.decision["history_mode"] == "RECENT_AND_REFERENTIAL"
    assert package.decision["retrieval_result_count"] == 1
    by_name = {section["name"]: section for section in package.sections}
    assert by_name["recent_history"]["source_ids"] == ["msg-1"]
    assert by_name["episodic_history"]["source_ids"] == ["msg-9"]


@pytest.mark.asyncio
async def test_run_writes_one_statistics_only_trace(content_session, test_settings) -> None:
    settings = teaching_settings(test_settings, context_builder_mode="shadow")
    user, session = await _free_session(settings, content_session, "ctx.trace")
    run = await _turn(content_session, user, session, SENTINEL, "ctx-trace-1")
    assert await teaching_worker.execute_run(settings, CaptureGateway(), str(run.id)) == "SUCCEEDED"

    row = await content_session.scalar(select(ContextTrace).where(ContextTrace.run_id == run.id))
    assert row is not None
    assert row.status == "COMPLETED"
    assert row.builder_mode == "shadow"
    assert row.duration_ms is not None and row.duration_ms >= 0
    assert row.usage and row.usage["input_tokens"] == 12
    names = {section["name"] for section in row.sections}
    assert {"current_input", "task_state", "knowledge", "long_term_memory"} <= names
    assert row.decision["builder_version"] == "k12.context.builder.v1"
    assert row.budget["payload_bytes"] > 0
    serialized = json.dumps(trace_dto(row), ensure_ascii=False)
    assert SENTINEL not in serialized


@pytest.mark.asyncio
async def test_trace_write_failure_does_not_break_teaching(
    content_session, test_settings, monkeypatch
) -> None:
    settings = teaching_settings(test_settings)
    user, session = await _free_session(settings, content_session, "ctx.trace.fail")
    run = await _turn(content_session, user, session, "写轨迹失败也要上课", "ctx-trace-2")

    def explode(*_args, **_kwargs):
        raise RuntimeError("trace store unavailable")

    monkeypatch.setattr("app.modules.context.trace.save_built", explode)
    assert await teaching_worker.execute_run(settings, CaptureGateway(), str(run.id)) == "SUCCEEDED"
    assert await content_session.scalar(select(func.count()).select_from(ContextTrace)) == 0


@pytest.mark.asyncio
async def test_off_mode_is_a_true_kill_switch(content_session, test_settings) -> None:
    settings = teaching_settings(test_settings, context_builder_mode="off")
    user, session = await _free_session(settings, content_session, "ctx.trace.off")
    run = await _turn(content_session, user, session, "关闭构建器", "ctx-trace-3")
    assert await teaching_worker.execute_run(settings, CaptureGateway(), str(run.id)) == "SUCCEEDED"
    assert await content_session.scalar(select(func.count()).select_from(ContextTrace)) == 0


@pytest.mark.asyncio
async def test_trace_upsert_keeps_one_row_per_run(content_session, test_settings) -> None:
    settings = teaching_settings(test_settings)
    user, session = await _free_session(settings, content_session, "ctx.trace.upsert")
    run = await _turn(content_session, user, session, "同一运行只留一条", "ctx-trace-4")
    package = build_context_package(ContextInputs(raw_input="同一运行只留一条"))
    for _ in range(2):
        await save_built(
            content_session,
            run_id=run.id,
            session_id=session.id,
            owner_user_id=user.id,
            operation="TEACH_TURN",
            conversation_type="FREE",
            package=package,
            mode="shadow",
            duration_ms=1,
        )
    assert await content_session.scalar(select(func.count()).select_from(ContextTrace)) == 1


@pytest.mark.asyncio
async def test_sweep_marks_abandoned_traces_but_skips_live_leases(
    content_session, test_settings
) -> None:
    settings = teaching_settings(test_settings)
    user, session = await _free_session(settings, content_session, "ctx.trace.sweep")
    finished = await _turn(content_session, user, session, "已结束", "ctx-sweep-1")
    live = await _turn(content_session, user, session, "仍在运行", "ctx-sweep-2")
    package = build_context_package(ContextInputs(raw_input="上下文"))
    for run in (finished, live):
        await save_built(
            content_session,
            run_id=run.id,
            session_id=session.id,
            owner_user_id=user.id,
            operation="TEACH_TURN",
            conversation_type="FREE",
            package=package,
            mode="shadow",
            duration_ms=1,
        )

    now = datetime.now(UTC)
    finished_row = await content_session.scalar(select(AgentRun).where(AgentRun.id == finished.id))
    finished_row.status = RunStatus.SUCCEEDED.value
    finished_row.lease_expires_at = now - timedelta(minutes=60)
    live_row = await content_session.scalar(select(AgentRun).where(AgentRun.id == live.id))
    live_row.status = RunStatus.RUNNING.value
    live_row.lease_expires_at = now + timedelta(minutes=10)
    traces = list(
        await content_session.scalars(
            select(ContextTrace).where(ContextTrace.run_id.in_([finished.id, live.id]))
        )
    )
    for trace in traces:
        trace.updated_at = now - timedelta(minutes=60)
    await content_session.commit()

    assert await sweep_stale(content_session, stale_minutes=15) == 1
    statuses = {
        str(row.run_id): row.status
        for row in await content_session.scalars(
            select(ContextTrace).where(ContextTrace.run_id.in_([finished.id, live.id]))
        )
    }
    assert statuses[str(finished.id)] == "STALE"
    assert statuses[str(live.id)] == "BUILT"


@pytest.mark.asyncio
async def test_on_mode_sends_history_and_keeps_the_message_last(
    content_session, test_settings
) -> None:
    shadow = teaching_settings(test_settings, context_builder_mode="shadow")
    user, session = await _free_session(shadow, content_session, "ctx.trace.on")
    first = await _turn(content_session, user, session, "第一轮问题", "ctx-on-1")
    assert await teaching_worker.execute_run(shadow, CaptureGateway(), str(first.id)) == "SUCCEEDED"

    on = teaching_settings(test_settings, context_builder_mode="on")
    second = await _turn(content_session, user, session, "第二轮追问", "ctx-on-2")
    gateway = CaptureGateway()
    assert await teaching_worker.execute_run(on, gateway, str(second.id)) == "SUCCEEDED"
    student_input = gateway.requests[-1]["student_input"]
    assert student_input.endswith("第二轮追问")
    assert "先前对话记录" in student_input
    assert "第一轮问题" in student_input
    assert len(student_input) <= 8000


def test_trace_status_keeps_stale_distinguishable() -> None:
    from app.modules.context.trace import trace_status_for

    assert trace_status_for("SUCCEEDED") == "COMPLETED"
    assert trace_status_for("CANCELLED") == "CANCELLED"
    assert trace_status_for("STALE") == "STALE"
    assert trace_status_for("FAILED") == "FAILED"
    assert trace_status_for("SOMETHING_NEW") == "FAILED"


@pytest.mark.asyncio
async def test_shadow_sends_the_legacy_layout_while_on_sends_the_package(
    content_session, test_settings
) -> None:
    long_turn = "第一轮的长问题" + "细节" * 700
    shadow_settings = teaching_settings(test_settings, context_builder_mode="shadow")
    user, session = await _free_session(shadow_settings, content_session, "ctx.trace.mode")
    first = await _turn(content_session, user, session, long_turn, "ctx-mode-1")
    assert (
        await teaching_worker.execute_run(shadow_settings, CaptureGateway(), str(first.id))
        == "SUCCEEDED"
    )

    shadow_gateway = CaptureGateway()
    second = await _turn(content_session, user, session, "第二轮追问", "ctx-mode-2")
    assert (
        await teaching_worker.execute_run(shadow_settings, shadow_gateway, str(second.id))
        == "SUCCEEDED"
    )
    shadow_input = shadow_gateway.requests[-1]["student_input"]

    on_settings = teaching_settings(test_settings, context_builder_mode="on")
    on_gateway = CaptureGateway()
    third = await _turn(content_session, user, session, "第三轮追问", "ctx-mode-3")
    assert await teaching_worker.execute_run(on_settings, on_gateway, str(third.id)) == "SUCCEEDED"
    on_input = on_gateway.requests[-1]["student_input"]

    assert shadow_input.endswith("第二轮追问")
    assert on_input.endswith("第三轮追问")
    # Both carry continuity, but the legacy window keeps more of the long turn
    # (1200 characters per message) than the new caps (600/400, 2400 total).
    assert "先前对话记录" in shadow_input and "先前对话记录" in on_input
    assert len(shadow_input) > len(on_input)
    # The legacy layout places the marker between history and the current turn,
    # exactly like the pre-V4 assembly.
    assert "当前学生消息：" in shadow_input
    assert "当前学生消息：" in on_input
    assert len(on_input) <= 8000 and len(shadow_input) <= 8000

    rows = list(
        await content_session.scalars(
            select(ContextTrace).where(ContextTrace.run_id.in_([second.id, third.id]))
        )
    )
    modes = {str(row.run_id): row.builder_mode for row in rows}
    assert modes[str(second.id)] == "shadow"
    assert modes[str(third.id)] == "on"


@pytest.mark.asyncio
async def test_worker_maintenance_sweeps_abandoned_and_prunes_expired(
    content_session, test_settings
) -> None:
    from sqlalchemy import text

    from app.jobs.worker import maintain_context_traces

    settings = teaching_settings(test_settings)
    user, session = await _free_session(settings, content_session, "ctx.trace.maint")
    abandoned = await _turn(content_session, user, session, "中断的一轮", "ctx-maint-1")
    expired = await _turn(content_session, user, session, "过期的一轮", "ctx-maint-2")
    package = build_context_package(ContextInputs(raw_input="维护"))
    for run in (abandoned, expired):
        await save_built(
            content_session,
            run_id=run.id,
            session_id=session.id,
            owner_user_id=user.id,
            operation="TEACH_TURN",
            conversation_type="FREE",
            package=package,
            mode="shadow",
            duration_ms=1,
        )
    old = datetime.now(UTC) - timedelta(days=40)
    recent = datetime.now(UTC) - timedelta(minutes=60)
    await content_session.execute(
        text(
            "UPDATE context_request_traces SET created_at = :old, updated_at = :old "
            "WHERE run_id = :run"
        ),
        {"old": old, "run": expired.id},
    )
    await content_session.execute(
        text("UPDATE context_request_traces SET updated_at = :recent WHERE run_id = :run"),
        {"recent": recent, "run": abandoned.id},
    )
    run_row = await content_session.scalar(select(AgentRun).where(AgentRun.id == abandoned.id))
    run_row.status = RunStatus.SUCCEEDED.value
    await content_session.commit()

    outcome = await maintain_context_traces(settings)
    assert outcome["swept"] >= 1
    assert outcome["pruned"] >= 1
    remaining = {
        str(row.run_id): row.status
        for row in await content_session.scalars(
            select(ContextTrace).where(ContextTrace.run_id.in_([abandoned.id, expired.id]))
        )
    }
    assert remaining == {str(abandoned.id): "STALE"}
