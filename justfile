api:
    cd backend && uv run --locked flask --app patient_tracking run

web: (install-npm "frontend")
    npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort

codegen: (install-npm "frontend")
    cd backend && uv run --locked flask --app patient_tracking openapi --indent 2 --output openapi.json
    npm --prefix frontend run codegen

migrate:
    cd backend && uv run --locked --env-file .env alembic upgrade head

test-system: (install-npm "tests/system")
    PLAYWRIGHT_SKIP_BROWSER_GC=1 npm --prefix tests/system run install-browser
    npm --prefix tests/system test

[private]
install-npm directory:
    npm --prefix {{directory}} ci --prefer-offline --no-audit
