"""Per-run context trace.

The trace is a *statistics* record: counts, estimated tokens, drop reasons and
opaque source ids. It deliberately has no column that can hold student prose,
retrieved text, a prompt or a model reply — privacy by schema, not by review.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.modules.identity.models import Base

TRACE_STATUSES = ("BUILT", "COMPLETED", "FAILED", "CANCELLED", "STALE")
TRACE_MODES = ("off", "shadow", "on")


class ContextTrace(Base):
    __tablename__ = "context_request_traces"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    run_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("teaching_agent_runs.id", ondelete="CASCADE"),
        nullable=False,
    )
    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("teaching_lesson_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    owner_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("identity_users.id", ondelete="CASCADE"),
        nullable=False,
    )
    operation: Mapped[str] = mapped_column(String(40), nullable=False)
    conversation_type: Mapped[str] = mapped_column(String(16), nullable=False, default="LESSON")
    schema_version: Mapped[str] = mapped_column(
        String(40), nullable=False, default="k12.context.trace.v1"
    )
    builder_version: Mapped[str] = mapped_column(
        String(40), nullable=False, default="k12.context.builder.v1"
    )
    builder_mode: Mapped[str] = mapped_column(String(8), nullable=False, default="shadow")
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="BUILT")
    budget: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    sections: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    decision: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    usage: Mapped[dict | None] = mapped_column(JSONB)
    duration_ms: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    __table_args__ = (
        UniqueConstraint("run_id", name="uq_context_request_traces_run"),
        CheckConstraint(
            "status IN ('BUILT', 'COMPLETED', 'FAILED', 'CANCELLED', 'STALE')",
            name="ck_context_traces_status",
        ),
        CheckConstraint("builder_mode IN ('off', 'shadow', 'on')", name="ck_context_traces_mode"),
        CheckConstraint(
            "duration_ms IS NULL OR duration_ms >= 0", name="ck_context_traces_duration"
        ),
        CheckConstraint("jsonb_typeof(sections) = 'array'", name="ck_context_traces_sections"),
        CheckConstraint("jsonb_typeof(decision) = 'object'", name="ck_context_traces_decision"),
        CheckConstraint("jsonb_typeof(budget) = 'object'", name="ck_context_traces_budget"),
    )
