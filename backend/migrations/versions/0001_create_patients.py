"""Create the patient projection and creation event table."""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

VALID_NAME = """(
    (given_names <> '' OR family_name <> '')
    AND given_names !~ '^[[:space:]]|[[:space:]]$'
    AND family_name !~ '^[[:space:]]|[[:space:]]$'
)"""


def upgrade() -> None:
    op.create_table(
        "patient_created_events",
        sa.Column("patient_id", sa.Uuid(), primary_key=True),
        sa.Column("given_names", sa.Text(), nullable=False, server_default=""),
        sa.Column("family_name", sa.Text(), nullable=False, server_default=""),
        sa.Column("birth_date", sa.Date(), nullable=False),
        sa.CheckConstraint(VALID_NAME, name="patient_created_events_name_present"),
    )
    op.create_table(
        "patients",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("given_names", sa.Text(), nullable=False, server_default=""),
        sa.Column("family_name", sa.Text(), nullable=False, server_default=""),
        sa.Column("birth_date", sa.Date(), nullable=False),
        sa.CheckConstraint(VALID_NAME, name="patients_name_present"),
    )


def downgrade() -> None:
    op.drop_table("patients")
    op.drop_table("patient_created_events")
