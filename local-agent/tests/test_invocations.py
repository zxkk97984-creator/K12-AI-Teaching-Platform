from __future__ import annotations

import asyncio
import json
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

from app.launcher import WorkerOutcome
from tests.conftest import (
    EXAMPLES,
    auth_headers,
    code_feedback_payload,
    code_feedback_response,
    final_turn,
    invoke_body,
    load_payload,
    memory_extract_payload,
    memory_extract_response,
    quiz_draft_payload,
    quiz_draft_response,
    run_log,
)


def test_success_and_get(client, monkeypatch, tmp_runs):
    payload = load_payload()
    turn = final_turn(payload)
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(turn))

    response = client.post("/v1/invocations", json=invoke_body(payload), headers=auth_headers())
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["schema_version"] == "k12.agent.result.v1"
    assert body["status"] == "SUCCEEDED"
    assert body["data"] == turn
    assert body["meta"]["agent_key"] == "tutor-primary"
    assert body["meta"]["model"] == "deepseek-v4.1-flash"
    assert body["meta"]["finish_reason"] == "completed"

    fetched = client.get("/v1/invocations/inv-0001", headers=auth_headers())
    assert fetched.status_code == 200
    assert fetched.json() == body
    assert run_log(tmp_runs) == ["inv-0001"]


def test_skill_is_requested_in_plan_and_applied_in_final(client, monkeypatch, tmp_runs):
    payload = load_payload()
    payload["lookup_context"] = {"phase": "PLAN"}
    choice = {
        "schema_version": "k12.teaching.turn.v1",
        "kind": "skill_request",
        "skill_id": "k12-teaching-core",
        **{key: payload[key] for key in ("request_id", "lesson_session_id", "base_revision")},
    }
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(choice))
    headers = auth_headers()
    url = "/v1/invocations"
    assert client.post(url, json=invoke_body(payload), headers=headers).json()["data"] == choice
    premature = client.post(
        url,
        json=invoke_body(payload, invocation_id="inv-skill-premature", skill_id=choice["skill_id"]),
        headers=headers,
    )
    assert premature.json()["error"]["code"] == "ROLE_MISMATCH"

    payload["lookup_context"] = {"phase": "FINAL"}
    selected = invoke_body(payload, invocation_id="inv-skill-final", skill_id=choice["skill_id"])
    repeated = client.post(url, json=selected, headers=headers).json()
    assert repeated["error"]["code"] == "INVALID_OUTPUT"

    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(final_turn(payload)))
    selected["invocation_id"] = "inv-skill-response"
    assert client.post(url, json=selected, headers=headers).json()["status"] == "SUCCEEDED"
    selected.pop("skill_id")
    assert client.post(url, json=selected, headers=headers).status_code == 409
    assert run_log(tmp_runs) == ["inv-0001", "inv-skill-final", "inv-skill-response"]


def test_progress_is_opt_in_and_available_only_while_the_invocation_runs(client, monkeypatch):
    payload = load_payload()
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(final_turn(payload)))
    monkeypatch.setenv("K12_FAKE_DELAY_MS", "1500")
    launcher = client.app.state.service.launcher
    run = launcher.run

    async def publish_snapshot(plan):
        assert plan.progress_path is not None
        plan.progress_path.write_text(
            json.dumps({"revision": 3, "attempt_id": "test", "text": "进行中的正文"}),
            encoding="utf-8",
        )
        return await run(plan)

    monkeypatch.setattr(launcher, "run", publish_snapshot)
    url = "/v1/invocations/inv-0001"
    headers = {**auth_headers(), "X-K12-Reply-Progress": "1"}
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(
            client.post, "/v1/invocations", json=invoke_body(payload), headers=headers
        )
        deadline = time.monotonic() + 2
        progress = None
        while not pending.done() and time.monotonic() < deadline:
            status = client.get(url, headers=headers)
            if progress := status.json().get("progress"):
                break
            time.sleep(0.025)
        assert progress == {"revision": 3, "attempt_id": "test", "text": "进行中的正文"}
        assert "progress" not in client.get(url, headers=auth_headers()).json()
        assert client.get(url, headers={"X-K12-Reply-Progress": "1"}).status_code == 401
        assert pending.result(timeout=5).json()["status"] == "SUCCEEDED"
    assert "progress" not in client.get(url, headers=headers).json()
    assert not launcher.plans


def test_idempotent_replay_does_not_call_model_again(client, monkeypatch, tmp_runs):
    payload = load_payload()
    first = final_turn(payload)
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(first))
    body = invoke_body(payload)
    first_response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert first_response.status_code == 200

    monkeypatch.setenv(
        "K12_FAKE_RESPONSE", json.dumps(final_turn(payload, message_markdown="第二个回答"))
    )
    replay = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert replay.status_code == 200
    assert replay.json()["data"] == first
    assert run_log(tmp_runs) == ["inv-0001"]


