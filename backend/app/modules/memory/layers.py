"""Memory layers, credibility and the read-only memory map.

Three orthogonal dimensions are kept apart on purpose:

* ``status`` — may this row be used at all (ACTIVE / CANDIDATE / DISPUTED /
  REMOVED, plus expiry);
* ``credibility`` — how the statement was obtained (CONFIRMED / STATED /
  INFERRED / UNKNOWN / BUSINESS);
* ``provenance_state`` — whether the original user message can still be checked
  (VERIFIED / SOURCE_DELETED / UNKNOWN).

Credibility is never derived from ``status``: an ACTIVE row is not automatically
something the student said, and a CANDIDATE row is not automatically a guess.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.context.models import ContextTrace
from app.modules.learning.models import CORRECT_OUTCOMES, EvidenceItem, Observation
from app.modules.memory.automatic_models import PersonalMemoryItem
from app.modules.memory.models import MemoryCandidate, MemoryDocument
from app.modules.teaching.models import ConversationMessage, LessonSession

CREDIBILITY_CONFIRMED = "CONFIRMED"
CREDIBILITY_STATED = "STATED"
CREDIBILITY_INFERRED = "INFERRED"
CREDIBILITY_UNKNOWN = "UNKNOWN"
CREDIBILITY_BUSINESS = "BUSINESS"

PROVENANCE_VERIFIED = "VERIFIED"
PROVENANCE_SOURCE_DELETED = "SOURCE_DELETED"
PROVENANCE_UNKNOWN = "UNKNOWN"

UNKNOWN_MARKER = "（来源未确认，仅作参考，不要当作已确认事实）"
DELETED_MARKER = "（来源会话已删除，仅保留结论）"
SUMMARY_MARKER = "（历史对话摘要，仅用于定位过去内容，不是学生已确认的事实）"
MAP_NOTICE = (
    "五层记忆只是逻辑分层：数据仍分别存放在会话、个人记忆、学习证据和课程内容中。"
    "可信度描述来源，不代表掌握度。"
)

# Historical rows never recorded the extractor's certainty. They only become
# EXPLICIT when the original USER message can still be re-verified for the same
# owner and the student never rewrote the statement. Everything else stays
# UNKNOWN. The update is idempotent (only UNKNOWN rows) and never lets malformed
# JSON abort a deployment: the regex and jsonb_typeof guards run before the
# uuid cast, which is itself wrapped in a CASE.
BASIS_BACKFILL_SQL = """
UPDATE personal_memory_items AS i
SET statement_basis = CASE
  WHEN jsonb_typeof(i.sources) = 'array'
   AND jsonb_array_length(i.sources) > 0
   AND NOT EXISTS (
     SELECT 1 FROM jsonb_array_elements(i.sources) AS s
     WHERE (s->>'message_id') IS NULL
        OR (s->>'message_id') !~
             '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        OR COALESCE(lower(s->>'deleted'), 'false') IN ('true', '1')
        OR NOT EXISTS (
          SELECT 1
          FROM teaching_messages AS m
          JOIN teaching_lesson_sessions AS l ON l.id = m.session_id
          WHERE m.id = CASE
                  WHEN (s->>'message_id') ~
                    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                  THEN (s->>'message_id')::uuid
                END
            AND m.owner_user_id = i.owner_user_id
            AND l.owner_user_id = i.owner_user_id
            AND m.role = 'USER'
        )
   )
   AND NOT EXISTS (
     SELECT 1 FROM personal_memory_events AS e
     WHERE e.item_id = i.id AND e.action = 'EDIT'
   )
  THEN 'EXPLICIT'
  ELSE 'UNKNOWN'
