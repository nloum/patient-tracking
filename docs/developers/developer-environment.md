# Developer environment

Install Python 3.12 or later, uv, Node.js 24, npm, and just. From the repository root, install the locked dependencies.

```sh
uv --directory backend sync --locked
npm ci --prefix frontend
```

Run `just api` and `just web` in separate terminals. Open http://127.0.0.1:5173. The health endpoint checks whether the API responds.

## Verify and regenerate

```sh
just codegen
npm --prefix frontend run build
```

`just codegen` uses Flask-OpenAPI's static OpenAPI export and generates the TypeScript client from that file. After dependency installation, generation runs offline with no server or database. Commit the spec and generated client together with contract changes.

If generated client files conflict during a merge, resolve them to either side, run `just codegen`, then commit the result. If your development environment is incomplete, install the locked dependencies above before regenerating.

## Database migrations

Point Alembic at a PostgreSQL database you already have access to. Copy
`backend/.env.example` to `backend/.env` and set `DATABASE_URL` with the
database connection details. Run `just migrate` from the repository root.

Alembic is initialized with empty SQLAlchemy metadata. When adding the first
persistence models, import them in the Alembic environment so their tables
register on `Base.metadata`. Generate and review the first revision from
the `backend` directory.

```sh
uv run --locked --env-file .env alembic revision --autogenerate -m "Create initial tables"
```
