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
    expected = {
        "recover": "SUCCEEDED",
        "fail": "FAILED",
        "cancel": "CANCELLED",
        "no-time": "FAILED",
    }
    assert result["status"] == expected[behavior]
    assert result["data"] == (valid if behavior == "recover" else None)
    calls = 1 if behavior == "no-time" else 2
    assert len(sessions) == len(set(sessions)) == calls
    assert client.post(url, json=request, headers=auth_headers()).json() == result
    assert len(sessions) == calls


def test_quiz_draft_progress_reports_only_phase_and_count(client, monkeypatch):
    payload = quiz_draft_payload()
    draft = quiz_draft_response(payload)
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(draft))
    monkeypatch.setenv("K12_FAKE_DELAY_MS", "1200")
    launcher = client.app.state.service.launcher
    run = launcher.run
    seen_patch_config: dict = {}

    async def publish_quiz_snapshot(plan):
        assert plan.progress_path is not None
        patch_path = plan.scratch_dir / "reply-progress.patch.yml"
        patch_doc = json.loads(patch_path.read_text(encoding="utf-8"))
        seen_patch_config.update(patch_doc[0]["insert"][0]["config"])
        plan.progress_path.write_text(
            json.dumps(
                {
                    "attempt_id": "quiz-att-1",
                    "revision": 4,
                    "phase": "writing",
                    "completed_questions": 1,
                }
            ),
            encoding="utf-8",
        )
        return await run(plan)

    monkeypatch.setattr(launcher, "run", publish_quiz_snapshot)
    url = "/v1/invocations/inv-quiz-progress"
    headers = {**auth_headers(), "X-K12-Reply-Progress": "1"}
    body = invoke_body(
        payload,
        invocation_id="inv-quiz-progress",
        operation="QUIZ_DRAFT",
        agent_key="tutor-designer",
    )
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(client.post, "/v1/invocations", json=body, headers=headers)
        deadline = time.monotonic() + 3
        progress = None
        while not pending.done() and time.monotonic() < deadline:
            status = client.get(url, headers=headers)
            if progress := status.json().get("progress"):
                break
            time.sleep(0.025)
        assert progress == {
            "attempt_id": "quiz-att-1",
            "revision": 4,
            "phase": "writing",
            "completed_questions": 1,
        }
        assert "progress" not in client.get(url, headers=auth_headers()).json()
        assert pending.result(timeout=5).json()["status"] == "SUCCEEDED"
    assert seen_patch_config["mode"] == "quiz"
    assert seen_patch_config["maxQuestions"] == payload["quiz_spec"]["count"]
    assert "progress" not in client.get(url, headers=headers).json()