def test_invocation_conflict_for_different_payload(client, monkeypatch):
    payload = load_payload()
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(final_turn(payload)))
    body = invoke_body(payload)
    assert client.post("/v1/invocations", json=body, headers=auth_headers()).status_code == 200

    changed = json.loads(json.dumps(payload))
    changed["student_input"] = "另一个问题"
    conflict = client.post("/v1/invocations", json=invoke_body(changed), headers=auth_headers())
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "INVOCATION_CONFLICT"


def test_invalid_model_json_is_rejected(client, monkeypatch):
    monkeypatch.setenv("K12_FAKE_RESPONSE", "{not-json")
    response = client.post("/v1/invocations", json=invoke_body(), headers=auth_headers())
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "FAILED"
    assert body["error"]["code"] == "INVALID_OUTPUT"
    assert body["data"] is None


def test_wrong_schema_is_rejected(client, monkeypatch):
    payload = load_payload()
    turn = final_turn(payload)
    del turn["response"]["message_markdown"]
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(turn))
    response = client.post("/v1/invocations", json=invoke_body(payload), headers=auth_headers())
    assert response.json()["status"] == "FAILED"
    assert response.json()["error"]["code"] == "INVALID_OUTPUT"


def test_source_overreach_is_rejected(client, monkeypatch):
    payload = load_payload()
    turn = final_turn(
        payload,
        source_refs=[{"source_id": "source-not-provided", "revision": "x", "locator": "y"}],
    )
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(turn))
    response = client.post("/v1/invocations", json=invoke_body(payload), headers=auth_headers())
    assert response.json()["status"] == "FAILED"
    assert response.json()["error"]["code"] == "INVALID_OUTPUT"


def test_disallowed_action_is_rejected(client, monkeypatch):
    payload = load_payload()
    payload["allowed_actions"] = []
    turn = final_turn(
        payload,
        action={"type": "OPEN_ANIMATION", "resource_id": "synthetic-animation-001"},
    )
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(turn))
    response = client.post("/v1/invocations", json=invoke_body(payload), headers=auth_headers())
    assert response.json()["status"] == "FAILED"
    assert response.json()["error"]["code"] == "INVALID_OUTPUT"


def test_role_mismatch_is_rejected(client):
    response = client.post(
        "/v1/invocations",
        json=invoke_body(agent_key="tutor-junior"),
        headers=auth_headers(),
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "ROLE_MISMATCH"


def test_stage_mismatch_is_rejected(client):
    payload = load_payload(stage="JUNIOR")
    response = client.post("/v1/invocations", json=invoke_body(payload), headers=auth_headers())
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "ROLE_MISMATCH"


def test_asset_revision_mismatch_is_rejected(client):
    response = client.post(
        "/v1/invocations",
        json=invoke_body(asset_revision="older-revision"),
        headers=auth_headers(),
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "ROLE_MISMATCH"


def test_unsupported_operation_is_rejected(client):
    response = client.post(
        "/v1/invocations",
        json=invoke_body(operation="UNKNOWN"),
        headers=auth_headers(),
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "UNSUPPORTED_OPERATION"


def test_auth_is_required(client):
    body = invoke_body()
    assert client.post("/v1/invocations", json=body).status_code == 401
    assert (
        client.post("/v1/invocations", json=body, headers=auth_headers("wrong-token")).status_code
        == 401
    )
    assert client.get("/v1/invocations/inv-0001").status_code == 401


def test_invalid_envelope_json_is_rejected(client):
    response = client.post(
        "/v1/invocations",
        content=b"{not json",
        headers={**auth_headers(), "Content-Type": "application/json"},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_JSON"


def test_missing_envelope_field_is_rejected(client):
    body = invoke_body()
    del body["agent_key"]
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_REQUEST"


def test_health_ready(client):
    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["status"] == "ready"
    assert ready.json()["profile_present"] is True
    assert ready.json()["token_configured"] is True


@pytest.mark.parametrize(
    "case", ["valid", "resource_not_allowed", "template_not_allowed", "animation_source_changed"]
)
def test_lesson_package_scope_matches_request(client, monkeypatch, case):
    payload = json.loads((EXAMPLES / "designer-package-request.json").read_text(encoding="utf-8"))
    draft = json.loads((EXAMPLES / "lesson-package-draft.json").read_text(encoding="utf-8"))
    if case == "resource_not_allowed":
        payload["allowed_resource_ids"] = []
    elif case == "template_not_allowed":
        payload["lesson_spec"]["allowed_animation_templates"] = []
    elif case == "animation_source_changed":
        draft["animation_specs"][0]["source_refs"][0]["locator"] = "other-block"
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(draft))

    result = client.post(
        "/v1/invocations",
        json=invoke_body(payload, operation="LESSON_PACKAGE_DRAFT", agent_key="tutor-designer"),
        headers=auth_headers(),
    ).json()
    if case == "valid":
        assert result["status"] == "SUCCEEDED"
        assert result["data"] == draft
    else:
        assert result["status"] == "FAILED"
        assert result["error"]["code"] == "INVALID_OUTPUT"


def test_code_feedback_returns_flat_response(client, monkeypatch):
    payload = code_feedback_payload()
    feedback = code_feedback_response(payload)
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(feedback))
    body = invoke_body(payload, operation="CODE_FEEDBACK", agent_key="tutor-junior")
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["status"] == "SUCCEEDED"
    assert result["data"] == feedback
    assert result["meta"]["agent_key"] == "tutor-junior"


def test_code_feedback_requires_echo_fields(client, monkeypatch):
    payload = code_feedback_payload()
    feedback = code_feedback_response(payload, request_id="not-the-request")
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(feedback))
    body = invoke_body(payload, operation="CODE_FEEDBACK", agent_key="tutor-junior")
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "FAILED"
    assert result["error"]["code"] == "INVALID_OUTPUT"


def test_code_feedback_rejects_turn_envelope(client, monkeypatch):
    payload = code_feedback_payload()
    turn = final_turn(payload)
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(turn))
    body = invoke_body(payload, operation="CODE_FEEDBACK", agent_key="tutor-junior")
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "FAILED"
    assert result["error"]["code"] == "INVALID_OUTPUT"


