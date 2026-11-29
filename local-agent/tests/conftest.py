from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

REPO = Path(__file__).resolve().parents[1]
WORKSPACE = REPO.parent
EXAMPLES = WORKSPACE / "contracts" / "examples"
MANIFEST = WORKSPACE / "platform" / "dsh" / "manifest.json"
FAKE_WORKER = REPO / "tests" / "fake_worker.py"
TOKEN = "test-local-agent-token"

if str(REPO) not in sys.path:
    sys.path.insert(0, str(REPO))


@pytest.fixture
def service_env(tmp_path, monkeypatch):
    state = tmp_path / "state"
    home = tmp_path / "dsh-home"
    profile = home / "profiles" / "k12-student"
    profile.mkdir(parents=True)
    (profile / "package.json").write_text("{}", encoding="utf-8")
    (profile / "cordis.patch.yml").write_text("[]", encoding="utf-8")
    monkeypatch.setenv("LOCAL_AGENT_STATE_DIR", str(state))
    monkeypatch.setenv("LOCAL_AGENT_DSH_HOME", str(home))
    monkeypatch.setenv("LOCAL_AGENT_DSH_BIN", sys.executable)
    monkeypatch.setenv("LOCAL_AGENT_TOKEN", TOKEN)
    monkeypatch.setenv("LOCAL_AGENT_FAKE_WORKER_SCRIPT", str(FAKE_WORKER))
    monkeypatch.setenv(
        "LOCAL_AGENT_ALLOWED_OPERATIONS",
        "TEACH_TURN,CODE_FEEDBACK,QUIZ_DRAFT,LESSON_PACKAGE_DRAFT,MEMORY_EXTRACT",
    )
    monkeypatch.setenv("LOCAL_AGENT_CONCURRENCY", "2")
    monkeypatch.setenv("LOCAL_AGENT_QUEUE_WAIT_SECONDS", "0.2")
    monkeypatch.setenv("LOCAL_AGENT_MAX_TIMEOUT_MS", "60000")
    monkeypatch.setenv("K12_FAKE_RUN_LOG", str(tmp_path / "runs.log"))
    from app.config import get_settings

    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture
def client(service_env):
    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


def load_payload(stage: str = "PRIMARY_UPPER") -> dict:
    payload = json.loads((EXAMPLES / "teaching-request.json").read_text(encoding="utf-8"))
    payload["learner"]["stage"] = stage
    payload["learner"]["grade"] = 5 if stage == "PRIMARY_UPPER" else 2
    return payload


def final_turn(payload: dict, **overrides) -> dict:
    response = {
        "schema_version": "k12.teaching.response.v1",
        "request_id": payload["request_id"],
        "lesson_session_id": payload["lesson_session_id"],
        "base_revision": payload["base_revision"],
        "curriculum_revision": payload["curriculum_revision"],
        "message_markdown": "先观察前两个数，它们换位以后队列就变了一点。",
        "source_refs": [
            {
                "source_id": payload["knowledge_context"][0]["source_id"],
                "revision": payload["knowledge_context"][0]["revision"],
                "locator": payload["knowledge_context"][0]["locator"],
            }
        ],
        "evidence_refs": [],
        "followup_question": "交换前两个数以后，哪个数到了最前面？",
        "action": None,
        "phase_suggestion": "EXPLAIN",
        "warnings": [],
    }
    response.update(overrides)
    return {
        "schema_version": "k12.teaching.turn.v1",
        "kind": "final",
        "response": response,
    }


def code_feedback_payload(stage: str = "JUNIOR") -> dict:
    payload = load_payload(stage)
    payload["operation"] = "CODE_FEEDBACK"
    payload["event"] = "ASK"
    payload["current_phase"] = "EXPLAIN"
    payload["student_input"] = ""
    payload["code_feedback_facts"] = {
        "run_id": "run-synthetic",
        "task_id": "task-synthetic",
        "code_hash": "hash-synthetic",
        "code_excerpt": "print(1 + 1)",
        "execution_status": "FAILED",
        "correctness_status": "NOT_VERIFIED",
        "stdout_excerpt": "",
        "error_excerpt": "NameError: name 'x' is not defined",
        "passed_cases": 0,
        "total_cases": 1,
    }
    return payload