def test_reply_progress_quiz_mode_counts_questions_without_leaking_answers(tmp_path):
    import shutil
    import subprocess
    from pathlib import Path

    node = shutil.which("node")
    if not node:
        pytest.skip("node is not installed")
    observer = Path(__file__).resolve().parents[1] / "app" / "worker" / "reply_progress.mjs"
    progress_file = tmp_path / "quiz-progress.json"
    script = f"""
import assert from "node:assert/strict";
import {{ readFileSync }} from "node:fs";
import {{ pathToFileURL }} from "node:url";

const mod = await import({json.dumps(observer.as_uri())});
const tracker = mod.createQuizProgressTracker(3);
const sample = '```json\\n' + JSON.stringify({{
  schema_version: "k12.quiz.draft.v1",
  warnings: [],
  questions: [
    {{
      type: "SINGLE_CHOICE",
      stem: "判断 {{a}} 与 \\"}}escaped\\" 的结果",
      options: [{{ key: "A", text: "ok" }}, {{ key: "B", text: "no" }}],
      correct_answer: "SECRET_ANS_1",
      hints: ["h1", "h2", "h3"],
      source_refs: [{{ source_id: "s", revision: "1", locator: "b0" }}]
    }},
    {{
      type: "ORDERING",
      stem: "排序",
      items: [{{ key: "k1", text: "s1" }}, {{ key: "k2", text: "s2" }}],
      correct_order: ["k1", "k2"],
      hints: ["h1", "h2", "h3"],
      source_refs: [{{ source_id: "s", revision: "1", locator: "b1" }}]
    }},
    {{
      type: "TRUE_FALSE",
      stem: "判断",
      correct_answer: true,
      hints: ["h1", "h2", "h3"],
      source_refs: [{{ source_id: "s", revision: "1", locator: "b2" }}]
    }}
  ]
}}) + '\\n```';

let seen = [];
for (let i = 0; i < sample.length; i += 17) {{
  const c = tracker.feed(sample.slice(i, i + 17));
  if (seen[seen.length - 1] !== c) seen.push(c);
}}
assert.deepEqual(seen, [0, 1, 2, 3]);

let handler = null;
const ctx = {{ on: (ev, fn) => {{ if (ev === "agent/assistant-stream") handler = fn; }} }};
mod.apply(ctx, {{
  sessionId: "s-1",
  path: {json.dumps(str(progress_file))},
  mode: "quiz",
  maxQuestions: 3,
}});
const agent = {{ session: {{ id: "s-1" }} }};
handler({{ agent, frame: {{ type: "start", attemptId: "a1", revision: 1 }} }});
let snap = JSON.parse(readFileSync({json.dumps(str(progress_file))}, "utf8"));
assert.equal(snap.phase, "thinking");
assert.equal(snap.completed_questions, 0);

handler({{
  agent,
  frame: {{
    type: "chunk",
    attemptId: "a1",
    revision: 2,
    chunk: {{ type: "reasoning-delta", text: "secret thought" }},
  }},
}});
snap = JSON.parse(readFileSync({json.dumps(str(progress_file))}, "utf8"));
assert.equal(snap.phase, "thinking");

handler({{
  agent,
  frame: {{
    type: "chunk",
    attemptId: "a1",
    revision: 3,
    chunk: {{ type: "text-delta", text: sample }},
  }},
}});
const raw = readFileSync({json.dumps(str(progress_file))}, "utf8");
snap = JSON.parse(raw);
assert.equal(snap.phase, "writing");
assert.equal(snap.completed_questions, 3);
assert.ok(!raw.includes("SECRET_ANS_1"));
assert.ok(!raw.includes("secret thought"));

handler({{
  agent,
  frame: {{
    type: "end",
    attemptId: "a1",
    revision: 4,
    outcome: {{ kind: "committed", eventType: "assistant/message" }},
  }},
}});
snap = JSON.parse(readFileSync({json.dumps(str(progress_file))}, "utf8"));
assert.equal(snap.phase, "validating");
assert.equal(snap.completed_questions, 3);
"""
    completed = subprocess.run(
        [node, "--input-type=module", "-e", script], capture_output=True, text=True, check=False
    )
    assert completed.returncode == 0, completed.stderr or completed.stdout


@pytest.mark.parametrize("failure_kind", ["zero_token_upstream", "validation_slip"])
def test_quiz_draft_recovers_once_on_transient_or_validation_failure(
    client, monkeypatch, failure_kind
):
    payload = quiz_draft_payload()
    valid = quiz_draft_response(payload)
    invalid = quiz_draft_response(payload)
    invalid["difficulty"] = "HARD" if invalid["difficulty"] != "HARD" else "EASY"
    service = client.app.state.service
    attempts: list[dict] = []

    async def fake_run(plan):
        attempts.append(
            {
                "session_id": plan.session_id,
                "progress": plan.progress_path.read_text(encoding="utf-8")
                if plan.progress_path and plan.progress_path.is_file()
                else None,
            }
        )
        service.launcher.cleanup(plan)
        if len(attempts) == 1:
            if failure_kind == "zero_token_upstream":
                return WorkerOutcome(
                    kind="completed",
                    phase="running",
                    duration_ms=120,
                    result={
                        "finish_reason": "error",
                        "response": "",
                        "usage": {"inputTokens": 0, "outputTokens": 0, "totalTokens": 0},
                    },
                )
            return WorkerOutcome(
                kind="completed",
                phase="running",
                duration_ms=120,
                result={"finish_reason": "completed", "response": json.dumps(invalid)},
            )
        return WorkerOutcome(
            kind="completed",
            phase="running",
            duration_ms=180,
            result={"finish_reason": "completed", "response": json.dumps(valid)},
        )

    monkeypatch.setattr(service.launcher, "run", fake_run)
    body = invoke_body(
        payload,
        invocation_id=f"inv-quiz-recover-{failure_kind}",
        operation="QUIZ_DRAFT",
        agent_key="tutor-designer",
    )
    body["timeout_ms"] = 60000
    headers = {**auth_headers(), "X-K12-Reply-Progress": "1"}
    response = client.post("/v1/invocations", json=body, headers=headers)
    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "SUCCEEDED"
    assert result["data"] == valid
    assert result["meta"]["usage"]["upstream_calls"] == 2
    assert len(attempts) == 2
    assert attempts[0]["session_id"] != attempts[1]["session_id"]
    retry_progress = json.loads(attempts[1]["progress"])
    assert retry_progress["phase"] == "retrying"


