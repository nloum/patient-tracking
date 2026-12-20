# Source this from the root of a disposable checkout or staged snapshot.
start_system_postgres() {
  export CLINICAL_TIMEZONE=America/Chicago
  export COMPOSE_PROJECT_NAME="patient-tracking-test-$RANDOM-$$"
  export POSTGRES_PORT=""
  local password address
  just infra --detach --wait
  password=$(sed -n 's/^POSTGRES_PASSWORD=//p' backend/.env)
  address=$(docker compose port postgres 5432)
  export DATABASE_URL="postgresql+psycopg://patient_tracking:$password@$address/patient_tracking"
  just migrate populate
  start_system_openai
}

start_system_openai() {
  local address_file
  address_file=$(mktemp)
  node tests/system/openai-stub.mjs > "$address_file" &
  system_openai_pid=$!
  for ((attempt = 0; attempt < 50; attempt++)); do
    if [[ -s "$address_file" ]]; then
      OPENAI_BASE_URL=$(cat "$address_file")
      rm -f "$address_file"
      export OPENAI_BASE_URL
      export OPENAI_API_KEY=system-test-placeholder
      export OPENAI_SUMMARY_MODEL=system-test-model
      return
    fi
    if ! kill -0 "$system_openai_pid" 2>/dev/null; then break; fi
    sleep 0.1
  done
  rm -f "$address_file"
  echo "Could not start the local OpenAI test stub." >&2
  return 1
}

stop_system_postgres() {
  if [[ -n ${system_openai_pid:-} ]]; then
    kill "$system_openai_pid" 2>/dev/null || true
    wait "$system_openai_pid" 2>/dev/null || true
  fi
  if [[ -n ${COMPOSE_PROJECT_NAME:-} ]]; then
    docker compose down --volumes
  fi
}
