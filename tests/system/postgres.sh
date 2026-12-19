# Source this from the root of a disposable checkout or staged snapshot.
start_system_postgres() {
  export COMPOSE_PROJECT_NAME="patient-tracking-test-$RANDOM-$$"
  export POSTGRES_PORT=""
  local password address
  just infra --detach --wait
  password=$(sed -n 's/^POSTGRES_PASSWORD=//p' backend/.env)
  address=$(docker compose port postgres 5432)
  export DATABASE_URL="postgresql+psycopg://patient_tracking:$password@$address/patient_tracking"
  just migrate populate
}

stop_system_postgres() {
  if [[ -n ${COMPOSE_PROJECT_NAME:-} ]]; then
    docker compose down --volumes
  fi
}