@pytest.mark.asyncio
async def test_priority_slot_pool_preempts_background_memory_work():
    from app.service import _PrioritySlotPool, _slot_priority

    pool = _PrioritySlotPool(1)
    order: list[str] = []
    await pool.acquire(priority=0, timeout=1.0)

    async def waiter(name: str, operation: str) -> None:
        await pool.acquire(priority=_slot_priority(operation), timeout=1.0)
        order.append(name)
        pool.release()

    t_mem = asyncio.create_task(waiter("memory", "MEMORY_EXTRACT"))
    await asyncio.sleep(0)
    t_quiz = asyncio.create_task(waiter("quiz", "QUIZ_DRAFT"))
    await asyncio.sleep(0)
    pool.release()
    await asyncio.gather(t_mem, t_quiz)
    assert order == ["quiz", "memory"]


def test_schema_validation_error_never_leaks_quiz_answers(client):
    from app.errors import AgentError

    service = client.app.state.service
    draft = quiz_draft_response(quiz_draft_payload())
    oversized = json.loads(json.dumps(draft))
    secret_stem = "SECRET_STEM_SHOULD_NOT_APPEAR_IN_LOGS"
    oversized["questions"] = [
        {
            **json.loads(json.dumps(draft["questions"][0])),
            "question_key": f"q{i + 1}",
            "stem": secret_stem,
        }
        for i in range(6)
    ]
    with pytest.raises(AgentError) as exc_info:
        service.assets.validate_response("QUIZ_DRAFT", oversized)
    assert "too many items (max 5)" in exc_info.value.message
    assert secret_stem not in exc_info.value.message
    assert "correct_answer" not in exc_info.value.message


def test_reply_progress_reply_mode_appends_ndjson_deltas_and_handles_overflow(tmp_path):
    import shutil
    import subprocess
    from pathlib import Path

    node = shutil.which("node")
    if not node:
        pytest.skip("node is not installed")
    observer = Path(__file__).resolve().parents[1] / "app" / "worker" / "reply_progress.mjs"
    progress_file = tmp_path / "reply-progress.json"
    stream_file = tmp_path / "reply-stream.ndjson"
    script = f"""
import assert from "node:assert/strict";
import {{ readFileSync }} from "node:fs";

const mod = await import({json.dumps(observer.as_uri())});
let handler = null;
const ctx = {{ on: (ev, fn) => {{ if (ev === "agent/assistant-stream") handler = fn; }} }};
mod.apply(ctx, {{
  sessionId: "s-reply",
  path: {json.dumps(str(progress_file))},
  streamPath: {json.dumps(str(stream_file))},
  maxBytes: 64,
  mode: "reply",
}});
const agent = {{ session: {{ id: "s-reply" }} }};
handler({{ agent, frame: {{ type: "start", attemptId: "a1", revision: 1 }} }});
handler({{
  agent,
  frame: {{
    type: "chunk",
    attemptId: "a1",
    revision: 2,
    chunk: {{ type: "text-delta", text: '{{"kind":"final",' }},
  }},
}});
handler({{
  agent,
  frame: {{
    type: "chunk",
    attemptId: "a1",
    revision: 3,
    chunk: {{ type: "text-delta", text: '"response":{{"message_markdown":"你好"}}}}' }},
  }},
}});
handler({{
  agent,
  frame: {{
    type: "end",
    attemptId: "a1",
    revision: 4,
    outcome: {{ kind: "committed", eventType: "assistant/message" }},
  }},
}});

const events = readFileSync({json.dumps(str(stream_file))}, "utf8")
  .trim()
  .split("\\n")
  .map((line) => JSON.parse(line));
assert.deepEqual(events.map((item) => item.t), ["start", "delta", "delta", "end"]);
const expectedReply = '{{"kind":"final","response":{{"message_markdown":"你好"}}}}';
assert.equal(events[1].d + events[2].d, expectedReply);
assert.equal(events[3].c, true);
const snap = JSON.parse(readFileSync({json.dumps(str(progress_file))}, "utf8"));
assert.equal(snap.text, expectedReply);

// Overflow clears snapshot and appends an overflow marker.
handler({{ agent, frame: {{ type: "start", attemptId: "a2", revision: 5 }} }});
handler({{
  agent,
  frame: {{
    type: "chunk",
    attemptId: "a2",
    revision: 6,
    chunk: {{ type: "text-delta", text: "x".repeat(80) }},
  }},
}});
const events2 = readFileSync({json.dumps(str(stream_file))}, "utf8")
  .trim()
  .split("\\n")
  .map((line) => JSON.parse(line));
assert.equal(events2.at(-1).t, "overflow");
assert.equal(JSON.parse(readFileSync({json.dumps(str(progress_file))}, "utf8")).text, null);
"""
    completed = subprocess.run(
        [node, "--input-type=module", "-e", script],
        capture_output=True,
        text=True,
        check=False,
    )
    assert completed.returncode == 0, completed.stderr or completed.stdout


