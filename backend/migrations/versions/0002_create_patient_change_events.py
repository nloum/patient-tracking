"""Store ordered patient update and deletion events."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

VALID_NAME = """(
    (given_names <> '' OR family_name <> '')
    AND given_names !~ '^[[:space:]]|[[:space:]]$'
    AND family_name !~ '^[[:space:]]|[[:space:]]$'
)"""
EMPTY_NAME = "given_names = '' AND family_name = ''"


def upgrade() -> None:
    op.create_table(
        "patient_change_events",
        sa.Column("sequence", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column(
            "patient_id",
            sa.Uuid(),
            sa.ForeignKey("patient_created_events.patient_id"),
            nullable=False,
        ),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("given_names", sa.Text(), nullable=False, server_default=""),
        sa.Column("family_name", sa.Text(), nullable=False, server_default=""),
        sa.Column("birth_date", sa.Date()),
        sa.CheckConstraint(
            f"(kind = 'updated' AND birth_date IS NOT NULL AND {VALID_NAME}) OR "
            f"(kind = 'deleted' AND birth_date IS NULL AND {EMPTY_NAME})",
            name="patient_change_event_payload",
        ),
    )
    op.create_index(
        "ix_patient_change_events_patient_id", "patient_change_events", ["patient_id"]
    )


def downgrade() -> None:
    op.drop_table("patient_change_events")
