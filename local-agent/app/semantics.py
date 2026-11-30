"""Deterministic business semantics on top of the JSON Schema check.

K12 validates the same rules again before writing business data; this layer
fails fast inside the agent service so an invalid model answer never crosses the
HTTP boundary as a success.
"""

from __future__ import annotations

from collections.abc import Collection
from typing import Any

from app.errors import AgentError, invalid_output

_ALLOWED_LOOKUP_TOOLS = {"COURSE_SEARCH", "WRONG_QUESTIONS", "LEARNING_PROGRESS"}
_ALLOWED_LOOKUP_CONTENT_TYPES = {
    "COURSE_SEARCH": {"COURSE", "RESOURCE"},
    "WRONG_QUESTIONS": {"QUIZ"},
    "LEARNING_PROGRESS": {"READING", "LESSON", "WATCHING", "QUIZ", "CODE"},
}
_ALLOWED_LOOKUP_PARAMETERS = {"keyword", "topic", "content_type", "since", "until", "limit"}


def _reject(message: str) -> None:
    raise invalid_output(message)


class EchoMismatch(AgentError):
    """A validated envelope failed to bind to the current request."""

    def __init__(self, field: str) -> None:
        super().__init__("INVALID_OUTPUT", f"response does not echo {field}", "NEW_ATTEMPT", 200)


def _check_echo(
    payload: dict[str, Any],
    output: dict[str, Any],
    fields: tuple[str, ...] = ("request_id", "lesson_session_id", "base_revision"),
) -> None:
    for field in fields:
        if field in payload and output.get(field) != payload[field]:
            raise EchoMismatch(field)


def _check_lookup_plan(payload: dict[str, Any], output: dict[str, Any]) -> None:
    phase = (payload.get("lookup_context") or {}).get("phase")
    if phase != "PLAN":
        _reject("lookup_request is only allowed in the PLAN phase")
    if "lookup_request" in output:
        _reject("lookup_request fields must be flat, not nested under lookup_request")
    _check_echo(payload, output)
    queries = output.get("queries") or []
    if not 1 <= len(queries) <= 3:
        _reject("lookup_request must carry one to three queries")
    seen: set[str] = set()
    for query in queries:
        tool = query.get("tool")
        if tool not in _ALLOWED_LOOKUP_TOOLS:
            _reject(f"lookup tool {tool!r} is not allowed")
        if tool in seen:
            _reject(f"lookup tool {tool!r} is requested more than once")
        seen.add(tool)
        parameters = query.get("parameters") or {}
        if not isinstance(parameters, dict):
            _reject("lookup parameters must be an object")
        unknown = set(parameters) - _ALLOWED_LOOKUP_PARAMETERS
        if unknown:
            _reject(f"lookup parameters contain unsupported fields: {sorted(unknown)}")
        content_type = parameters.get("content_type")
        if content_type is not None and content_type not in _ALLOWED_LOOKUP_CONTENT_TYPES[tool]:
            _reject(f"content_type {content_type!r} is unavailable for {tool}")
        if tool == "COURSE_SEARCH" and (parameters.get("since") or parameters.get("until")):
            _reject("course search does not accept activity dates")
        limit = parameters.get("limit")
        if limit is not None and not (
            isinstance(limit, int) and not isinstance(limit, bool) and 1 <= limit <= 10
        ):
            _reject("lookup limit must be an integer between 1 and 10")