def code_feedback_response(payload: dict, **overrides) -> dict:
    response = {
        "schema_version": "k12.teaching.response.v1",
        "request_id": payload["request_id"],
        "lesson_session_id": payload["lesson_session_id"],
        "base_revision": payload["base_revision"],
        "curriculum_revision": payload["curriculum_revision"],
        "message_markdown": "代码没有运行成功：错误指向未定义的变量。",
        "source_refs": [],
        "evidence_refs": [],
        "followup_question": "这个变量在运行前应该在哪里定义？",
        "action": None,
        "phase_suggestion": "EXPLAIN",
        "warnings": ["NOT_SCORED"],
    }
    response.update(overrides)
    return response


def quiz_draft_payload() -> dict:
    return json.loads((EXAMPLES / "designer-request.json").read_text(encoding="utf-8"))


def quiz_draft_response(payload: dict, **overrides) -> dict:
    source = (payload.get("knowledge_context") or [{}])[0]
    citation = (
        {
            "source_id": source.get("source_id"),
            "revision": source.get("revision"),
            "locator": source.get("locator"),
        }
        if source.get("source_id")
        else []
    )
    response = {
        "schema_version": "k12.quiz.draft.v1",
        "request_id": payload["request_id"],
        "chapter_id": payload["chapter_id"],
        "curriculum_revision": payload["curriculum_revision"],
        "stage": payload["stage"],
        "difficulty": payload["quiz_spec"]["difficulty"],
        "questions": [
            {
                "question_key": "synthetic-q1",
                "objective_id": payload["objective_ids"][0],
                "stem": "只交换前两个数后，队列变成什么？",
                "explanation": "只有前两个数交换位置。",
                "hints": ["先看前两个数。", "第三个数不动。", "再写出结果。"],
                "source_refs": [citation] if citation else [],
                "type": "SINGLE_CHOICE",
                "options": [{"key": "A", "text": "1、3、2"}, {"key": "B", "text": "1、2、3"}],
                "correct_answer": "A",
            }
        ],
        "warnings": [],
    }
    response.update(overrides)
    return response


def memory_extract_payload() -> dict:
    return {
        "schema_version": "k12.memory.extract.request.v1",
        "request_id": "mem-request-1",
        "sources": [
            {
                "id": "message-1",
                "session_id": "session-1",
                "observed_at": "2026-11-24T08:00:00+00:00",
                "text": "我喜欢用积木搭机器人，这个周末想做一个会走路的。",
            }
        ],
        "existing": [],
    }


def memory_extract_response(payload: dict, **overrides) -> dict:
    response = {
        "schema_version": "k12.memory.extract.response.v1",
        "request_id": payload["request_id"],
        "facts": [
            {
                "key": "interest:robotics",
                "category": "INTEREST",
                "statement": "喜欢用积木搭机器人",
                "source_message_id": "message-1",
                "quote": "我喜欢用积木搭机器人",
                "certainty": "EXPLICIT",
                "valid_until": None,
            }
        ],
        "summaries": [
            {
                "session_id": "session-1",
                "summary": "学生提到喜欢用积木搭机器人。",
                "source_message_ids": ["message-1"],
            }
        ],
    }
    response.update(overrides)
    return response


def invoke_body(
    payload: dict | None = None,
    *,
    invocation_id: str | None = None,
    timeout_ms: int = 5000,
    **overrides,
) -> dict:
    payload = payload if payload is not None else load_payload()
    body = {
        "schema_version": "k12.agent.invoke.v1",
        "invocation_id": invocation_id or "inv-0001",
        "operation": "TEACH_TURN",
        "agent_key": "tutor-primary",
        "asset_revision": json.loads(MANIFEST.read_text(encoding="utf-8"))["asset_revision"],
        "timeout_ms": timeout_ms,
        "payload": payload,
    }
    body.update(overrides)
    return body


def auth_headers(token: str = TOKEN) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def run_log(tmp_path: Path) -> list[str]:
    path = tmp_path / "runs.log"
    if not path.is_file():
        return []
    return [line for line in path.read_text(encoding="utf-8").splitlines() if line]


@pytest.fixture
def tmp_runs(tmp_path):
    return tmp_path
