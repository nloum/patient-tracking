FROM ghcr.io/astral-sh/uv:0.13.1 AS uv

FROM python:3.12-slim
WORKDIR /app
COPY --from=uv /uv /usr/local/bin/uv
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev
COPY alembic.ini ./
COPY migrations/ migrations/
COPY patient_tracking/ patient_tracking/
ENV PATH="/app/.venv/bin:$PATH"
EXPOSE 5000
CMD ["flask", "--app", "patient_tracking", "run", "--host", "0.0.0.0"]