def _check_final(payload: dict[str, Any], response: dict[str, Any]) -> None:
    _check_echo(
        payload,
        response,
        ("request_id", "lesson_session_id", "base_revision", "curriculum_revision"),
    )

    allowed_sources = {
        (item.get("source_id"), item.get("revision"), item.get("locator"))
        for item in payload.get("knowledge_context") or []
        if isinstance(item, dict)
    }
    for ref in response.get("source_refs") or []:
        triple = (ref.get("source_id"), ref.get("revision"), ref.get("locator"))
        if triple not in allowed_sources:
            _reject("source_refs contains a source that was not provided this turn")

    allowed_evidence = {
        str(item.get("id")) for item in payload.get("evidence") or [] if isinstance(item, dict)
    }
    for ref in response.get("evidence_refs") or []:
        if str(ref) not in allowed_evidence:
            _reject("evidence_refs contains evidence that was not provided this turn")

    allowed_actions = set(payload.get("allowed_actions") or [])
    action = response.get("action")
    if action is not None:
        if not allowed_actions:
            _reject("action is not allowed when allowed_actions is empty")
        kind = action.get("type")
        if kind not in allowed_actions:
            _reject(f"action {kind!r} is not in allowed_actions")
        if kind == "OPEN_RESOURCE" and action.get("resource_id") not in set(
            payload.get("allowed_resource_ids") or []
        ):
            _reject("resource is not in allowed_resource_ids")
        if kind == "OPEN_ANIMATION" and action.get("resource_id") not in set(
            payload.get("allowed_animation_ids") or []
        ):
            _reject("animation is not in allowed_animation_ids")
        if kind == "OPEN_CODE_TASK" and action.get("task_id") not in set(
            payload.get("allowed_code_task_ids") or []
        ):
            _reject("code task is not in allowed_code_task_ids")
        if kind == "OFFER_QUIZ":
            objective_ids = set((payload.get("chapter") or {}).get("objective_ids") or [])
            if not set(action.get("objective_ids") or []) <= objective_ids:
                _reject("quiz objective_ids are not chapter objective_ids")
            limits = payload.get("limits") or {}
            if int(action.get("question_count") or 0) > int(limits.get("max_quiz_questions") or 0):
                _reject("quiz question_count exceeds limits.max_quiz_questions")
            if action.get("difficulty") not in set(limits.get("allowed_difficulties") or []):
                _reject("quiz difficulty is not in allowed_difficulties")

    phase = response.get("phase_suggestion")
    if phase is not None and phase not in set(payload.get("allowed_phase_suggestions") or []):
        _reject("phase_suggestion is not in allowed_phase_suggestions")

    limits = payload.get("limits") or {}
    max_chars = limits.get("max_reply_chars")
    message = response.get("message_markdown") or ""
    if isinstance(max_chars, int) and len(message) > max_chars:
        _reject("message_markdown exceeds limits.max_reply_chars")

    if (payload.get("lookup_context") or {}).get("phase") == "FINAL":
        pass  # FINAL is enforced by the lookup-plan branch above


def _check_quiz_draft(payload: dict[str, Any], output: dict[str, Any]) -> None:
    for field in ("request_id", "chapter_id", "curriculum_revision", "stage"):
        if field in payload and output.get(field) != payload[field]:
            _reject(f"quiz draft does not echo {field}")
    spec = payload.get("quiz_spec") or {}
    questions = output.get("questions")
    if not isinstance(questions, list) or not questions:
        _reject("quiz draft has no questions")
    count = spec.get("count")
    if isinstance(count, int) and len(questions) != count:
        _reject("quiz draft question count does not match quiz_spec.count")
    difficulty = spec.get("difficulty")
    if difficulty is not None and output.get("difficulty") != difficulty:
        _reject("quiz draft difficulty does not match quiz_spec.difficulty")
    allowed_types = set(spec.get("question_types") or [])
    objective_ids = set(payload.get("objective_ids") or [])
    allowed_sources = {
        (item.get("source_id"), item.get("revision"), item.get("locator"))
        for item in payload.get("knowledge_context") or []
        if isinstance(item, dict)
    }
    seen_keys: set[str] = set()
    for index, question in enumerate(questions):
        if not isinstance(question, dict):
            _reject(f"quiz questions[{index}] is not an object")
        kind = question.get("type")
        if allowed_types and kind not in allowed_types:
            _reject(f"quiz questions[{index}] uses a type outside quiz_spec.question_types")
        if objective_ids and question.get("objective_id") not in objective_ids:
            _reject(f"quiz questions[{index}] uses an objective outside objective_ids")
        key = question.get("question_key")
        if key in seen_keys:
            _reject("quiz question_key values must be unique")
        seen_keys.add(str(key))
        hints = question.get("hints")
        if not isinstance(hints, list) or len(hints) != 3:
            _reject(f"quiz questions[{index}] must carry exactly three hints")
        for ref in question.get("source_refs") or []:
            triple = (ref.get("source_id"), ref.get("revision"), ref.get("locator"))
            if triple not in allowed_sources:
                _reject(f"quiz questions[{index}] references a source not provided")


_MEMORY_CATEGORIES = {"PREFERENCE", "INTEREST", "GOAL", "PLAN", "EXPERIENCE", "LEARNING"}
_MEMORY_CERTAINTY = {"EXPLICIT", "UNCERTAIN"}


