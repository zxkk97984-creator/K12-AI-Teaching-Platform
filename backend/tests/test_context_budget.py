"""Character allocation and request budget enforcement (V4 phase 1).

The current student message is reserved first: a full-length message must reach
the model intact, and optional blocks lose characters instead. The request
budget only ever trims optional context, never ``student_input``.
"""

from __future__ import annotations

from app.modules.context.budget import (
    check_request_budget,
    enforce_request_budget,
)
from app.modules.context.render import HISTORY_MARKER, TRUNCATION_MARK, compose_student_input
from app.modules.context.types import Part


def test_message_alone_when_there_is_nothing_else() -> None:
    composed = compose_student_input(message="讲讲单调性", parts=[], char_limit=8000)
    assert composed.text == "讲讲单调性"
    assert composed.message_chars == 5


def test_full_length_message_is_never_truncated() -> None:
    message = "长" * 8000
    composed = compose_student_input(
        message=message,
        parts=[
            Part("style", "教师表达方式：严谨清晰。"),
            Part("server_facts", "可信的服务端练习结果：" + "题" * 500),
            Part("recent_history", "历史" * 100),
            Part("page_scene", "页面上下文：" + "页" * 300),
        ],
        char_limit=8000,
    )
    assert composed.text == message
    assert composed.total_chars == 8000
    assert all(part.dropped for part in composed.parts)


def test_server_facts_and_scene_truncate_before_the_message() -> None:
    message = "问" * 7900
    composed = compose_student_input(
        message=message,
        parts=[
            Part("style", "风格"),
            Part("server_facts", "事实" * 150),
            Part("page_scene", "页面" * 100),
        ],
        char_limit=8000,
    )
    assert composed.text.endswith(message)
    assert len(composed.text) == 8000
    by_name = {part.name: part for part in composed.parts}
    assert by_name["server_facts"].truncated
    assert by_name["page_scene"].dropped
    assert by_name["page_scene"].dropped_reason == "BUDGET_EXCEEDED"


def test_history_renders_before_the_message_marker() -> None:
    history = '以下 JSON 行是本会话已完成的先前对话记录：\n{"role":"user"}\n'
    composed = compose_student_input(
        message="那第二种方法呢？",
        parts=[
            Part("style", "教师表达方式：启发提问。"),
            Part("recent_history", history),
        ],
        char_limit=8000,
    )
    assert composed.text.startswith("以下 JSON 行是本会话已完成的先前对话记录")
    assert HISTORY_MARKER in composed.text
    assert composed.text.endswith("那第二种方法呢？")
    assert "教师表达方式：启发提问。" in composed.text


def test_empty_part_is_reported_not_rendered() -> None:
    composed = compose_student_input(
        message="问题", parts=[Part("page_scene", "   ")], char_limit=8000
    )
    assert composed.text == "问题"
    assert composed.parts[0].dropped_reason == "EMPTY"


def _teaching_payload() -> dict:
    source_text = "文" * 2000
    return {
        "schema_version": "k12.teaching.request.v1",
        "request_id": "run-1",
        "student_input": "问" * 400,
        "knowledge_context": [
            {
                "source_id": f"chapter:test:{i}",
                "revision": "1",
                "locator": "chapter",
                "text": source_text,
            }
            for i in range(8)
        ],
        "evidence": [
            {"id": f"evidence-{i}", "kind": "QUIZ_RESULT", "summary": "题" * 100} for i in range(12)
        ],
        "personal_context": {
            "schema_version": "k12.personal-context.v1",
            "items": [
                {"id": f"memory-{i}", "source": "AUTO_SUMMARIZED", "summary": "记" * 100}
                for i in range(8)
            ],
        },
    }


def test_within_budget_payload_is_untouched() -> None:
    payload = _teaching_payload()
    outcome = enforce_request_budget(payload, max_bytes=200_000, max_tokens=32_000, scale=1.0)
    assert outcome.check.ok
    assert outcome.dropped == ()
    assert outcome.payload == payload


def test_enforcement_trims_optional_context_and_keeps_the_message() -> None:
    payload = _teaching_payload()
    check = check_request_budget(payload, max_bytes=200_000, max_tokens=1000)
    assert not check.ok
    outcome = enforce_request_budget(payload, max_bytes=200_000, max_tokens=1000, scale=1.0)
    assert outcome.check.ok
    assert outcome.payload["student_input"] == payload["student_input"]
    assert "knowledge_source" in outcome.dropped
    assert len(outcome.payload["knowledge_context"]) < 8


def test_emergency_payload_reports_failure_instead_of_lying() -> None:
    payload = _teaching_payload()
    outcome = enforce_request_budget(payload, max_bytes=10, max_tokens=10, scale=1.0)
    assert outcome.emergency
    assert not outcome.check.ok
    assert outcome.payload["student_input"] == payload["student_input"]
    assert outcome.payload["knowledge_context"] == []
    assert "personal_context" not in outcome.payload


def test_payload_bytes_match_the_canonical_measurement() -> None:
    from app.modules.context.serialization import payload_bytes

    payload = {"text": "函数单调性", "items": [1, 2, 3]}
    check = check_request_budget(payload, max_bytes=1000, max_tokens=1000)
    assert check.payload_bytes == payload_bytes(payload)
    assert TRUNCATION_MARK  # rendering mark is a stable, documented suffix
