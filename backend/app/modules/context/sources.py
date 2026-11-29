"""Read-only providers for the context package (deterministic and bounded).

Working memory is *derived* every turn instead of stored: the session already
owns the phase, lifecycle, curriculum revision and chapter objectives, and the
run owns the page snapshot. Keeping a second copy would create a second source
of truth that can go stale; the trace records what this turn actually saw.
"""

from __future__ import annotations

from typing import Any

from app.modules.teaching.models import AgentRun, LessonSession

MAX_OBJECTIVES = 12
MAX_LABEL_CHARS = 160


def _text(value: Any, limit: int = MAX_LABEL_CHARS) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = " ".join(value.split())
    return cleaned[:limit] or None


def _identifier(value: Any) -> str | None:
    if isinstance(value, str) and value.strip():
        return value.strip()[:MAX_LABEL_CHARS]
    return None


def working_memory(session: LessonSession, run: AgentRun) -> dict[str, Any]:
    """Structured task state already implied by the session and the run."""

    context = session.context if isinstance(session.context, dict) else {}
    chapter = context.get("chapter") if isinstance(context.get("chapter"), dict) else {}
    scene = run.scene_snapshot if isinstance(run.scene_snapshot, dict) else {}
    objectives = [
        cleaned
        for item in (chapter.get("objective_ids") or [])[:MAX_OBJECTIVES]
        if (cleaned := _text(item))
    ]
    return {
        "conversation_type": session.conversation_type,
        "phase": session.phase,
        "lifecycle": session.lifecycle,
        "chapter_id": str(session.chapter_id) if session.chapter_id else None,
        "chapter_title": _text(chapter.get("title"), 120),
        "objective_ids": objectives,
        "curriculum_revision": session.curriculum_revision,
        "page_type": _text(scene.get("page_type"), 64),
        "route": _text(scene.get("route")),
        "visible_section": _text(scene.get("visible_section"), 120),
        "quiz_session_id": _identifier(scene.get("quiz_session_id")),
        "question_id": _identifier(scene.get("question_id")),
    }


def memory_evidence(items: list[dict[str, Any]]) -> tuple[dict[str, Any], ...]:
    """Contract-shaped evidence items that carry a source id."""

    shaped: list[dict[str, Any]] = []
    for item in items:
        item_id = item.get("id")
        if not isinstance(item_id, str) or not item_id:
            continue
        shaped.append(
            {
                "id": item_id[:160],
                "kind": str(item.get("kind") or "LEARNING_ACTIVITY")[:32],
                "summary": str(item.get("summary") or "")[:1200],
            }
        )
    return tuple(shaped)


def section_source_ids(items: list[dict[str, Any]] | tuple[dict[str, Any], ...]) -> list[str]:
    ids: list[str] = []
    for item in items:
        value = item.get("id") if isinstance(item, dict) else None
        if isinstance(value, str) and value:
            ids.append(value[:160])
    return ids[:40]
