"""Store patient profiles and event snapshots in typed columns."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

TABLES = ("patients", "patient_created_events", "patient_change_events")
TEXT_FIELDS = (
    "blood_type",
    "contact_email",
    "contact_phone",
    "address_line1",
    "address_line2",
    "address_city",
    "address_region",
    "address_postal_code",
    "address_country",
)
LIST_FIELDS = ("allergies", "conditions")


def upgrade() -> None:
    for table in TABLES:
        op.add_column(table, sa.Column("last_visit", sa.Date()))
        op.add_column(
            table, sa.Column("status", sa.Text(), nullable=False, server_default="")
        )
        for field in TEXT_FIELDS:
            op.add_column(table, sa.Column(field, sa.Text()))
        for field in LIST_FIELDS:
            op.add_column(
                table,
                sa.Column(
                    field,
                    sa.ARRAY(sa.Text()),
                    nullable=False,
                    server_default=sa.text("'{}'::text[]"),
                ),
            )

        # Some databases already applied the original 0003.
        op.execute(
            f"""
            DO $$
            BEGIN
                IF EXISTS (
                    SELECT 1 FROM pg_attribute
                    WHERE attrelid = '{table}'::regclass
                      AND attname = 'profile'
                      AND NOT attisdropped
                ) THEN
                    UPDATE {table}
                    SET last_visit = (profile->>'last_visit')::date,
                        status = COALESCE(profile->>'status', ''),
                        blood_type = profile->>'blood_type',
                        allergies = ARRAY(SELECT jsonb_array_elements_text(profile->'allergies')),
                        conditions = ARRAY(SELECT jsonb_array_elements_text(profile->'conditions')),
                        contact_email = profile->'contact_info'->>'email',
                        contact_phone = profile->'contact_info'->>'phone',
                        address_line1 = profile->'address'->>'line1',
                        address_line2 = profile->'address'->>'line2',
                        address_city = profile->'address'->>'city',
                        address_region = profile->'address'->>'region',
                        address_postal_code = profile->'address'->>'postal_code',
                        address_country = profile->'address'->>'country';
                    ALTER TABLE {table} DROP COLUMN profile;
                END IF;
            END $$;
            """
        )


def downgrade() -> None:
    for table in TABLES:
        for field in ("last_visit", "status", *TEXT_FIELDS, *LIST_FIELDS):
            op.drop_column(table, field)
