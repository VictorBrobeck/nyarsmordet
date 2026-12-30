#!/usr/bin/env bash
# Victors testspel 1: 12 spelare röstar SAMTIDIGT (12 parallella anslutningar). Alla 12 ska räknas.
# Anropas av run-local.sh med containerns namn: bash supabase/tests/concurrent-votes.sh <container>
set -euo pipefail
name="$1"
psql() { docker exec -i "$name" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
psql < supabase/tests/concurrent-votes-setup.sql
target=$(psql -tA -c "select v->>'playerId' from t_conc where k='p01'")
for t in $(psql -tA -c "select v->>'playerToken' from t_conc order by k"); do
  psql -c "set role anon; select public.nm_vote('$t', '{\"action\":\"detain\",\"target\":\"$target\"}')" >/dev/null &
done
wait
voted=$(psql -tA -c "set role anon; select public.nm_get_state((select v->>'playerToken' from t_conc where k='host'))->'vote'->>'voted'")
psql -c "drop table public.t_conc"
if [ "$voted" != "12" ]; then echo "FAIL: $voted av 12 röster räknades"; exit 1; fi
echo "OK: 12 samtidiga röster gav 12 räknade"
