"""Build the per-turn context package (pure; no I/O).

The package is what the worker hands to ``build_teaching_request`` and what the
trace stores in aggregate form. It is pure on purpose: every budget and
priority rule can be tested without a database, and shadow mode can build the
same package from data the legacy path already fetched.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any

from app.modules.context.estimate import estimate_tokens
from app.modules.context.render import compose_student_input
from app.modules.context.sources import section_source_ids
from app.modules.context.types import Part

BUILDER_VERSION = "k12.context.builder.v1"


@dataclass(frozen=True)
class ContextInputs:
    """Everything one turn may use; the worker supplies prefetched values."""

    mode: str = "shadow"
    raw_input: str = ""
    style_text: str = ""
    server_facts: str = ""
    page_scene: str = ""
    recent_history: str = ""
    recent_history_ids: tuple[str, ...] = ()
    episodic_history: str = ""
    episodic_ids: tuple[str, ...] = ()
    retrieval_triggered: bool = False
    retrieval_term_count: int = 0
    retrieval_alias_count: int = 0
    evidence: tuple[dict[str, Any], ...] = ()
    memory_items: tuple[dict[str, Any], ...] = ()
    knowledge: tuple[dict[str, Any], ...] = ()
    working_memory: dict[str, Any] = field(default_factory=dict)
    memory_use_enabled: bool = True
    memory_revision: int = 0
    char_limit: int = 8000


@dataclass(frozen=True)
class ContextPackage:
    student_input: str
    sections: tuple[dict[str, Any], ...]
    decision: dict[str, Any]
    working_memory: dict[str, Any]
    budget: dict[str, Any]


def _section(
    name: str,
    priority: str,
    *,
    text: str = "",
    items: int = 0,
    source_ids: list[str] | tuple[str, ...] = (),
    truncated: bool = False,
) -> dict[str, Any]:
    return {
        "name": name,
        "priority": priority,
        "items": int(items),
        "chars": len(text),
        "est_tokens": estimate_tokens(text),
        "truncated": bool(truncated),
        "source_ids": [item[:160] for item in list(source_ids)[:40]],
    }


def _items_chars(items: tuple[dict[str, Any], ...]) -> str:
    return "".join(str(item.get("summary") or "") for item in items)


def _history_mode(recent: bool, episodic: bool) -> str:
    if recent and episodic:
        return "RECENT_AND_REFERENTIAL"
    if episodic:
        return "REFERENTIAL"
    if recent:
        return "RECENT"
    return "OFF"


def build_context_package(inputs: ContextInputs) -> ContextPackage:
    parts = [
        Part("style", inputs.style_text),
        Part("server_facts", inputs.server_facts),
        Part("recent_history", inputs.recent_history),
        Part("episodic_history", inputs.episodic_history),
        Part("page_scene", inputs.page_scene),
    ]
    composed = compose_student_input(
        message=inputs.raw_input, parts=parts, char_limit=inputs.char_limit
    )
    by_name = {report.name: report for report in composed.parts}
    dropped = [report for report in composed.parts if report.dropped]
    knowledge_text = json.dumps([item.get("text") for item in inputs.knowledge], ensure_ascii=False)
    working_json = json.dumps(inputs.working_memory, ensure_ascii=False, sort_keys=True)
    sections = (
        _section("current_input", "P1_CURRENT_INPUT", text=inputs.raw_input, items=1),
        _section("task_state", "P2_TASK_STATE", text=working_json, items=1),
        _section(
            "server_facts",
            "P2_TASK_STATE",
            text=inputs.server_facts,
            items=inputs.server_facts.count("\n\n") + 1 if inputs.server_facts else 0,
            truncated=by_name["server_facts"].truncated,
        ),
        _section(
            "recent_history",
            "P3_RECENT_HISTORY",
            text=inputs.recent_history,
            items=len(inputs.recent_history_ids),
            source_ids=inputs.recent_history_ids,
        ),
        _section(
            "episodic_history",
            "P6_EPISODIC_HISTORY",
            text=inputs.episodic_history,
            items=len(inputs.episodic_ids),
            source_ids=inputs.episodic_ids,
        ),
        _section(
            "page_scene",
            "P7_PAGE_SCENE",
            text=inputs.page_scene,
            items=1 if inputs.page_scene else 0,
            truncated=by_name["page_scene"].truncated,
        ),
        _section(
            "long_term_memory",
            "P4_LONG_TERM_MEMORY",
            text=_items_chars(inputs.memory_items),
            items=len(inputs.memory_items),
            source_ids=section_source_ids(inputs.memory_items),
        ),
        _section(
            "learning_evidence",
            "P5_LEARNING_EVIDENCE",
            text=_items_chars(inputs.evidence),
            items=len(inputs.evidence),
            source_ids=section_source_ids(inputs.evidence),
        ),
        _section(
            "knowledge",
            "P5_KNOWLEDGE",
            text=knowledge_text,
            items=len(inputs.knowledge),
            source_ids=[
                str(item.get("source_id"))
                for item in inputs.knowledge
                if isinstance(item.get("source_id"), str)
            ],
        ),
    )
    decision = {
        "builder_version": BUILDER_VERSION,
        "builder_mode": inputs.mode,
        "history_mode": _history_mode(bool(inputs.recent_history), bool(inputs.episodic_history)),
        "retrieval_triggered": bool(inputs.retrieval_triggered),
        "retrieval_term_count": int(inputs.retrieval_term_count),
        "retrieval_alias_count": int(inputs.retrieval_alias_count),
        "retrieval_result_count": len(inputs.episodic_ids),
        "memory_use_enabled": inputs.memory_use_enabled,
        "memory_revision": inputs.memory_revision,
        "dropped_total": len(dropped),
        "dropped": [
            {"name": report.name, "reason": report.dropped_reason} for report in dropped[:20]
        ],
    }
    budget = {
        "char_limit": inputs.char_limit,
        "chars": composed.total_chars,
        "message_chars": composed.message_chars,
        "student_input_est_tokens": estimate_tokens(composed.text),
    }
    return ContextPackage(
        student_input=composed.text,
        sections=sections,
        decision=decision,
        working_memory=dict(inputs.working_memory),
        budget=budget,
    )
