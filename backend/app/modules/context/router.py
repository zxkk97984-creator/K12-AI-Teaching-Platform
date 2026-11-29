"""Context inspector endpoints (statistics only).

Both endpoints return counts, estimated tokens, drop reasons and opaque source
ids. They can never return a student message, a prompt or a model reply because
the trace table has no column for one. The student route is owner-scoped; the
administrator route exposes no student identity at all.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.database import get_session
from app.modules.context.trace import (
    TRACE_NOTICE,
    admin_page,
    coverage,
    for_run,
    latency_summary,
    trace_dto,
)
from app.modules.identity.dependencies import SessionContext, require_admin, require_student

router = APIRouter(tags=["context"])


@router.get("/agent-runs/{run_id}/context")
async def read_run_context(
    run_id: uuid.UUID,
    context: SessionContext = Depends(require_student),
    db: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    row = await for_run(db, owner_user_id=context.user.id, run_id=run_id)
    if row is None:
        raise HTTPException(status_code=404, detail="本次请求没有上下文记录")
    return trace_dto(row)


@router.get("/admin/ai/context-traces", dependencies=[Depends(require_admin)])
async def read_context_traces(
    limit: int = Query(default=50, ge=1, le=200),
    days: int = Query(default=30, ge=1, le=365),
    operation: str | None = Query(default=None, max_length=40),
    db: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    since = datetime.now(UTC) - timedelta(days=days)
    settings = get_settings()
    rows = await admin_page(db, limit=limit, since=since, operation=operation)
    tracing_enabled = settings.context_trace_enabled and settings.context_builder_mode != "off"
    return {
        "items": [trace_dto(row) for row in rows],
        "coverage": await coverage(db, since=since, tracing_enabled=tracing_enabled),
        "latency": await latency_summary(db, since=since),
        "notice": TRACE_NOTICE,
    }
