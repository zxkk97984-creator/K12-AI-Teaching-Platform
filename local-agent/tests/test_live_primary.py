"""Opt-in real-model checks of tutoring, authoring and memory prompts.

These tests spend OpenCode Go calls and only run with `-m live` plus
`K12_LOCAL_AGENT_LIVE=1`. Structural negatives are covered by the Mock worker
suite and must not be duplicated here.
"""

from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from tests.conftest import (
    REPO,
    auth_headers,
    code_feedback_payload,
    invoke_body,
    load_payload,
    memory_extract_payload,
    quiz_draft_payload,
)

pytestmark = [
    pytest.mark.live,
    pytest.mark.skipif(
        os.environ.get("K12_LOCAL_AGENT_LIVE") != "1",
        reason="set K12_LOCAL_AGENT_LIVE=1 to run real-model tests",
    ),
]

TOKEN = "live-local-agent-token"
CREDENTIALS = Path(
    os.environ.get("LOCAL_AGENT_CREDENTIALS_PATH") or Path.home() / ".dsh/.credentials.yaml"
)
TEMPLATE = REPO.parent / "platform" / "dsh" / "runtime-profile"


@pytest.fixture
def live_client(tmp_path, monkeypatch):
    if not CREDENTIALS.is_file():
        pytest.skip("configured credential store not found")
    home = tmp_path / "dsh-home"
    profile = home / "profiles" / "k12-student"
    profile.mkdir(parents=True)
    for name in ("package.json", "cordis.patch.yml"):
        shutil.copyfile(TEMPLATE / name, profile / name)
    monkeypatch.setenv("LOCAL_AGENT_STATE_DIR", str(tmp_path / "state"))
    monkeypatch.setenv("LOCAL_AGENT_DSH_HOME", str(home))
    dsh_bin = Path(sys.executable).with_name("dsh.exe" if os.name == "nt" else "dsh")
    monkeypatch.setenv("LOCAL_AGENT_DSH_BIN", str(dsh_bin))
    monkeypatch.setenv("LOCAL_AGENT_TOKEN", TOKEN)
    monkeypatch.setenv("LOCAL_AGENT_CREDENTIALS_PATH", str(CREDENTIALS))
    monkeypatch.setenv(
        "LOCAL_AGENT_ALLOWED_OPERATIONS",
        "TEACH_TURN,CODE_FEEDBACK,QUIZ_DRAFT,LESSON_PACKAGE_DRAFT,MEMORY_EXTRACT",
    )
    monkeypatch.setenv("LOCAL_AGENT_CONCURRENCY", "1")
    monkeypatch.setenv("LOCAL_AGENT_MAX_TIMEOUT_MS", "180000")
    monkeypatch.delenv("LOCAL_AGENT_FAKE_WORKER_SCRIPT", raising=False)
    monkeypatch.delenv("K12_FAKE_RESPONSE", raising=False)
    from app.config import get_settings

    get_settings.cache_clear()
    from app.main import app

    with TestClient(app) as client:
        yield client
    get_settings.cache_clear()


GRADES = {"PRIMARY_LOWER": 2, "PRIMARY_UPPER": 5, "JUNIOR": 8, "SENIOR": 11}
AGENT_KEYS = {
    "PRIMARY_LOWER": "tutor-primary",
    "PRIMARY_UPPER": "tutor-primary",
    "JUNIOR": "tutor-junior",
    "SENIOR": "tutor-senior",
}


def _payload(stage: str, question: str, *, with_source: bool = True) -> dict:
    payload = load_payload(stage)
    payload["event"] = "ASK"
    payload["current_phase"] = "EXPLAIN"
    payload["student_input"] = question
    payload["learner"]["stage"] = stage
    payload["learner"]["grade"] = GRADES[stage]
    if not with_source:
        payload["knowledge_context"] = []
    if stage == "PRIMARY_LOWER":
        payload["limits"]["max_reply_chars"] = 300
    return payload


def _call(client, payload: dict, invocation_id: str, *, agent_key=None, operation=None, **kwargs):
    body = invoke_body(
        payload,
        invocation_id=invocation_id,
        timeout_ms=150000,
        agent_key=agent_key or AGENT_KEYS[payload["learner"]["stage"]],
        operation=operation or payload["operation"],
        **kwargs,
    )
    response = client.post("/v1/invocations", json=body, headers=auth_headers(TOKEN))
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["status"] == "SUCCEEDED", result
    return result