def _check_memory_extract(payload: dict[str, Any], output: dict[str, Any]) -> None:
    if output.get("request_id") != payload.get("request_id"):
        _reject("memory response does not echo request_id")
    sources = {
        str(item.get("id")): item for item in payload.get("sources") or [] if isinstance(item, dict)
    }
    sessions = {
        str(item.get("session_id")): item
        for item in payload.get("sources") or []
        if isinstance(item, dict)
    }
    removed_keys = {
        str(item.get("key"))
        for item in payload.get("existing") or []
        if isinstance(item, dict) and item.get("status") == "REMOVED"
    }
    for index, fact in enumerate(output.get("facts") or []):
        if not isinstance(fact, dict):
            _reject(f"fact {index} is not an object")
        if fact.get("category") not in _MEMORY_CATEGORIES:
            _reject(f"fact {index} uses an unsupported category")
        if fact.get("certainty") not in _MEMORY_CERTAINTY:
            _reject(f"fact {index} uses an unsupported certainty")
        if not str(fact.get("statement") or "").strip():
            _reject(f"fact {index} has an empty statement")
        if str(fact.get("key")) in removed_keys:
            _reject(f"fact {index} re-extracts a removed topic")
        source = sources.get(str(fact.get("source_message_id")))
        if source is None:
            _reject(f"fact {index} cites a message that was not provided")
        quote = str(fact.get("quote") or "")
        if not quote or quote not in str(source.get("text", "")):
            _reject(f"fact {index} quote is not a verbatim source substring")
    for index, summary in enumerate(output.get("summaries") or []):
        if not isinstance(summary, dict):
            _reject(f"summary {index} is not an object")
        if str(summary.get("session_id")) not in sessions:
            _reject(f"summary {index} cites an unknown session")
        if not str(summary.get("summary") or "").strip():
            _reject(f"summary {index} is empty")
        ids = summary.get("source_message_ids")
        if not isinstance(ids, list) or not ids:
            _reject(f"summary {index} has no source_message_ids")
        for message_id in ids:
            if str(message_id) not in sources:
                _reject(f"summary {index} cites a message that was not provided")


def _check_lesson_package(payload: dict[str, Any], output: dict[str, Any]) -> None:
    for field in ("request_id", "chapter_id", "curriculum_revision", "stage"):
        if output[field] != payload.get(field):
            _reject(f"lesson package does not echo {field}")
    lesson_spec = payload.get("lesson_spec") or {}
    allowed_templates = set(lesson_spec.get("allowed_animation_templates") or [])
    allowed_resources = set(payload.get("allowed_resource_ids") or [])
    for index, activity in enumerate(output["activities"]):
        resource_id = activity["suggested_resource_id"]
        if resource_id is not None and resource_id not in allowed_resources:
            _reject(f"activities[{index}] suggests a resource that was not allowed")
    if output["asset_requests"] and lesson_spec.get("asset_requests_allowed") is not True:
        _reject("asset requests were not allowed")

    allowed_sources = {
        (item.get("source_id"), item.get("revision"), item.get("locator"))
        for item in payload.get("knowledge_context") or []
        if isinstance(item, dict)
    }
    for index, animation in enumerate(output["animation_specs"]):
        if animation["template"] not in allowed_templates:
            _reject(f"animation_specs[{index}] uses a template that was not allowed")
        if animation["template"] == "BINARY_SEARCH" and (
            animation["target"] is None or animation["values"] != sorted(animation["values"])
        ):
            _reject(f"animation_specs[{index}] requires sorted values and a target")
    references = [*output["source_refs"]]
    for animation in output["animation_specs"]:
        references.extend(animation["source_refs"])
    for ref in references:
        if (ref["source_id"], ref["revision"], ref["locator"]) not in allowed_sources:
            _reject("lesson package cites a source that was not provided")


def validate_semantics(
    operation: str,
    payload: dict[str, Any],
    output: dict[str, Any],
    *,
    allowed_skill_ids: Collection[str] = (),
) -> None:
    if operation == "LESSON_PACKAGE_DRAFT":
        _check_lesson_package(payload, output)
        return
    if operation == "MEMORY_EXTRACT":
        _check_memory_extract(payload, output)
        return
    if operation == "QUIZ_DRAFT":
        _check_quiz_draft(payload, output)
        return
    if operation == "CODE_FEEDBACK":
        if output.get("schema_version") != "k12.teaching.response.v1":
            _reject("code feedback must return k12.teaching.response.v1")
        _check_final(payload, output)
        return
    if operation != "TEACH_TURN":
        return
    kind = output.get("kind")
    if kind == "skill_request":
        lookup = payload.get("lookup_context")
        if not isinstance(lookup, dict) or lookup.get("phase") != "PLAN":
            _reject("skill_request is only allowed in the PLAN phase")
        _check_echo(payload, output)
        skill_id = output.get("skill_id")
        if not isinstance(skill_id, str) or skill_id not in allowed_skill_ids:
            _reject("requested Skill is not allowed for this role and operation")
        return
    if kind == "lookup_request":
        _check_lookup_plan(payload, output)
        return
    if kind == "final":
        response = output.get("response")
        if not isinstance(response, dict):
            _reject("final turn is missing its response object")
        _check_final(payload, response)
        return
    # Legacy direct response shape (k12.teaching.response.v1).
    if output.get("schema_version") == "k12.teaching.response.v1":
        _check_final(payload, output)
        return
    _reject("response kind is not recognised")
