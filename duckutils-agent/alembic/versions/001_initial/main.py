"""Initial tables: users, jobs and PDF translation."""

from alembic import op

from .downgrade_statement import DOWNGRADE_STATEMENTS
from .upgrade_statement import UPGRADE_STATEMENTS

revision = "001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    for statement in UPGRADE_STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    for statement in DOWNGRADE_STATEMENTS:
        op.execute(statement)
