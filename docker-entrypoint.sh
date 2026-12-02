#!/bin/sh
set -e

if [ -z "$DATABASE_URL" ]; then
  echo "ERROR: DATABASE_URL not set"
  exit 1
fi

get_host() {
  echo "$DATABASE_URL" | sed -E 's#.*@([^:/?]+).*#\1#'
}

HOST=$(get_host)
PG_PORT=5432

echo "Waiting for Postgres at $HOST:$PG_PORT ..."

TRIES=0
MAX_TRIES=30
until nc -z "$HOST" "$PG_PORT" >/dev/null 2>&1; do
  TRIES=$((TRIES+1))
  if [ $TRIES -ge $MAX_TRIES ]; then
    echo "Postgres did not become available in time."
    exit 1
  fi
  sleep 2
done

echo "Postgres is available."

# ✅ Only run migration if explicitly allowed
if [ "$RUN_MIGRATIONS" = "true" ]; then
  echo "Running prisma migrate deploy..."
  npx prisma migrate deploy
else
  echo "Skipping prisma migrate deploy (RUN_MIGRATIONS != true)"
fi

exec "$@"