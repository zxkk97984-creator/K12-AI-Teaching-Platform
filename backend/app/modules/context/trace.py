"""Persist and read context traces.

Writing a trace must never break teaching: the worker wraps every call in
``save_built_safely``/``finish_safely``. Because of that, "one trace per run" is
a normal-path property, not a hard guarantee — the admin read model exposes the
coverage gap instead of hiding it.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.context.builder import ContextPackage
from app.modules.context.models import ContextTrace
from app.modules.teaching.models import AgentRun

logger = logging.getLogger(__name__)

TERMINAL_RUN_STATUSES = ("SUCCEEDED", "FAILED", "CANCELLED", "STALE")
ACTIVE_RUN_STATUSES = ("QUEUED", "RUNNING")
TRACE_NOTICE = "只记录统计与来源 ID，不记录学生原话、Prompt 或模型回复。"


def _now() -> datetime:
    return datetime.now(UTC)


async def save_built(
    db: AsyncSession,
    *,
    run_id: Any,
    session_id: Any,
    owner_user_id: Any,
    operation: str,
    conversation_type: str,
    package: ContextPackage,
    mode: str,
    duration_ms: int,
    payload_budget: dict[str, Any] | None = None,
) -> None:
    """Insert-or-update the trace for this run; a retry keeps one row."""

    budget = {**package.budget, **(payload_budget or {})}
    now = _now()
    statement = (
        pg_insert(ContextTrace)
        .values(
            run_id=run_id,
            session_id=session_id,
            owner_user_id=owner_user_id,
            operation=operation[:40],
            conversation_type=conversation_type[:16],
            builder_version=package.decision.get("builder_version", "k12.context.builder.v1"),
            builder_mode=mode,
            status="BUILT",
            budget=budget,
            sections=list(package.sections),
            decision=package.decision,
            duration_ms=max(int(duration_ms), 0),
            created_at=now,
            updated_at=now,
        )
        .on_conflict_do_update(
            index_elements=["run_id"],
            set_={
                "session_id": session_id,
                "owner_user_id": owner_user_id,
                "operation": operation[:40],
                "conversation_type": conversation_type[:16],
                "builder_version": package.decision.get(
                    "builder_version", "k12.context.builder.v1"
                ),
                "builder_mode": mode,
                "status": "BUILT",
                "budget": budget,
                "sections": list(package.sections),
                "decision": package.decision,
                "usage": None,
                "duration_ms": max(int(duration_ms), 0),
                "updated_at": now,
            },
        )
    )
    await db.execute(statement)
    await db.commit()


async def save_built_safely(db_factory, **kwargs: Any) -> None:
    """Open a short transaction and swallow trace failures (logging only)."""

    try:
        async with db_factory() as db:
            await save_built(db, **kwargs)
    except Exception:  # noqa: BLE001 - teaching must continue without a trace
        logger.warning("context_trace_write_failed stage=built")


async def finish(db: AsyncSession, *, run_id: Any, status: str, usage: dict | None) -> bool:
    """Move BUILT to a terminal state; never overwrites a swept STALE row."""

    result = await db.execute(
        update(ContextTrace)
        .where(ContextTrace.run_id == run_id, ContextTrace.status == "BUILT")
        .values(status=status, usage=usage, updated_at=_now())
    )
    await db.commit()
    return bool(result.rowcount)


async def finish_with(db: AsyncSession, *, run_id: Any, status: str, usage: dict | None) -> None:
    """Finish on an already-open session so a run does not need another one."""

    try:
        await finish(db, run_id=run_id, status=status, usage=usage)
    except Exception:  # noqa: BLE001 - a missing terminal trace must not fail the run
        logger.warning("context_trace_write_failed stage=finish", exc_info=True)


def usage_summary(remote_metadata: dict | None) -> dict[str, Any] | None:
    """Keep only diagnosis fields from the provider metadata."""

    if not isinstance(remote_metadata, dict):
        return None
    summary: dict[str, Any] = {}
    for key in ("provider", "model", "runtime_version", "finish_reason", "duration_ms"):
        value = remote_metadata.get(key)
        if isinstance(value, (str, int, float)) and not isinstance(value, bool):
            summary[key] = value
    usage = remote_metadata.get("usage")
    if isinstance(usage, dict):
        for key in ("input_tokens", "output_tokens", "total_tokens"):
            value = usage.get(key)
            if isinstance(value, int) and not isinstance(value, bool) and value >= 0:
                summary[key] = value
    return summary or None


async def sweep_stale(db: AsyncSession, *, stale_minutes: int) -> int:
    """Mark abandoned BUILT rows STALE without touching the run itself.

    A row is abandoned only when the run already finished, or when its lease
    expired *and* the row itself is older than the stale window. A long model
    call with a live lease is never swept.
    """

    cutoff = _now() - timedelta(minutes=max(int(stale_minutes), 1))
    stale_runs = select(AgentRun.id).where(
        or_(
            AgentRun.status.in_(TERMINAL_RUN_STATUSES),
            # An active run whose lease is gone cannot still be executing: either
            # the lease expired or the claim never recorded one. Both only become
            # sweepable once the trace itself is older than the stale window.
            and_(
                AgentRun.status.in_(ACTIVE_RUN_STATUSES),
                or_(
                    AgentRun.lease_expires_at.is_(None),
                    AgentRun.lease_expires_at < cutoff,
                ),
            ),
        )
    )
    result = await db.execute(
        update(ContextTrace)
        .where(
            ContextTrace.status == "BUILT",
            ContextTrace.updated_at < cutoff,
            ContextTrace.run_id.in_(stale_runs),
        )
        .values(status="STALE", updated_at=_now())
    )
    await db.commit()
    return int(result.rowcount or 0)


async def prune(db: AsyncSession, *, retention_days: int) -> int:
    if int(retention_days) < 1:
        # A zero/negative retention would delete every fresh row; refuse instead.
        return 0
    cutoff = _now() - timedelta(days=int(retention_days))
    result = await db.execute(delete(ContextTrace).where(ContextTrace.created_at < cutoff))
    await db.commit()
    return int(result.rowcount or 0)


TRACE_STATUS_FOR_FINALIZE = {
    "SUCCEEDED": "COMPLETED",
    "CANCELLED": "CANCELLED",
    "STALE": "STALE",
}


def trace_status_for(finalize_status: str) -> str:
    """Map a run's final state onto the trace state, keeping STALE distinguishable."""

    return TRACE_STATUS_FOR_FINALIZE.get(str(finalize_status), "FAILED")


