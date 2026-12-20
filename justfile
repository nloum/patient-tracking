api:
    cd backend && uv run --locked --env-file .env flask --app patient_tracking run

alias dev := infra

infra *compose_args: setup-local-env
    docker compose up {{compose_args}} postgres

setup-local-env:
    python3 backend/setup_local_env.py

web: (install-npm "frontend")
    npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort

codegen: (install-npm "frontend")
    cd backend && uv run --locked flask --app patient_tracking openapi --indent 2 --output openapi.json
    npm --prefix frontend run codegen

migrate:
    cd backend && uv run --locked --env-file .env alembic upgrade head

populate:
    cd backend && uv run --locked --env-file .env python -m devtools.seed_synthetic_patients

test-system: (install-npm "tests/system")
    PLAYWRIGHT_SKIP_BROWSER_GC=1 npm --prefix tests/system run install-browser
    npm --prefix tests/system test

lint: (install-npm "frontend")
    uv --directory backend run --locked ruff check .
    frontend/node_modules/.bin/biome lint --error-on-warnings .

format: (install-npm "frontend")
    uv --directory backend run --locked ruff format .
    frontend/node_modules/.bin/biome format --write .

check: (install-npm "frontend")
    uv --directory backend run --locked ruff check .
    uv --directory backend run --locked ruff format --check .
    frontend/node_modules/.bin/biome ci --error-on-warnings .

[private]
install-npm directory:
    npm --prefix {{directory}} ci --prefer-offline --no-audit
