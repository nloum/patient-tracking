import os

from alembic import context
from alembic.util import CommandError
from sqlalchemy import create_engine, pool

from patient_tracking.persistence.patients import Base


def run_migrations_offline() -> None:
    context.configure(dialect_name="postgresql", target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise CommandError(
            "DATABASE_URL is missing. Copy backend/.env.example to backend/.env, "
            "set the PostgreSQL connection URL, then retry with npm run migrate."
        )

    engine = create_engine(database_url, poolclass=pool.NullPool)
    try:
        with engine.connect() as connection:
            context.configure(connection=connection, target_metadata=Base.metadata)
            with context.begin_transaction():
                context.run_migrations()
    finally:
        engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
