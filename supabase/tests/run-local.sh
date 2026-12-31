#!/usr/bin/env bash
# Kör migreringen och SQL-testerna mot en tillfällig Postgres 16 i Docker (inte mot Supabase-projektet).
# Skapar rollerna anon/authenticated som Supabase har, så att rättigheterna testas på samma sätt.
#   bash supabase/tests/run-local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
name="nm-sqltest-$$"
docker run -d --rm --name "$name" -e POSTGRES_PASSWORD=test -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16 >/dev/null
trap 'docker stop "$name" >/dev/null' EXIT
for _ in $(seq 1 60); do
  docker exec "$name" pg_isready -U postgres -q && break
  sleep 0.5
done
sleep 1
psql() { docker exec -i "$name" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
psql -c "create role anon nologin; create role authenticated nologin;"
for f in supabase/migrations/*.sql; do psql < "$f"; done
psql < supabase/tests/rls-smoke.sql
psql < supabase/tests/flow.sql
npx tsx supabase/tests/vote-parity.ts | psql
psql < supabase/tests/vote-deadline.sql
psql < supabase/tests/final-vote.sql
psql < supabase/tests/bots.sql
psql < supabase/tests/rejoin-pause.sql
psql < supabase/tests/selfies-reveal.sql
bash supabase/tests/concurrent-votes.sh "$name"
echo "SQL-testerna gick igenom."
