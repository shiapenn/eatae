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
# The suite runs in one transaction that is rolled back, so it can be re-run safely.
for suite in launch-path lifecycle payment-retention billing-settings refund-eligibility export-credit export-cleanup-code subscription-entitlement subscription-refunds billing-rate-limit email-status recovery-flight menu-pass-refund payment-neutral-tables payment-safety-triggers payment-core-functions payment-operational-functions; do
  if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f "scripts/db-tests/$suite.sql" >"/tmp/eatae-$suite.out" 2>&1; then
    grep -oE "PASS: .*" "/tmp/eatae-$suite.out"; echo "$suite database suite passed ($(grep -c 'PASS:' "/tmp/eatae-$suite.out") checks)"
  else
    grep -oE "(PASS|FAIL): .*|ERROR: .*" "/tmp/eatae-$suite.out"; echo "$suite database suite FAILED"; exit 1
  fi
done
