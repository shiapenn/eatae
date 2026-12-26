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
if [[ ! "$DATABASE_URL" =~ ^postgres(ql)?://([^@]+@)?(localhost|127\.0\.0\.1)(:[0-9]+)?/[a-zA-Z0-9_]*_test(\?.*)?$ ]]; then
  echo "Refusing database: DATABASE_URL host must be localhost/127.0.0.1 and database name must end in _test"; exit 2
fi
bash scripts/db-tests/replay.sh
bun run scripts/db-tests/seed.ts > /tmp/eatae-seed.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f /tmp/eatae-seed.sql >/dev/null
# Apply rollback temporarily so the pre-cutover legacy suites test pre-cutover behaviour, then re-apply 0041.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f drizzle/archive/unapplied/p2_wp05_rollback.sql >/dev/null
# The suite runs in one transaction that is rolled back, so it can be re-run safely.
for suite in launch-path lifecycle payment-retention billing-settings refund-eligibility export-credit export-cleanup-code subscription-entitlement subscription-refunds billing-rate-limit email-status recovery-flight menu-pass-refund payment-neutral-tables payment-safety-triggers payment-core-functions payment-apply-ref payment-refunds-accounting subscription-scheduled-changes replay-events payment-operational-functions sync-catalog profiles-update-grants; do
  if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f "scripts/db-tests/$suite.sql" >"/tmp/eatae-$suite.out" 2>&1; then
    grep -oE "PASS: .*" "/tmp/eatae-$suite.out"; echo "$suite database suite passed ($(grep -c 'PASS:' "/tmp/eatae-$suite.out") checks)"
  else
    grep -oE "(PASS|FAIL): .*|ERROR: .*" "/tmp/eatae-$suite.out"; echo "$suite database suite FAILED"; exit 1
  fi
done

# Verify seed application and idempotency on top of the replayed schema
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f supabase/seeds/01_payment_foundation.sql >/dev/null
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f supabase/seeds/01_payment_foundation.sql >/dev/null
echo "Applied supabase/seeds/01_payment_foundation.sql (idempotent 2x)"

# Re-apply 0041 cutover migration, run its safeguard suite, then verify rollback.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f drizzle/archive/drizzle-migrations/0041_p2_wp05_payment_cutover.sql >/dev/null
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f scripts/db-tests/payment-cutover.sql >"/tmp/eatae-payment-cutover.out" 2>&1; then
  grep -oE "PASS: .*" "/tmp/eatae-payment-cutover.out"; echo "payment-cutover database suite passed ($(grep -c 'PASS:' "/tmp/eatae-payment-cutover.out") checks)"
else
  grep -oE "(PASS|FAIL): .*|ERROR: .*" "/tmp/eatae-payment-cutover.out"; echo "payment-cutover database suite FAILED"; exit 1
fi
bash scripts/db-tests/concurrent-subscription-events.sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f drizzle/archive/unapplied/p2_wp05_rollback.sql >/dev/null
echo "Verified drizzle/archive/unapplied/p2_wp05_rollback.sql replays cleanly"
