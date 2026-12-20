# Patient Tracking

A Flask API and React web app for managing patient records. Use synthetic data in development and tests.

Install Python 3.12 or later, uv, Node.js 24, npm, just, and Docker with the Compose plugin. Run the commands below from the repository root. Each `just` shortcut installs its locked dependencies as part of the command.

## Run the full stack with Docker

Start Docker, then run:

```sh
just setup-local-env
docker compose up --build --wait
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) for the React app. The
Flask API is available on port 5000. Compose waits for PostgreSQL, applies
database migrations, and starts the Vite development server with an API proxy.
Set `WEB_PORT` or `API_PORT` if those host ports are in use. Run
`docker compose stop` to stop the stack while keeping the database data.

## Run PostgreSQL with the API and web app on the host

Run `just infra` to start PostgreSQL alone. `just dev` is an alias for it.

`just setup-local-env` creates an ignored `backend/.env` with a randomly
generated local database password and owner-only permissions. If you prefer
to configure it by hand, copy `backend/.env.example` to `backend/.env` and
replace both occurrences of `replace_me` with the same URL-safe password.
If you already have a PostgreSQL volume, use the password it was initialized
with.

Compose listens on `127.0.0.1:5432` and stores PostgreSQL data in a named
volume. Run `just infra -d --wait` to start it in the background and
`docker compose stop postgres` to stop it while keeping its data. If port 5432 is in
use, set `POSTGRES_PORT` when starting Compose. The setup command uses that
port when creating `backend/.env`. If the file already exists, update the port
in `DATABASE_URL` yourself.

Once PostgreSQL is healthy, run `just migrate` to apply the schema and
`just populate` to add 100 patients with Faker-generated names and birth
dates. The command records a creation event for each patient. Re-running it
keeps the existing demo patients without adding duplicates. The seeder lives in
`backend/devtools` for local development and system tests. Backend deployments
should copy `patient_tracking`, `migrations`, `alembic.ini`, `pyproject.toml`,
and `uv.lock` from `backend` and install dependencies with `uv sync --locked
--no-dev`.

## Run the API

```sh
uv --directory backend sync --locked
(cd backend && uv run --locked --env-file .env flask --app patient_tracking run)
```

Or you can run `just api`.

## List patients

```sh
curl -fsS 'http://127.0.0.1:5000/api/patients?page_size=10'
```

The response contains `patients` (each has `id`, `given_names`, `family_name`,
`birth_date`, `age`, `last_visit`, and `status`) and `next_cursor`. Pass the
returned value as `cursor` on the next request.
Patients are ordered by ascending UUID. When another page exists,
`next_cursor` is the last UUID in the current page, and the next page starts
strictly after it. A null cursor marks the final page. Page sizes range from
1 to 100 and default to 25.

`GET /api/patients/{id}` also returns `blood_type`, `allergies`, `conditions`,
`contact_info`, and `address`. Send `birth_date` and at least one of
`given_names` or `family_name` on create or replace, with any of these profile
fields. The web app combines the components for display. Sorting by name orders
patients by family name and then by given names. The API calculates `age` in
completed years from `birth_date`. An unspecified `status` is an empty string,
allergies and conditions default to empty lists, and other missing profile
fields default to null. A PUT replaces the full profile.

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

With PostgreSQL running and `backend/.env` configured, run:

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

The hook checks the staged snapshot in a temporary directory. It verifies lint, formatting, and generated API files, builds the frontend, then runs the HTTP and Chromium system tests. It needs Bash, curl, and the tools listed above. It starts an isolated PostgreSQL database and picks temporary local ports for PostgreSQL and both servers. On Linux, install Chromium's system dependencies with `npm ci --prefix tests/system` followed by `npm --prefix tests/system run install-browser -- --with-deps`.

Run `.githooks/pre-commit` to check staged changes without committing. GitHub Actions runs for pushes to main and pull requests targeting main, and can also be started manually.

## Run system tests

Start PostgreSQL, apply migrations, and populate a fresh test or development database as described above. Start the API and web app in separate terminals. Then run:

```sh
npm --prefix tests/system ci --prefer-offline --no-audit
PLAYWRIGHT_SKIP_BROWSER_GC=1 npm --prefix tests/system run install-browser
npm --prefix tests/system test
```

Or you can run `just test-system`. Set `SYSTEM_BASE_URL` to target another running implementation that serves the UI and API on the same origin.

See the [developer environment notes](docs/developers/developer-environment.md) for generated-client conflicts, creating migration revisions, and the system-test adapters.

## Demo data and clinical dates

This demo has no authentication. Use synthetic patients only. Opening a chart
can send its note text to OpenAI for summarization.

Set `CLINICAL_TIMEZONE` in `backend/.env` to an IANA name such as
`America/Chicago` and restart the API. The default is UTC. This setting
controls age, date validation, displayed note times and summary dates.
Enter notes in the browser's local time. The API stores instants and the
chart displays them in the configured clinical timezone.
