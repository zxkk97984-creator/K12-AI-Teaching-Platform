"""Gateway capability routing, schema enforcement and honest fixture modes."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from unittest.mock import AsyncMock

import httpx
import pytest

from app.config import Settings
from app.integrations.knodo import (
    DESIGNER_OPERATIONS,
    OPERATION_SPECS,
    TUTOR_OPERATIONS,
    GatewayStatus,
    Operation,
    build_gateway,
)
from app.integrations.knodo.fixture import FixtureScenario
from app.integrations.knodo.gateway import AgentGateway
from app.integrations.knodo.schema_models import default_registry
from app.integrations.knodo.types import TargetSpec
from app.integrations.local_agent.client import LocalAgentClient
from app.modules.lookup import rounds

EXAMPLES = Path(__file__).resolve().parents[2] / "contracts" / "examples"


def load_example(name: str) -> dict:
    return json.loads((EXAMPLES / f"{name}.json").read_text(encoding="utf-8"))


REQUEST_EXAMPLES = {
    Operation.TEACH_TURN: "teaching-request",
    Operation.CODE_FEEDBACK: "teaching-request",
    Operation.QUIZ_DRAFT: "designer-request",
    Operation.LESSON_PACKAGE_DRAFT: "designer-package-request",
}


def make_settings(**overrides) -> Settings:
    base = {
        "app_env": "test",
        "app_session_secret": "t" * 40,
        "test_database_url": "postgresql+asyncpg://u:p@127.0.0.1:55434/k12r1_test",
        "database_url": "postgresql+asyncpg://u:p@127.0.0.1:55433/k12r1_dev",
        "allowed_origins": "http://127.0.0.1:15173",
        "gateway_mode": "fixture",
        "gateway_timeout_seconds": 2,
    }
    base.update(overrides)
    return Settings(**base)


def request_for(operation: Operation) -> dict:
    payload = load_example(REQUEST_EXAMPLES[operation])
    if operation is Operation.CODE_FEEDBACK:
        payload["operation"] = "CODE_FEEDBACK"
        payload["event"] = "CODE_RUN_COMPLETED"
        payload["current_phase"] = "PRACTICE"
        payload["code_feedback_facts"] = {
            "run_id": "synthetic-run-1",
            "task_id": "synthetic-task-1",
            "code_hash": "sha256:synthetic",
            "code_excerpt": "print(1)",
            "execution_status": "SUCCEEDED",
            "correctness_status": "PASSED",
            "stdout_excerpt": "1",
            "error_excerpt": "",
            "passed_cases": 2,
            "total_cases": 2,
        }
    return payload


def test_operation_roles_are_fixed() -> None:
    assert set(OPERATION_SPECS) == {
        Operation.TEACH_TURN,
        Operation.CODE_FEEDBACK,
        Operation.QUIZ_DRAFT,
        Operation.LESSON_PACKAGE_DRAFT,
        Operation.MEMORY_EXTRACT,
    }
    assert TUTOR_OPERATIONS == {Operation.TEACH_TURN, Operation.CODE_FEEDBACK}
    assert DESIGNER_OPERATIONS == {Operation.QUIZ_DRAFT, Operation.LESSON_PACKAGE_DRAFT}
    assert OPERATION_SPECS[Operation.MEMORY_EXTRACT].role == "memory"


@pytest.mark.asyncio
@pytest.mark.parametrize("operation", REQUEST_EXAMPLES)
async def test_each_operation_has_a_positive_fixture_case(operation: Operation) -> None:
    gateway = build_gateway(make_settings())
    result = await gateway.invoke(operation.value, request_for(operation))
    assert result.status is GatewayStatus.OK, result.error
    assert result.operation is operation
    assert result.fixture is True
    assert result.fixture_notice == "SYNTHETIC_FIXTURE_FOR_DEV_TEST_ONLY_NOT_A_REAL_SAMPLE"
    assert gateway.registry.validate_response(operation, result.output) == []
    assert result.usage.output_bytes == len(
        json.dumps(result.output, ensure_ascii=False).encode("utf-8")
    )


@pytest.mark.asyncio
async def test_unknown_operation_fails_closed_without_calling_backend() -> None:
    gateway = build_gateway(make_settings())
    result = await gateway.invoke("DELETE_EVERYTHING", request_for(Operation.TEACH_TURN))
    assert result.status is GatewayStatus.FAILED
    assert result.error is not None
    assert result.error.category.value == "UNSUPPORTED_OPERATION"
    assert result.error.reason_code == "UNKNOWN_OPERATION"
    assert result.output is None
    assert result.usage.upstream_calls == 0


@pytest.mark.asyncio
async def test_unknown_operation_is_not_echoed_in_public_error() -> None:
    gateway = build_gateway(make_settings())
    marker = "AKIAABCDEFGHIJKLMNOP"
    result = await gateway.invoke(marker, request_for(Operation.TEACH_TURN))
    assert result.error is not None
    assert marker not in result.model_dump_json()


@pytest.mark.asyncio
async def test_request_schema_mismatch_is_rejected_without_echoing_input() -> None:
    gateway = build_gateway(make_settings())
    base = request_for(Operation.TEACH_TURN)
    mutations = {
        "extra_property": {**base, "totally_unknown": "sentinel-value-1234"},
        "wrong_type": {**base, "base_revision": "1"},
        "unknown_enum": {**base, "event": "TELEPORT"},
        "missing_required": {key: value for key, value in base.items() if key != "learner"},
        "bad_grade": {**base, "learner": {**base["learner"], "grade": 13}},
        "bool_grade": {**base, "learner": {**base["learner"], "grade": True}},
    }
    for label, payload in mutations.items():
        result = await gateway.invoke(Operation.TEACH_TURN.value, payload)
        assert result.status is GatewayStatus.FAILED, label
        assert result.error is not None and result.error.category.value == "VALIDATION", label
        assert result.output is None, label
        if label == "extra_property":
            assert "sentinel-value-1234" not in result.model_dump_json()


@pytest.mark.asyncio
async def test_nullable_grade_still_allowed() -> None:
    gateway = build_gateway(make_settings())
    payload = request_for(Operation.TEACH_TURN)
    payload["learner"] = {**payload["learner"], "grade": None}
    result = await gateway.invoke(Operation.TEACH_TURN.value, payload)
    assert result.status is GatewayStatus.OK


@pytest.mark.asyncio
async def test_designer_operation_branch_is_enforced() -> None:
    gateway = build_gateway(make_settings())
    quiz = request_for(Operation.QUIZ_DRAFT)
    # A *valid* lesson_spec on a QUIZ_DRAFT request: only the operation branch rejects it.
    valid_lesson_spec = load_example("designer-package-request")["lesson_spec"]
    swapped = {**quiz, "operation": "QUIZ_DRAFT", "lesson_spec": valid_lesson_spec}
    result = await gateway.invoke(Operation.QUIZ_DRAFT.value, swapped)
    assert result.status is GatewayStatus.FAILED
    assert result.error is not None and result.error.category.value == "VALIDATION"

    lesson = request_for(Operation.LESSON_PACKAGE_DRAFT)
    wrong_branch = {
        **lesson,
        "quiz_spec": {
            "count": 1,
            "difficulty": "EASY",
            "question_types": ["SINGLE_CHOICE"],
            "misconception_summary": "",
        },
    }
    result = await gateway.invoke(Operation.LESSON_PACKAGE_DRAFT.value, wrong_branch)
    assert result.status is GatewayStatus.FAILED


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("scenario", "category"),
    [
        (FixtureScenario.AUTH_401, "AUTH"),
        (FixtureScenario.AUTH_403, "AUTH"),
        (FixtureScenario.RATE_429, "RATE"),
        (FixtureScenario.SERVER_500, "SERVER"),
        (FixtureScenario.MALFORMED_JSON, "VALIDATION"),
        (FixtureScenario.OUTPUT_OVER_LIMIT, "OUTPUT_LIMIT"),
    ],
)
async def test_failure_scenarios_map_to_the_taxonomy(
    scenario: FixtureScenario, category: str
) -> None:
    gateway = build_gateway(make_settings())
    result = await gateway.invoke(
        Operation.TEACH_TURN.value, request_for(Operation.TEACH_TURN), scenario=scenario
    )
    assert result.status is GatewayStatus.FAILED
    assert result.error is not None and result.error.category.value == category
    assert result.output is None


@pytest.mark.asyncio
async def test_insufficient_evidence_is_a_first_class_status() -> None:
    gateway = build_gateway(make_settings())
    result = await gateway.invoke(
        Operation.TEACH_TURN.value,
        request_for(Operation.TEACH_TURN),
        scenario=FixtureScenario.INSUFFICIENT_EVIDENCE,
    )
    assert result.status is GatewayStatus.INSUFFICIENT_EVIDENCE
    assert result.output is not None
    assert "INSUFFICIENT_SOURCE" in result.output["warnings"]


@pytest.mark.asyncio
async def test_delay_timeout_and_cancel_are_predictable() -> None:
    gateway = build_gateway(make_settings())
    request = request_for(Operation.TEACH_TURN)

    slow = await gateway.invoke(
        Operation.TEACH_TURN.value, request, scenario=FixtureScenario.DELAY, delay_seconds=0.2
    )
    assert slow.status is GatewayStatus.OK
    assert slow.usage.duration_ms >= 150

    timed_out = await gateway.invoke(
        Operation.TEACH_TURN.value,
        request,
        scenario=FixtureScenario.DELAY,
        delay_seconds=1.0,
        timeout_seconds=0.1,
    )
    assert timed_out.status is GatewayStatus.FAILED
    assert timed_out.error is not None and timed_out.error.category.value == "TIMEOUT"

    cancel = asyncio.Event()

    async def signal_cancel() -> None:
        await asyncio.sleep(0.05)
        cancel.set()

    canceller = asyncio.create_task(signal_cancel())
    cancelled = await gateway.invoke(
        Operation.TEACH_TURN.value,
        request,
        scenario=FixtureScenario.CANCEL,
        delay_seconds=2.0,
        cancel=cancel,
    )
    await canceller
    assert cancelled.status is GatewayStatus.CANCELLED
    assert cancelled.output is None
    assert cancelled.error is not None and cancelled.error.category.value == "CANCEL"


@pytest.mark.asyncio
@pytest.mark.parametrize("selection", ["direct", "skill", "unknown", "repeat"])
async def test_local_tutor_can_choose_one_skill_followup(monkeypatch, selection):
    payload = request_for(Operation.TEACH_TURN)
    payload["lookup_context"] = rounds.planning_context()
    binding = {key: payload[key] for key in ("request_id", "lesson_session_id", "base_revision")}
    final = {
        **load_example("teaching-response"),
        **binding,
        "curriculum_revision": payload["curriculum_revision"],
    }
    calls = []

    def transport(request):
        sent = json.loads(request.content)
        calls.append(sent)
        if selection in ("skill", "unknown", "repeat") and (
            len(calls) == 1 or selection == "repeat"
        ):
            output = {
                "schema_version": "k12.teaching.turn.v1",
                "kind": "skill_request",
                "skill_id": (
                    "unlisted-skill" if selection == "unknown" else rounds.TEACHING_SKILL_ID
                ),
                **binding,
            }
        else:
            output = {"schema_version": "k12.teaching.turn.v1", "kind": "final", "response": final}
        return httpx.Response(
            200,
            json={
                "schema_version": "k12.agent.result.v1",
                "invocation_id": sent["invocation_id"],
                "operation": sent["operation"],
                "status": "SUCCEEDED",
                "meta": {"agent_key": sent["agent_key"], "asset_revision": sent["asset_revision"]},
                "data": output,
            },
        )

    client = LocalAgentClient(
        base_url="http://127.0.0.1:18082",
        token="synthetic",
        timeout_seconds=2,
        max_output_bytes=65536,
        transport=httpx.MockTransport(transport),
    )
    gateway = AgentGateway(
        mode="local",
        registry=default_registry(),
        timeout_seconds=2,
        max_output_bytes=65536,
        unavailable_reason="GATEWAY_DISABLED",
        local_backend=client,
    )
    target = TargetSpec(provider="LOCAL", agent_key="tutor-primary", asset_revision="synthetic")
    monkeypatch.setattr(rounds, "_active", AsyncMock(return_value=True))
    try:
        first = await gateway.invoke(Operation.TEACH_TURN, payload, target=target)
        result, cards = await rounds.complete_lookup_round(
            first,
            request=payload,
            gateway=gateway,
            factory=None,
            settings=make_settings(),
            run_id="test-run",
            lease_token=None,
            owner_user_id=None,
            expected_stage="PRIMARY_UPPER",
            signal=None,
            target=target,
            context={},
            allowance=None,
            invoke_args={},
        )
    finally:
        await client.aclose()
    assert calls[0]["payload"]["lookup_context"]["phase"] == "PLAN"
    assert "skill_id" not in calls[0]
    assert cards == []
    if selection in ("skill", "repeat"):
        assert len(calls) == 2
        assert calls[1]["skill_id"] == rounds.TEACHING_SKILL_ID
        assert calls[1]["payload"]["lookup_context"]["phase"] == "FINAL"
        assert result.remote_metadata["lookup_round"]["skill_id"] == rounds.TEACHING_SKILL_ID
        assert result.usage.upstream_calls == 2
    else:
        assert len(calls) == 1
    if selection in ("unknown", "repeat"):
        assert result.status is GatewayStatus.FAILED
    else:
        assert result.status is GatewayStatus.OK and result.output == final


@pytest.mark.asyncio
async def test_local_memory_checks_the_original_invocation_after_timeout():
    invocation_id = "memory-run-1"
    operation = Operation.MEMORY_EXTRACT
    request_payload = {
        "schema_version": "k12.memory.extract.request.v1",
        "request_id": "memory-request-1",
        "sources": [],
        "existing": [],
    }
    result = {
        "schema_version": "k12.memory.extract.response.v1",
        "request_id": request_payload["request_id"],
        "facts": [],
        "summaries": [],
    }
    target = TargetSpec(provider="LOCAL", agent_key="memory-curator", asset_revision="synthetic")
    methods = []

    def transport(request):
        methods.append(request.method)
        if request.method == "POST":
            sent = json.loads(request.content)
            assert sent["operation"] == operation
            assert sent["payload"] == request_payload
            raise httpx.ReadTimeout("response timed out", request=request)
        assert request.url.path == f"/v1/invocations/{invocation_id}"
        return httpx.Response(
            200,
            json={
                "schema_version": "k12.agent.result.v1",
                "invocation_id": invocation_id,
                "operation": operation,
                "status": "SUCCEEDED",
                "meta": {"agent_key": target.agent_key, "asset_revision": target.asset_revision},
                "data": result,
            },
        )

    client = LocalAgentClient(
        base_url="http://127.0.0.1:18082",
        token="synthetic",
        timeout_seconds=2,
        max_output_bytes=65536,
        transport=httpx.MockTransport(transport),
    )
    gateway = AgentGateway(
        mode="local",
        registry=default_registry(),
        timeout_seconds=2,
        max_output_bytes=65536,
        local_backend=client,
    )
    try:
        assert gateway.status.available
        assert {"id": operation.value, "role": "memory"} in gateway.status.to_public()["operations"]
        outcome = await gateway.invoke(
            operation,
            request_payload,
            target=target,
            timeout_seconds=2,
            invocation_id=invocation_id,
        )
    finally:
        await gateway.aclose()
    assert methods == ["POST", "GET"]
    assert outcome.status is GatewayStatus.OK and outcome.output == result
    assert outcome.usage.upstream_calls == 1
    fixture = build_gateway(make_settings())
    rejected = await fixture.invoke(operation, request_payload)
    assert rejected.error.reason_code == "OPERATION_REQUIRES_LOCAL"
    assert rejected.usage.upstream_calls == 0


@pytest.mark.asyncio
async def test_status_endpoint_reports_the_mode_honestly(client, app) -> None:
    gateway = build_gateway(make_settings(gateway_mode="disabled"))
    app.state.gateway = gateway
    response = await client.get("/api/v1/ai/gateway/status")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mode"] == "disabled"
    assert body["available"] is False
    assert body["reason_code"] == "GATEWAY_DISABLED"
    assert body["fixture"] is False
    assert [item["id"] for item in body["operations"]] == [op.value for op in REQUEST_EXAMPLES]
    assert "http" not in response.text
    assert "token" not in response.text.lower()


@pytest.mark.asyncio
async def test_local_quiz_draft_uses_per_request_timeout_and_streams_progress(monkeypatch):
    from app.integrations.local_agent import client as local_client_module

    monkeypatch.setattr(local_client_module, "_QUIZ_PROGRESS_INTERVAL", 0.02)
    invocation_id = "quiz-progress-inv-1"
    payload = request_for(Operation.QUIZ_DRAFT)
    draft = load_example("quiz-draft")
    target = TargetSpec(provider="LOCAL", agent_key="tutor-designer", asset_revision="synthetic")
    observed_timeouts: list[float | None] = []
    observed_headers: list[str | None] = []
    progress_events: list[dict] = []
    poll_step = 0
    post_gate = asyncio.Event()

    async def transport(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            observed_headers.append(request.headers.get("X-K12-Reply-Progress"))
            timeout_ext = request.extensions.get("timeout") or {}
            observed_timeouts.append(timeout_ext.get("read"))
            await asyncio.wait_for(post_gate.wait(), timeout=3.0)
            return httpx.Response(
                200,
                json={
                    "schema_version": "k12.agent.result.v1",
                    "invocation_id": invocation_id,
                    "operation": Operation.QUIZ_DRAFT.value,
                    "status": "SUCCEEDED",
                    "meta": {
                        "agent_key": target.agent_key,
                        "asset_revision": target.asset_revision,
                    },
                    "data": draft,
                },
            )
        nonlocal poll_step
        poll_step += 1
        if poll_step == 1:
            return httpx.Response(
                202,
                json={
                    "invocation_id": invocation_id,
                    "operation": Operation.QUIZ_DRAFT.value,
                    "status": "RUNNING",
                    "progress": {
                        "attempt_id": "a1",
                        "revision": 1,
                        "phase": "thinking",
                        "completed_questions": 0,
                    },
                },
            )
        post_gate.set()
        return httpx.Response(
            202,
            json={
                "invocation_id": invocation_id,
                "operation": Operation.QUIZ_DRAFT.value,
                "status": "RUNNING",
                "progress": {
                    "attempt_id": "a1",
                    "revision": 2,
                    "phase": "writing",
                    "completed_questions": 2,
                },
            },
        )

    client = LocalAgentClient(
        base_url="http://127.0.0.1:18082",
        token="synthetic",
        timeout_seconds=2,
        max_output_bytes=65536,
        transport=httpx.MockTransport(transport),
    )
    gateway = AgentGateway(
        mode="local",
        registry=default_registry(),
        timeout_seconds=2,
        max_output_bytes=65536,
        local_backend=client,
    )

    async def on_progress(event: dict) -> None:
        progress_events.append(event)

    try:
        outcome = await gateway.invoke(
            Operation.QUIZ_DRAFT,
            payload,
            target=target,
            timeout_seconds=180.0,
            invocation_id=invocation_id,
            on_progress=on_progress,
        )
    finally:
        await gateway.aclose()

    assert outcome.status is GatewayStatus.OK
    assert observed_headers == ["1"]
    assert observed_timeouts == [190.0]
    assert progress_events == [
        {"phase": "thinking", "completed_questions": 0},
        {"phase": "writing", "completed_questions": 2},
    ]


@pytest.mark.asyncio
async def test_local_teach_turn_consumes_sse_stream_for_wrapped_final_envelope():
    invocation_id = "teach-sse-inv-1"
    payload = request_for(Operation.TEACH_TURN)
    final_data = {
        "schema_version": "k12.teaching.turn.v1",
        "kind": "final",
        "response": {
            "schema_version": "k12.teaching.response.v1",
            "request_id": payload["request_id"],
            "lesson_session_id": payload["lesson_session_id"],
            "base_revision": payload["base_revision"],
            "curriculum_revision": payload["curriculum_revision"],
            "message_markdown": "人工智能就像一位会从例子里找规律的小帮手。",
            "source_refs": [],
            "evidence_refs": [],
            "followup_question": None,
            "action": None,
            "phase_suggestion": None,
            "warnings": [],
        },
    }
    target = TargetSpec(provider="LOCAL", agent_key="tutor-junior", asset_revision="synthetic")
    encoded = json.dumps(final_data, ensure_ascii=False)
    pieces = [encoded[idx : idx + 18] for idx in range(0, len(encoded), 18)]
    result_envelope = {
        "schema_version": "k12.agent.result.v1",
        "invocation_id": invocation_id,
        "operation": Operation.TEACH_TURN.value,
        "status": "SUCCEEDED",
        "meta": {"agent_key": target.agent_key, "asset_revision": target.asset_revision},
        "data": final_data,
    }
    delta_frames = [
        "event: progress\ndata: "
        + json.dumps({"t": "delta", "a": "a1", "r": i + 2, "d": piece}, ensure_ascii=False)
        + "\n\n"
        for i, piece in enumerate(pieces)
    ]
    end_payload = json.dumps({"t": "end", "a": "a1", "r": len(pieces) + 2, "c": True})
    sse_lines = [
        f"event: accepted\ndata: {json.dumps({'invocation_id': invocation_id})}\n\n",
        f"event: progress\ndata: {json.dumps({'t': 'start', 'a': 'a1', 'r': 1})}\n\n",
        *delta_frames,
        f"event: progress\ndata: {end_payload}\n\n",
        f"event: result\ndata: {json.dumps(result_envelope, ensure_ascii=False)}\n\n",
    ]
    observed_accept: list[str | None] = []

    def transport(request: httpx.Request) -> httpx.Response:
        observed_accept.append(request.headers.get("accept"))
        return httpx.Response(
            200,
            headers={"content-type": "text/event-stream"},
            text="".join(sse_lines),
        )

    client = LocalAgentClient(
        base_url="http://127.0.0.1:18082",
        token="synthetic",
        timeout_seconds=10,
        max_output_bytes=65536,
        transport=httpx.MockTransport(transport),
    )
    gateway = AgentGateway(
        mode="local",
        registry=default_registry(),
        timeout_seconds=10,
        max_output_bytes=65536,
        local_backend=client,
    )
    streamed: list[str | None] = []

    async def capture(text: str | None) -> None:
        streamed.append(text)

    try:
        outcome = await gateway.invoke(
            Operation.TEACH_TURN,
            payload,
            target=target,
            timeout_seconds=30.0,
            invocation_id=invocation_id,
            on_content=capture,
        )
    finally:
        await gateway.aclose()

    assert outcome.status is GatewayStatus.OK
    assert observed_accept == ["text/event-stream"]
    assert len(streamed) >= 2
    assert streamed[-1] == final_data["response"]["message_markdown"]
    assert all("schema_version" not in (item or "") for item in streamed)
