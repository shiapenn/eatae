#!/usr/bin/env bash
# Privileged database safeguards without touching the hosted database.
#
# ## Modification Guide
# - Replays every repository migration into a DISPOSABLE Postgres at $DATABASE_URL,
#   seeds settings from the repository seed file, then runs the launch-path suite.
# - Proof chain: CI asserts these definitions equal the repository; the deployed-definition
#   parity check asserts the hosted functions equal the repository. No hosted grant is widened.
# - Never point DATABASE_URL at the hosted database: the suite creates and deletes users.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${DATABASE_URL:?DATABASE_URL must point at a disposable Postgres}"
case "$DATABASE_URL" in *supabase.co*|*pooler.supabase*) echo "Refusing hosted database"; exit 2;; esac
bash scripts/db-tests/replay.sh
bun run scripts/db-tests/seed.ts > /tmp/eatae-seed.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f /tmp/eatae-seed.sql >/dev/null
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f scripts/db-tests/launch-path.sql 2>&1 | grep -E "PASS|FAIL|ERROR" || true
# Re-run strictly so any failure fails the job.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f scripts/db-tests/launch-path.sql >/dev/null 2>&1 \
  || { echo "Launch-path database suite FAILED"; exit 1; }
echo "Launch-path database suite passed"
