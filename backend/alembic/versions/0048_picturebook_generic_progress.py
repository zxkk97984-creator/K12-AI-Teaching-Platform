"""Generic constraints for picturebook reading progress.

The packaged read-along library is now data-driven: the two original Aesop
examples are joined by three original AI picturebooks, so the progress table
must accept any packaged story id and up to 20 pages instead of the two former
built-ins. The row shape itself is unchanged.

Downgrading is only safe while no progress exists for one of the newer books:
the restored ``story_id IN ('crow', 'tortoise')`` / ``page_index <= 2`` checks
reject those rows, so the downgrade fails loudly rather than deleting data.
Remove or migrate that progress first. The reader also clamps a stored page to
the current page count, so a shorter release does not leave the table broken.
"""

from alembic import op

revision = "0048_picturebook_pages"
down_revision = "0047_memory_statement_basis"
branch_labels = None
depends_on = None

_TABLE = "learning_picturebook_progress"


def upgrade():
    op.drop_constraint("ck_picturebook_story_id", _TABLE, type_="check")
    op.drop_constraint("ck_picturebook_page_index", _TABLE, type_="check")
    op.create_check_constraint(
        "ck_picturebook_story_id",
        _TABLE,
        "story_id ~ '^[a-z0-9-]{2,24}$'",
    )
    op.create_check_constraint(
        "ck_picturebook_page_index",
        _TABLE,
        "page_index BETWEEN 0 AND 19",
    )


def downgrade():
    # Fails if progress was stored for a book outside the two legacy examples;
    # that is deliberate, because dropping learner progress is never implicit.
    op.drop_constraint("ck_picturebook_story_id", _TABLE, type_="check")
    op.drop_constraint("ck_picturebook_page_index", _TABLE, type_="check")
    op.create_check_constraint(
        "ck_picturebook_story_id",
        _TABLE,
        "story_id IN ('crow', 'tortoise')",
    )
    op.create_check_constraint(
        "ck_picturebook_page_index",
        _TABLE,
        "page_index BETWEEN 0 AND 2",
    )
