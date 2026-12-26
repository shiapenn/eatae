#!/usr/bin/env bash
# End-to-end WP1 local database acceptance check:
#   1. Resets empty local Supabase DB twice (proving idempotent baseline + seed)
#   2. Runs standalone idempotent config loader + R10 assertions
#   3. Runs role isolation & R1/R4/R5/R9/R10 verification suite
#   4. Optionally diffs live DB against derived/schema.sql if path provided
set -euo pipefail

cd "$(dirname "$0")/../.."

DATABASE_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
SCHEMA_SQL="${1:-}"

echo "==> [1/4] supabase db reset (pass 1)"
supabase db reset

echo "==> [2/4] supabase db reset (pass 2 — verifying repeatability)"
supabase db reset

echo "==> [3/4] Standalone config loader & R10 sandbox checks"
bash scripts/db/load-config.sh

echo "==> [4/4] Role isolation & R1/R4/R5/R9/R10 SQL verification suite"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/verify-roles.sql

if [[ -n "$SCHEMA_SQL" ]]; then
  echo "==> [Extra] Schema parity diff against $SCHEMA_SQL"
  python3 scripts/db/diff-schema.py "$SCHEMA_SQL" "$DATABASE_URL"
fi

echo "ALL WP1 DATABASE ACCEPTANCE CHECKS PASSED"
