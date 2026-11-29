"""One statistics-only trace per agent run (V4 phase 2)."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql as pg

from alembic import op

revision = "0046_context_traces"
down_revision = "0045_companion_quiz_sources"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "context_request_traces",
        sa.Column("id", pg.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "run_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("teaching_agent_runs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "session_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("teaching_lesson_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "owner_user_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("identity_users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("operation", sa.String(40), nullable=False),
        sa.Column("conversation_type", sa.String(16), nullable=False),
        sa.Column("schema_version", sa.String(40), nullable=False),
        sa.Column("builder_version", sa.String(40), nullable=False),
        sa.Column("builder_mode", sa.String(8), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("budget", pg.JSONB(), nullable=False),
        sa.Column("sections", pg.JSONB(), nullable=False),
        sa.Column("decision", pg.JSONB(), nullable=False),
        sa.Column("usage", pg.JSONB()),
        sa.Column("duration_ms", sa.Integer()),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint("run_id", name="uq_context_request_traces_run"),
        sa.CheckConstraint(
            "status IN ('BUILT', 'COMPLETED', 'FAILED', 'CANCELLED', 'STALE')",
            name="ck_context_traces_status",
        ),
        sa.CheckConstraint(
            "builder_mode IN ('off', 'shadow', 'on')", name="ck_context_traces_mode"
        ),
        sa.CheckConstraint(
            "duration_ms IS NULL OR duration_ms >= 0", name="ck_context_traces_duration"
        ),
        sa.CheckConstraint("jsonb_typeof(sections) = 'array'", name="ck_context_traces_sections"),
        sa.CheckConstraint("jsonb_typeof(decision) = 'object'", name="ck_context_traces_decision"),
        sa.CheckConstraint("jsonb_typeof(budget) = 'object'", name="ck_context_traces_budget"),
    )
    op.create_index(
        "ix_context_request_traces_owner_user_id", "context_request_traces", ["owner_user_id"]
    )
    op.create_index(
        "ix_context_request_traces_session_id", "context_request_traces", ["session_id"]
    )
    op.create_index(
        "ix_context_request_traces_created_at", "context_request_traces", ["created_at"]
    )


def downgrade():
    op.drop_table("context_request_traces")