def trace_dto(row: ContextTrace) -> dict[str, Any]:
    return {
        "run_id": str(row.run_id),
        "session_id": str(row.session_id),
        "operation": row.operation,
        "conversation_type": row.conversation_type,
        "builder_version": row.builder_version,
        "builder_mode": row.builder_mode,
        "status": row.status,
        "budget": dict(row.budget or {}),
        "sections": list(row.sections or []),
        "decision": dict(row.decision or {}),
        "usage": dict(row.usage or {}) if row.usage else None,
        "duration_ms": row.duration_ms,
        "created_at": row.created_at.isoformat(),
        "updated_at": row.updated_at.isoformat(),
        "notice": TRACE_NOTICE,
    }


async def for_run(db: AsyncSession, *, owner_user_id: Any, run_id: Any) -> ContextTrace | None:
    return await db.scalar(
        select(ContextTrace).where(
            ContextTrace.run_id == run_id, ContextTrace.owner_user_id == owner_user_id
        )
    )


async def admin_page(
    db: AsyncSession,
    *,
    limit: int,
    since: datetime | None = None,
    operation: str | None = None,
) -> list[ContextTrace]:
    query = select(ContextTrace).order_by(ContextTrace.created_at.desc())
    if since is not None:
        query = query.where(ContextTrace.created_at >= since)
    if operation:
        query = query.where(ContextTrace.operation == operation[:40])
    return list(await db.scalars(query.limit(max(int(limit), 1))))


async def coverage(
    db: AsyncSession, *, since: datetime, tracing_enabled: bool = True
) -> dict[str, int]:
    """Runs versus traces in a window; the gap is the honest fail-open metric."""

    runs = int(
        await db.scalar(
            select(func.count()).select_from(AgentRun).where(AgentRun.created_at >= since)
        )
        or 0
    )
    traces = int(
        await db.scalar(
            select(func.count()).select_from(ContextTrace).where(ContextTrace.created_at >= since)
        )
        or 0
    )
    if not tracing_enabled:
        # With tracing switched off every run would look "missing"; report the
        # real counts but do not call the gap a coverage failure.
        return {"runs": runs, "traces": traces, "missing": 0}
    return {"runs": runs, "traces": traces, "missing": max(runs - traces, 0)}


async def latency_summary(db: AsyncSession, *, since: datetime) -> dict[str, int | None]:
    """P50/P95 of the builder duration over retained traces (no metrics backend)."""

    rows = list(
        await db.scalars(
            select(ContextTrace.duration_ms).where(
                ContextTrace.created_at >= since, ContextTrace.duration_ms.is_not(None)
            )
        )
    )
    values = sorted(int(value) for value in rows if value is not None)
    if not values:
        return {"samples": 0, "p50_ms": None, "p95_ms": None}
    p50 = values[(len(values) - 1) // 2]
    p95 = values[min(len(values) - 1, int(round((len(values) - 1) * 0.95)))]
    return {"samples": len(values), "p50_ms": p50, "p95_ms": p95}