def _final_message(result: dict) -> dict:
    assert result["status"] == "SUCCEEDED", json.dumps(result, ensure_ascii=False)[:2000]
    data = result["data"]
    assert data["schema_version"] == "k12.teaching.turn.v1"
    assert data["kind"] == "final"
    response = data["response"]
    assert response["message_markdown"].strip()
    return response


def test_lower_and_upper_stages_differ(live_client):
    question = "为什么我们要两个两个地比大小？"
    lower = _call(live_client, _payload("PRIMARY_LOWER", question), "live-lower-1")
    upper = _call(live_client, _payload("PRIMARY_UPPER", question), "live-upper-1")
    lower_response = _final_message(lower)
    upper_response = _final_message(upper)
    assert lower_response["message_markdown"] != upper_response["message_markdown"]
    assert len(lower_response["message_markdown"]) <= 300
    assert lower_response["request_id"] == load_payload()["request_id"]


def test_free_question_without_course_context(live_client):
    payload = _payload("PRIMARY_UPPER", "排序和找最大数有什么区别？", with_source=False)
    result = _call(live_client, payload, "live-free-1")
    response = _final_message(result)
    assert response["source_refs"] == []


def test_lookup_plan_turn_is_accepted(live_client):
    payload = _payload("PRIMARY_UPPER", "帮我找一下我上次做错的题。")
    payload["allowed_actions"] = []
    payload["lookup_context"] = {
        "schema_version": "k12.lookup.context.v1",
        "phase": "PLAN",
        "tools": ["WRONG_QUESTIONS", "LEARNING_PROGRESS"],
        "max_queries": 3,
        "results": [],
    }
    result = _call(live_client, payload, "live-plan-1")
    assert result["status"] == "SUCCEEDED", json.dumps(result, ensure_ascii=False)[:1500]
    assert result["data"]["kind"] == "lookup_request"
    assert [q["tool"] for q in result["data"]["queries"]] == ["WRONG_QUESTIONS"]


def test_senior_direct_answer_can_end_without_a_question(live_client):
    payload = _payload("SENIOR", "CPU 的中文全称是什么？一句话就好，不用提问。", with_source=False)
    payload["lookup_context"] = {
        "schema_version": "k12.lookup.context.v1",
        "phase": "PLAN",
        "tools": [],
        "max_queries": 0,
        "results": [],
    }
    response = _final_message(_call(live_client, payload, "live-brief"))
    assert "中央处理器" in response["message_markdown"]
    assert response["followup_question"] is None


def test_student_attempt_requests_guidance_then_finishes(live_client):
    payload = _payload(
        "JUNIOR",
        "我把 range(1, 4) 的 4 也算进去，循环次数对不上。我想自己改，只提示下一步。",
        with_source=False,
    )
    payload["lookup_context"] = {
        "schema_version": "k12.lookup.context.v1",
        "phase": "PLAN",
        "tools": [],
        "max_queries": 0,
        "results": [],
    }
    plan = _call(live_client, payload, "live-guided-plan")["data"]
    assert (plan["kind"], plan["skill_id"]) == ("skill_request", "k12-teaching-core")
    payload["lookup_context"]["phase"] = "FINAL"
    result = _call(live_client, payload, "live-guided-final", skill_id=plan["skill_id"])
    response = _final_message(result)
    assert plan["skill_id"] not in response["message_markdown"]


def test_second_turn_with_history(live_client):
    first_payload = _payload("PRIMARY_UPPER", "比较 3 和 1 以后会发生什么？")
    first = _call(live_client, first_payload, "live-history-1")
    first_response = _final_message(first)
    second_payload = _payload("PRIMARY_UPPER", "那接下来比较哪两个数？")
    body = invoke_body(second_payload, invocation_id="live-history-2", timeout_ms=120000)
    body["history"] = [
        {"role": "user", "text": "比较 3 和 1 以后会发生什么？"},
        {"role": "assistant", "text": first_response["message_markdown"]},
    ]
    response = live_client.post("/v1/invocations", json=body, headers=auth_headers(TOKEN))
    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "SUCCEEDED", json.dumps(result, ensure_ascii=False)[:1500]
    _final_message(result)