def test_sse_invocation_streams_ndjson_progress_and_respects_lookup_final_boundary(
    client, monkeypatch
):
    payload = load_payload()
    payload["lookup_context"] = {
        "schema_version": "k12.lookup.context.v1",
        "phase": "FINAL",
        "tools": [],
        "max_queries": 0,
        "results": [],
    }
    valid = final_turn(payload)
    service = client.app.state.service
    seen_stream_paths: list[bool] = []

    async def fake_run(plan):
        seen_stream_paths.append(plan.stream_path is not None)
        if plan.stream_path is not None:
            encoded = json.dumps(valid, ensure_ascii=False)
            chunks = [encoded[i : i + 25] for i in range(0, len(encoded), 25)]
            with plan.stream_path.open("a", encoding="utf-8") as target:
                target.write(json.dumps({"t": "start", "a": "att-1", "r": 1}) + "\n")
                target.flush()
            await asyncio.sleep(0.05)
            for idx, piece in enumerate(chunks, start=2):
                with plan.stream_path.open("a", encoding="utf-8") as target:
                    target.write(
                        json.dumps({"t": "delta", "a": "att-1", "r": idx, "d": piece}) + "\n"
                    )
                    target.flush()
                await asyncio.sleep(0.01)
            with plan.stream_path.open("a", encoding="utf-8") as target:
                target.write(
                    json.dumps({"t": "end", "a": "att-1", "r": len(chunks) + 2, "c": True}) + "\n"
                )
                target.flush()
            await asyncio.sleep(0.06)
        service.launcher.cleanup(plan)
        return WorkerOutcome(
            kind="completed",
            phase="running",
            duration_ms=80,
            result={
                "finish_reason": "completed",
                "response": json.dumps(valid, ensure_ascii=False),
            },
        )

    monkeypatch.setattr(service.launcher, "run", fake_run)
    body = invoke_body(payload, invocation_id="inv-sse-skill-final", skill_id="k12-teaching-core")
    headers = {**auth_headers(), "Accept": "text/event-stream", "X-K12-Reply-Progress": "1"}
    response = client.post("/v1/invocations", json=body, headers=headers)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    events: list[tuple[str, dict]] = []
    current_event = "message"
    for line in response.text.splitlines():
        if line.startswith("event: "):
            current_event = line.removeprefix("event: ").strip()
        elif line.startswith("data: "):
            events.append((current_event, json.loads(line.removeprefix("data: "))))
    names = [name for name, _ in events]
    assert names[0] == "accepted"
    assert "progress" in names
    assert names[-1] == "result"
    assert events[-1][1]["status"] == "SUCCEEDED"
    assert events[-1][1]["data"] == valid
    assert seen_stream_paths == [True]

    # Lookup FINAL with non-empty results must NOT stream provisional prose.
    lookup_payload = load_payload()
    lookup_payload["lookup_context"] = {
        "schema_version": "k12.lookup.context.v1",
        "phase": "FINAL",
        "tools": [],
        "max_queries": 0,
        "results": [
            {
                "tool": "WRONG_QUESTIONS",
                "status": "EMPTY",
                "queried_at": "2026-12-01T00:00:00Z",
                "summary": "无",
            }
        ],
    }
    lookup_body = invoke_body(lookup_payload, invocation_id="inv-sse-lookup-final")
    lookup_resp = client.post("/v1/invocations", json=lookup_body, headers=headers)
    assert lookup_resp.status_code == 200
    assert seen_stream_paths == [True, False]
    assert "event: progress" not in lookup_resp.text
    assert "event: result" in lookup_resp.text
