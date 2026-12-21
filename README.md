# Patient Tracking

This git repository contains Patient Tracking, a web application that tracks patient general information (name, birth date, etc.), clinical information (allergies, blood type, etc.) and timestamped notes.

Caveats:

- There is no authentication or authorization.
- The information handled by this app is HIPAA-restricted. Fake data is put into the app for development purposes.
- Patient information is sent to OpenAI for processing. Do not put real patient data into this app unless/until you have a BAA with OpenAI.
- Patient information is stored in a PostgreSQL database. Do not put real patient data into this app unless/until you have a BAA with your cloud provider.

## Pre-requisites

Before running or working on this application, install the following software on your machine:

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) or Docker Engine with the Compose plugin. On Windows, use Docker Desktop in Linux container mode.
- [uv](https://docs.astral.sh/uv/getting-started/installation/) to provide Python and manage backend dependencies when running the API or developer checks on your machine
- [Node.js 24](https://nodejs.org/en) and npm for running developer commands, creating `backend/.env`, and building and serving the React TypeScript frontend

## How to run

Start Docker and run the commands below from the repository root. Before running the application with either method, run `npm run setup-local-env`. This creates `backend/.env` with a randomly generated database password. You can also configure these optional settings in `backend/.env`:

- `OPENAI_API_KEY`: Set this to your OpenAI API key to enable AI-generated summaries of patient information.
- `CLINICAL_TIMEZONE`: Defaults to Eastern Time (`America/New_York`). Set this to another IANA timezone name to override it. This controls age calculations, date validation, displayed note times, and summary dates. Restart the API after changing it.

Enter notes in the browser's local time. The API stores instants and the chart displays them in the configured clinical timezone.

To run the entire application in Docker, run `docker compose up --build --wait`.

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) for the React app once this is running.

Alternatively, run PostgreSQL in Docker and the API and web app on your machine:

```sh
npm run infra -- --detach --wait
npm run migrate
npm run populate
```

These commands start PostgreSQL on port 5432, create the database schema, and add 100 synthetic patient records.

Run `npm run api` and `npm run web` in separate terminals. The API listens on port 5000, and the web app is at [http://127.0.0.1:5173](http://127.0.0.1:5173).

If you need a different PostgreSQL port, set `POSTGRES_PORT` both when creating `backend/.env` and when starting `infra`. If the file already exists, update the port in its `DATABASE_URL` yourself.

## Development Tooling

### Regenerate the API client

Run this after changing the HTTP contract. The scaffold already includes the generated client.

```
npm run codegen
```

Flask-OpenAPI exports the spec without a running server or database. With the locked dependencies cached locally, the whole command can run offline. Commit the spec and client together with contract changes.

To install the frontend dependencies, type-check, and build:

```sh
npm ci --prefix frontend
npm --prefix frontend run build
```

### Apply database migrations

With PostgreSQL running and `backend/.env` configured, run:

```sh
npm run migrate
```

### Lint and format

- Run `npm run lint` to lint Python, frontend, and system-test sources.
- Run `npm run format` to apply Ruff and Biome formatting.
- Run `npm run check` to verify linting and formatting without rewriting source files. The pre-commit hook runs the same check. Use `npm run format` for formatting failures and follow the tool diagnostics for lint failures.

Regenerate the OpenAPI spec and client with `npm run codegen`.

### Enable pre-commit checks

Run this once per clone from the repository root:

```sh
git config --local core.hooksPath .githooks
```

The hook checks the staged snapshot in a temporary directory. It verifies lint, formatting, and generated API files, builds the frontend, then runs the HTTP and Chromium system tests. On Windows, use Git for Windows to run the hook.

Run `npm run pre-commit` to check staged changes without committing. GitHub Actions verifies the build and developer tooling on Linux, macOS, and Windows, and runs the Docker-backed tests on Linux.

### Run system tests

Start Docker. On Linux, first install Chromium's system dependencies:

```sh
npm ci --prefix tests/system
npm --prefix tests/system run install-browser -- --with-deps
```

Then run:

```sh
npm run test-system
```

The runner starts an isolated PostgreSQL database, seeds synthetic patients, and runs the API, web app, and a local OpenAI stub on temporary ports. It cleans up when the tests finish.

To test your own stack instead, use a fresh database seeded with `npm run populate` and keep the default `CLINICAL_TIMEZONE`. Start the stub with `node tests/system/openai-stub.mjs` and set these values in `backend/.env` before starting or restarting the API:

```dotenv
OPENAI_BASE_URL=STUB_URL
OPENAI_API_KEY=system-test-placeholder
OPENAI_SUMMARY_MODEL=system-test-model
```

Replace `STUB_URL` with the printed URL, including `/v1`. In the environment of `npm run test-system`, set `SYSTEM_BASE_URL` to the origin serving the UI and API and set `OPENAI_BASE_URL` to the same stub URL.

See the [developer environment notes](docs/developers/developer-environment.md) for generated-client conflicts, creating migration revisions, and the system-test adapters.