END
WHERE i.statement_basis = 'UNKNOWN'
"""


def credibility_for(item: PersonalMemoryItem) -> str:
    """How the statement was obtained — independent of its current status."""

    if item.manual:
        return CREDIBILITY_CONFIRMED
    if item.statement_basis == "EXPLICIT":
        return CREDIBILITY_STATED
    if item.statement_basis == "INFERRED":
        return CREDIBILITY_INFERRED
    return CREDIBILITY_UNKNOWN


def provenance_state(item: PersonalMemoryItem) -> str:
    sources = [source for source in (item.sources or []) if isinstance(source, dict)]
    if not sources:
        return PROVENANCE_UNKNOWN
    alive = [source for source in sources if not _is_deleted(source.get("deleted"))]
    return PROVENANCE_VERIFIED if alive else PROVENANCE_SOURCE_DELETED


def _is_deleted(value: Any) -> bool:
    """One rule shared by injection, the map and the basis backfill SQL."""

    if value is True or value == 1:
        return True
    return isinstance(value, str) and value.strip().lower() in ("true", "1")


def injection_marker(credibility: str, provenance: str) -> str:
    """A bounded data marker so a model cannot restate an unverified fact."""

    if provenance == PROVENANCE_SOURCE_DELETED:
        return DELETED_MARKER
    if credibility == CREDIBILITY_UNKNOWN or provenance == PROVENANCE_UNKNOWN:
        return UNKNOWN_MARKER
    return ""


def is_expired(item: PersonalMemoryItem, now: datetime | None = None) -> bool:
    moment = now or datetime.now(UTC)
    return bool(item.valid_until and item.valid_until <= moment)


def item_flags(item: PersonalMemoryItem) -> dict[str, Any]:
    credibility = credibility_for(item)
    provenance = provenance_state(item)
    return {
        "credibility": credibility,
        "statement_basis": item.statement_basis,
        "provenance": provenance,
        "injectable": item.status == "ACTIVE" and not is_expired(item),
    }


async def _count(db: AsyncSession, model, *conditions) -> int:
    return int(await db.scalar(select(func.count()).select_from(model).where(*conditions)) or 0)


async def memory_map(
    db: AsyncSession,
    *,
    owner_user_id: Any,
    session_id: Any | None = None,
) -> dict[str, Any]:
    """Five logical layers plus the links that can be derived from real rows."""

    now = datetime.now(UTC)
    sessions = await _count(db, LessonSession, LessonSession.owner_user_id == owner_user_id)
    archived = await _count(
        db,
        LessonSession,
        LessonSession.owner_user_id == owner_user_id,
        LessonSession.archived_at.is_not(None),
    )
    messages = await _count(
        db, ConversationMessage, ConversationMessage.owner_user_id == owner_user_id
    )
    first_message = await db.scalar(
        select(func.min(ConversationMessage.created_at)).where(
            ConversationMessage.owner_user_id == owner_user_id
        )
    )
    last_message = await db.scalar(
        select(func.max(ConversationMessage.created_at)).where(
            ConversationMessage.owner_user_id == owner_user_id
        )
    )

    working_session = None
    if session_id is not None:
        working_session = await db.scalar(
            select(LessonSession).where(
                LessonSession.id == session_id, LessonSession.owner_user_id == owner_user_id
            )
        )
    if working_session is None:
        working_session = await db.scalar(
            select(LessonSession)
            .where(LessonSession.owner_user_id == owner_user_id)
            .order_by(LessonSession.updated_at.desc())
            .limit(1)
        )

    items = list(
        await db.scalars(
            select(PersonalMemoryItem)
            .where(PersonalMemoryItem.owner_user_id == owner_user_id)
            .order_by(PersonalMemoryItem.updated_at.desc())
            .limit(200)
        )
    )
    documents = list(
        await db.scalars(
            select(MemoryDocument).where(MemoryDocument.owner_user_id == owner_user_id)
        )
    )
    candidates = await _count(
        db,
        MemoryCandidate,
        MemoryCandidate.owner_user_id == owner_user_id,
        MemoryCandidate.status == "ACTIVE",
    )
    evidence_items = list(
        await db.scalars(
            select(EvidenceItem)
            .where(EvidenceItem.owner_user_id == owner_user_id)
            .order_by(EvidenceItem.observed_at.desc())
            .limit(200)
        )
    )
    observations = await _count(
        db,
        Observation,
        Observation.owner_user_id == owner_user_id,
        Observation.superseded_at.is_(None),
    )
    answers = [item for item in evidence_items if item.source_kind == "QUIZ_ANSWERED"]
    correct = [item for item in answers if item.outcome in CORRECT_OUTCOMES]

    trace = await db.scalar(
        select(ContextTrace)
        .where(ContextTrace.owner_user_id == owner_user_id)
        .order_by(ContextTrace.created_at.desc())
        .limit(1)
    )
    knowledge_items: list[dict[str, Any]] = []
    if trace is not None:
        for section in trace.sections or []:
            if isinstance(section, dict) and section.get("name") == "knowledge":
                knowledge_items = [
                    {"id": str(item)[:160], "label": "本轮知识来源"}
                    for item in (section.get("source_ids") or [])[:5]
                ]

    semantic_rows = [item for item in items if item.status != "REMOVED"]
    confirmed = [item for item in semantic_rows if credibility_for(item) == CREDIBILITY_CONFIRMED]
    stated = [item for item in semantic_rows if credibility_for(item) == CREDIBILITY_STATED]
    inferred = [item for item in semantic_rows if credibility_for(item) == CREDIBILITY_INFERRED]
    unknown = [item for item in semantic_rows if credibility_for(item) == CREDIBILITY_UNKNOWN]

    layers = [
        {
            "id": "WORKING",
            "name": "工作记忆",
            "count": 1 if working_session else 0,
            "unit": "个进行中的会话",
            "summary": "当前章节、阶段和页面状态，每轮重新派生，不单独存库。",
            "items": (
                [
                    {
                        "id": str(working_session.id),
                        "label": working_session.title or "当前会话",
                        "meta": f"{working_session.conversation_type} · {working_session.phase}",
                    }
                ]
                if working_session
                else []
            ),
        },
        {
            "id": "EPISODIC",
            "name": "情景记忆",
            "count": messages,
            "unit": "条对话记录",
            "summary": "原始对话，保留角色、时间和来源；遗忘后不再召回。",
            "items": [
                {
                    "id": "episodes",
                    "label": f"{sessions} 个会话（{archived} 个已归档）",
                    "meta": (
                        f"{first_message.date()} 至 {last_message.date()}"
                        if first_message and last_message
                        else "暂无记录"
                    ),
                }
            ],
        },
        {
            "id": "SEMANTIC",
            "name": "语义记忆",
            "count": len(semantic_rows) + len(documents),
            "unit": "条个人记忆",
            "summary": "学生表达或系统推断的长期信息，按可信度区分，不可当成绩。",
            "items": [
                {
                    "id": str(item.id),
                    "label": item.statement[:60],
                    "meta": f"{credibility_for(item)} · {provenance_state(item)}",
                }
                for item in (confirmed + stated + unknown + inferred)[:5]
            ]
            + [
                {
                    "id": str(document.id),
                    "label": document.title,
                    "meta": "学生本人撰写的记忆文档",
                }
                for document in documents[:2]
            ],
        },
        {
            "id": "LEARNING",
            "name": "学习记忆",
            "count": len(evidence_items),
            "unit": "条学习证据",
            "summary": "真实答题与活动记录；观察结论是定性等级，不是掌握度百分比。",
            "items": [
                {
                    "id": str(item.id),
                    "label": item.source_kind,
                    "meta": item.outcome,
                }
                for item in evidence_items[:5]
            ]
            + [{"id": "observations", "label": f"{observations} 条当前观察", "meta": "OBJECTIVE"}],
        },
        {
            "id": "KNOWLEDGE",
            "name": "知识记忆",
            "count": len(knowledge_items),
            "unit": "条本轮知识来源",
            "summary": "教材与课程知识按来源三元组注入；本页只统计最近一轮实际使用量。",
            "items": knowledge_items,
        },
    ]

    links: list[dict[str, Any]] = []
    for item in semantic_rows[:20]:
        for source in (item.sources or [])[:1]:
            if not isinstance(source, dict):
                continue
            # Prefer the actual message so the link lands on an episode, not on
            # the session container.
            target = source.get("message_id") or source.get("session_id")
            if isinstance(target, str) and target:
                links.append(
                    {
                        "from": {"layer": "SEMANTIC", "id": str(item.id)},
                        "to": {"layer": "EPISODIC", "id": target},
                        "type": "SOURCED_FROM",
                    }
                )
    for item in evidence_items[:20]:
        if item.objective_id:
            links.append(
                {
                    "from": {"layer": "LEARNING", "id": str(item.id)},
                    "to": {"layer": "KNOWLEDGE", "id": f"objective:{item.objective_id}"[:160]},
                    "type": "TARGETS_OBJECTIVE",
                }
            )

    return {
        # Bounded, deterministic counts; nothing here is a mastery estimate.
        "layers": layers,
        "links": links[:20],
        "totals": {
            "semantic": {
                "confirmed": len(confirmed),
                "stated": len(stated),
                "inferred": len(inferred),
                "unknown": len(unknown),
                "documents": len(documents),
                "rule_candidates_confirmed": candidates,
            },
            "learning": {"answers": len(answers), "correct": len(correct)},
        },
        "generated_at": now.isoformat(),
        "notice": MAP_NOTICE,
    }