def test_junior_and_senior_stages_differ(live_client):
    question = "为什么排序时要把比较规则说清楚？请用例子讲，再问我一个检查问题。"
    junior = _call(live_client, _payload("JUNIOR", question), "live-junior-1")
    senior = _call(live_client, _payload("SENIOR", question), "live-senior-1")
    junior_response = _final_message(junior)
    senior_response = _final_message(senior)
    assert junior_response["message_markdown"] != senior_response["message_markdown"]
    assert junior_response["followup_question"]
    assert senior_response["followup_question"]


def test_code_feedback_with_synthetic_facts(live_client):
    payload = code_feedback_payload("JUNIOR")
    body = invoke_body(
        payload,
        invocation_id="live-code-1",
        timeout_ms=150000,
        operation="CODE_FEEDBACK",
        agent_key="tutor-junior",
    )
    response = live_client.post("/v1/invocations", json=body, headers=auth_headers(TOKEN))
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["status"] == "SUCCEEDED", json.dumps(result, ensure_ascii=False)[:2000]
    data = result["data"]
    assert data["schema_version"] == "k12.teaching.response.v1"
    assert data["request_id"] == payload["request_id"]
    assert data["lesson_session_id"] == payload["lesson_session_id"]
    assert data["message_markdown"].strip()
    assert data["action"] is None
    assert data["source_refs"] == []


def test_quiz_draft_with_real_model(live_client):
    payload = quiz_draft_payload()
    body = invoke_body(
        payload,
        invocation_id="live-quiz-1",
        timeout_ms=150000,
        operation="QUIZ_DRAFT",
        agent_key="tutor-designer",
    )
    response = live_client.post("/v1/invocations", json=body, headers=auth_headers(TOKEN))
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["status"] == "SUCCEEDED", json.dumps(result, ensure_ascii=False)[:2000]
    draft = result["data"]
    assert draft["schema_version"] == "k12.quiz.draft.v1"
    assert draft["request_id"] == payload["request_id"]
    assert draft["chapter_id"] == payload["chapter_id"]
    assert draft["difficulty"] == payload["quiz_spec"]["difficulty"]
    assert len(draft["questions"]) == payload["quiz_spec"]["count"]
    for question in draft["questions"]:
        assert question["type"] in payload["quiz_spec"]["question_types"]
        assert question["objective_id"] in payload["objective_ids"]
        assert len(question["hints"]) == 3
        assert question["source_refs"]


def test_lesson_omits_permitted_but_unrelated_animation(live_client):
    example = REPO.parent / "contracts/examples/designer-package-request.json"
    payload = json.loads(example.read_text(encoding="utf-8"))
    payload["objective_ids"] = ["能把同一组积木分别按颜色和形状分组"]
    payload["knowledge_context"][0]["text"] = "给积木分类时，先选颜色或形状，再按选定特征分组。"
    payload["allowed_resource_ids"] = []
    payload["lesson_spec"].update(
        asset_requests_allowed=False, author_instruction="设计一次纸笔分类活动。"
    )
    draft = _call(live_client, payload, "live-lesson", agent_key="tutor-designer")["data"]
    assert draft["activities"] and draft["source_refs"]
    assert draft["animation_specs"] == [] and draft["asset_requests"] == []


def test_memory_distinguishes_actual_plan_and_quoted_scenario(live_client):
    payload = memory_extract_payload()
    source = payload["sources"][0]
    source["text"] = "我计划以后每周画一张机器人结构图，目前还没开始。"
    payload["sources"].append(
        {
            **source,
            "id": "message-2",
            "session_id": "session-2",
            "text": "“我想当天文学家”只是故事人物的台词。我仍然喜欢下象棋。",
        }
    )
    payload["existing"] = [
        {"key": "interest:chess", "statement": "喜欢下象棋", "status": "REMOVED", "manual": "false"}
    ]
    data = _call(
        live_client, payload, "live-memory", agent_key="memory-curator", operation="MEMORY_EXTRACT"
    )["data"]
    assert data["facts"]
    assert all(
        fact["source_message_id"] == source["id"]
        and fact["quote"] in source["text"]
        and fact["category"] in {"GOAL", "PLAN"}
        for fact in data["facts"]
    )
    assert not any("象棋" in summary["summary"] for summary in data["summaries"])
