"""Statement basis for personal memory (V4 phase 5).

Credibility must not be inferred from ``status``: ``ACTIVE`` only means "this row
is currently usable", not "the student said it". This migration adds the basis
recorded at extraction time and backfills historical rows with ``UNKNOWN``
unless the original user message can still be re-verified *and* the statement was
never rewritten by the student.

The SQL lives next to the read model (``app.modules.memory.layers``) so the
backfill rules and the credibility rules are exercised by the same test.
"""

import sqlalchemy as sa

from alembic import op
from app.modules.memory.layers import BASIS_BACKFILL_SQL

revision = "0047_memory_statement_basis"
down_revision = "0046_context_traces"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "personal_memory_items",
        sa.Column("statement_basis", sa.String(16), nullable=False, server_default="UNKNOWN"),
    )
    op.create_check_constraint(
        "ck_personal_memory_statement_basis",
        "personal_memory_items",
        "statement_basis IN ('EXPLICIT', 'INFERRED', 'UNKNOWN')",
    )
    op.execute(sa.text(BASIS_BACKFILL_SQL))


def downgrade():
    op.drop_constraint("ck_personal_memory_statement_basis", "personal_memory_items", type_="check")
    op.drop_column("personal_memory_items", "statement_basis")