def test_quiz_draft_returns_valid_draft(client, monkeypatch):
    payload = quiz_draft_payload()
    draft = quiz_draft_response(payload)
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(draft))
    body = invoke_body(payload, operation="QUIZ_DRAFT", agent_key="tutor-designer")
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["status"] == "SUCCEEDED"
    assert result["data"] == draft
    assert result["meta"]["agent_key"] == "tutor-designer"


def test_quiz_draft_count_mismatch_is_rejected(client, monkeypatch):
    payload = quiz_draft_payload()
    draft = quiz_draft_response(payload)
    draft["difficulty"] = "HARD" if draft["difficulty"] != "HARD" else "EASY"
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(draft))
    body = invoke_body(payload, operation="QUIZ_DRAFT", agent_key="tutor-designer")
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "FAILED"
    assert result["error"]["code"] == "INVALID_OUTPUT"


def test_quiz_draft_rejects_foreign_objective(client, monkeypatch):
    payload = quiz_draft_payload()
    draft = quiz_draft_response(payload)
    draft["questions"][0]["objective_id"] = "objective-not-provided"
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(draft))
    body = invoke_body(payload, operation="QUIZ_DRAFT", agent_key="tutor-designer")
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "FAILED"
    assert result["error"]["code"] == "INVALID_OUTPUT"


def test_memory_extract_returns_valid_curation(client, monkeypatch):
    payload = memory_extract_payload()
    extracted = memory_extract_response(payload)
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(extracted))
    body = invoke_body(payload, operation="MEMORY_EXTRACT", agent_key="memory-curator")
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["status"] == "SUCCEEDED"
    assert result["data"] == extracted
    assert result["meta"]["agent_key"] == "memory-curator"


def test_memory_extract_rejects_forged_quote(client, monkeypatch):
    payload = memory_extract_payload()
    extracted = memory_extract_response(payload)
    extracted["facts"][0]["quote"] = "我每天六点起床"
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(extracted))
    body = invoke_body(payload, operation="MEMORY_EXTRACT", agent_key="memory-curator")
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "FAILED"
    assert result["error"]["code"] == "INVALID_OUTPUT"


def test_memory_extract_rejects_removed_topic(client, monkeypatch):
    payload = memory_extract_payload()
    payload["existing"] = [
        {"key": "interest:robotics", "statement": "旧", "status": "REMOVED", "manual": "false"}
    ]
    extracted = memory_extract_response(payload)
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(extracted))
    body = invoke_body(payload, operation="MEMORY_EXTRACT", agent_key="memory-curator")
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "FAILED"
    assert result["error"]["code"] == "INVALID_OUTPUT"

@pytest.mark.parametrize("behavior", ["recover", "fail", "cancel", "no-time"])
def test_teaching_echo_recovery_is_bounded_and_replayed(client, monkeypatch, behavior):
    payload = load_payload()
    invalid = final_turn(payload)
    invalid["response"]["request_id"] = "request-from-another-turn"
    valid = final_turn(payload)
    service = client.app.state.service
    sessions = []

    async def run(plan):
        sessions.append(plan.session_id)
        assert plan.invocation_id == "inv-0001"
        if len(sessions) == 2 and behavior == "cancel":
            service.cancel(plan.invocation_id)
            await asyncio.sleep(0)
        result = valid if len(sessions) == 2 and behavior == "recover" else invalid
        service.launcher.cleanup(plan)
        return WorkerOutcome(
            kind="completed",
            phase="running",
            result={"finish_reason": "completed", "response": json.dumps(result)},
        )

    monkeypatch.setattr(service.launcher, "run", run)
    request = invoke_body(payload)
    request["timeout_ms"] = 19000 if behavior == "no-time" else 45000
    url = "/v1/invocations"
    result = client.post(url, json=request, headers=auth_headers()).json()
    expected = {"recover": "SUCCEEDED", "fail": "FAILED", "cancel": "CANCELLED", "no-time": "FAILED"}
    assert result["status"] == expected[behavior]
    assert result["data"] == (valid if behavior == "recover" else None)
    calls = 1 if behavior == "no-time" else 2
    assert len(sessions) == len(set(sessions)) == calls
    assert client.post(url, json=request, headers=auth_headers()).json() == result
    assert len(sessions) == calls
