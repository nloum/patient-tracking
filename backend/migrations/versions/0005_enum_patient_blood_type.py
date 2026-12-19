"""Constrain recorded blood types to the ABO/Rh values."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ENUM

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

TABLES = ("patients", "patient_created_events", "patient_change_events")
BLOOD_TYPE = ENUM(
    "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", name="patient_blood_type"
)


def upgrade() -> None:
    BLOOD_TYPE.create(op.get_bind(), checkfirst=False)
    for table in TABLES:
        op.execute(f"LOCK TABLE {table} IN ACCESS EXCLUSIVE MODE")
        op.execute(
            f"""
            DO $$
            BEGIN
                IF EXISTS (
                    SELECT 1 FROM {table}
                    WHERE NULLIF(upper(btrim(blood_type)), '') NOT IN (
                        SELECT unnest(enum_range(NULL::patient_blood_type))::text
                    )
                ) THEN
                    RAISE EXCEPTION 'Unsupported blood type in {table}'
                        USING HINT = 'Review the stored blood types and correct unsupported values before rerunning the migration.';
                END IF;
            END $$;
            """
        )
        op.alter_column(
            table,
            "blood_type",
            existing_type=sa.Text(),
            type_=BLOOD_TYPE,
            postgresql_using="NULLIF(upper(btrim(blood_type)), '')::patient_blood_type",
        )


def downgrade() -> None:
    for table in TABLES:
        op.alter_column(
            table,
            "blood_type",
            existing_type=BLOOD_TYPE,
            type_=sa.Text(),
            postgresql_using="blood_type::text",
        )
    BLOOD_TYPE.drop(op.get_bind(), checkfirst=False)
