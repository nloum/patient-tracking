api:
    cd backend && uv run --locked flask --app patient_tracking run

web:
    npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort

codegen:
    cd backend && uv run --locked flask --app patient_tracking openapi --indent 2 --output openapi.json
    npm --prefix frontend run codegen

migrate:
    cd backend && uv run --locked --env-file .env alembic upgrade head
