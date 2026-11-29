from __future__ import annotations

import pytest

from app.errors import AgentError
from app.semantics import validate_semantics

PAYLOAD = {
    "request_id": "run-session-0",
    "lesson_session_id": "session",
    "base_revision": 0,
    "lookup_context": {"phase": "PLAN"},
}


def _output(*queries: dict) -> dict:
    return {
        "schema_version": "k12.teaching.turn.v1",
        "kind": "lookup_request",
        "request_id": "run-session-0",
        "lesson_session_id": "session",
        "base_revision": 0,
        "queries": list(queries),
    }


def test_lookup_plan_accepts_supported_parameters():
    validate_semantics(
        "TEACH_TURN",
        PAYLOAD,
        _output(
            {"tool": "WRONG_QUESTIONS", "parameters": {"limit": 5}},
            {"tool": "LEARNING_PROGRESS", "parameters": {"content_type": "CODE"}},
            {"tool": "COURSE_SEARCH", "parameters": {"keyword": "比较"}},
        ),
    )


@pytest.mark.parametrize(
    "query",
    [
        {"tool": "COURSE_SEARCH", "parameters": {"content_type": "LESSON"}},
        {"tool": "WRONG_QUESTIONS", "parameters": {"content_type": "READING"}},
        {"tool": "COURSE_SEARCH", "parameters": {"since": "今天"}},
        {"tool": "LEARNING_PROGRESS", "parameters": {"limit": 0}},
        {"tool": "LEARNING_PROGRESS", "parameters": {"limit": "5"}},
        {"tool": "WRONG_QUESTIONS", "parameters": {"owner_id": "u1"}},
    ],
)
def test_lookup_plan_rejects_invalid_parameters(query):
    with pytest.raises(AgentError):
        validate_semantics("TEACH_TURN", PAYLOAD, _output(query))
