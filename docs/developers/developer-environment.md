# Developer environment

See the [project README](../../README.md) for dependency setup and commands.

## Generated client merge conflicts

If generated client files conflict during a merge, resolve the generated files to either side, run `just codegen`, then commit the result. See the README for the tools and commands needed on a fresh checkout.

## Database migrations

Alembic is initialized with empty SQLAlchemy metadata. When adding the first
persistence models, import them in the Alembic environment so their tables
register on `Base.metadata`. Generate and review the first revision from
the `backend` directory.

```sh
uv run --locked --env-file .env alembic revision --autogenerate -m "Create initial tables"
```

## System test adapters

Scenarios interact through the adapters in `tests/system/surfaces.ts`. The
suite depends on the app's public behavior and can run without the application
source tree.
