# Patient Tracking

A Flask API and React web app for managing patient records. Use synthetic data in development and tests.

Install Python 3.12 or later, uv, Node.js 24, npm, and just. Run the commands below from the repository root. Each `just` shortcut installs its locked dependencies as part of the command.

## Run the API

```sh
uv --directory backend sync --locked
(cd backend && uv run --locked flask --app patient_tracking run)
```

Or you can run `just api`.

## Run the web app

With the API running, open another terminal and run:

```sh
npm --prefix frontend ci --prefer-offline --no-audit
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Or you can run `just web`. Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The page should show **API is online**.

## Regenerate the API client

Run this after changing the HTTP contract. The scaffold already includes the generated client.

```sh
npm --prefix frontend ci --prefer-offline --no-audit
uv --directory backend sync --locked
(cd backend && uv run --locked flask --app patient_tracking openapi --indent 2 --output openapi.json)
npm --prefix frontend run codegen
```

Or you can run `just codegen`. Flask-OpenAPI exports the spec without a running server or database. With the locked dependencies cached locally, the whole command can run offline. Commit the spec and client together with contract changes.

To type-check and build the frontend after installing its dependencies, run `npm --prefix frontend run build`.

## Apply database migrations

Copy `backend/.env.example` to `backend/.env`. Set `DATABASE_URL` to the connection URL for your PostgreSQL database, then run:

```sh
uv --directory backend sync --locked
(cd backend && uv run --locked --env-file .env alembic upgrade head)
```

Or you can run `just migrate`.

## Lint and format

- Run `just lint` to lint Python, frontend, and system-test sources.
- Run `just format` to apply Ruff and Biome formatting.
- Run `just check` to verify linting and formatting without rewriting source files. The pre-commit hook runs the same check. Use `just format` for formatting failures and follow the tool diagnostics for lint failures.

Regenerate the OpenAPI spec and client with `just codegen`.

## Enable pre-commit checks

Run this once per clone from the repository root:

```sh
git config --local core.hooksPath .githooks
```

The hook checks the staged snapshot in a temporary directory. It verifies lint, formatting, and generated API files, builds the frontend, then runs the HTTP and Chromium system tests. It needs Bash, curl, and the tools listed above. It picks temporary local ports for both servers. On Linux, install Chromium's system dependencies with `npm ci --prefix tests/system` followed by `npm --prefix tests/system run install-browser -- --with-deps`.

Run `.githooks/pre-commit` to check staged changes without committing. GitHub Actions runs only when started manually.

## Run system tests

Start the API and web app in separate terminals as described above. Then run:

```sh
npm --prefix tests/system ci --prefer-offline --no-audit
PLAYWRIGHT_SKIP_BROWSER_GC=1 npm --prefix tests/system run install-browser
npm --prefix tests/system test
```

Or you can run `just test-system`. Set `SYSTEM_BASE_URL` to target another running implementation that serves the UI and API on the same origin.

See the [developer environment notes](docs/developers/developer-environment.md) for generated-client conflicts, creating migration revisions, and the system-test adapters.
