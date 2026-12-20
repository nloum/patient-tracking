#!/usr/bin/env bash
set -euo pipefail

export COMPOSE_PROJECT_NAME="patient-tracking-compose-test-$RANDOM-$$"
export POSTGRES_PORT="" API_PORT="" WEB_PORT=""

trap 'docker compose down --volumes' EXIT

just infra --detach --wait
services=$(docker compose ps --status running --services)
if [[ "$services" != postgres ]]; then
  echo "Expected just infra to start only postgres, got: $services" >&2
  exit 1
fi

docker compose up --build --wait --wait-timeout 120
api_url="http://$(docker compose port backend 5000)"
web_url="http://$(docker compose port frontend 5173)"

curl --fail --silent --show-error "$api_url/api/v1/health" | python3 -c '
import json, sys
assert json.load(sys.stdin) == {"status": "ok"}
'
curl --fail --silent --show-error --retry 15 --retry-delay 1 \
  --retry-connrefused "$web_url/" | python3 -c '
import sys
assert "Patient Tracking" in sys.stdin.read()
'
curl --fail --silent --show-error "$web_url/api/patients" | python3 -c '
import json, sys
assert json.load(sys.stdin)["patients"] == []
'
