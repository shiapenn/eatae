#!/usr/bin/env bash
# Idempotent, sandbox-enforced configuration loader (WP1 / R10).
# Applies supabase/seed.sql to DATABASE_URL (default: local Supabase Postgres)
# and verifies R10 sandbox invariants. Refuses the old Lovable project.
set -euo pipefail

cd "$(dirname "$0")/../.."

DATABASE_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

case "$DATABASE_URL" in
  *yityvtolpcpbmxqnddan*)
    echo "REFUSING: will never connect to old Lovable project yityvtolpcpbmxqnddan" >&2
    exit 2
    ;;
esac

SEED_FILE="${1:-supabase/seed.sql}"
if [[ ! -f "$SEED_FILE" ]]; then
  echo "Missing seed file: $SEED_FILE" >&2
  exit 1
fi

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -f "$SEED_FILE"

# Verify R10 sandbox invariants and expected configuration counts
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -X <<'SQL'
DO $$
DECLARE
  v_live_providers integer;
  v_live_prices integer;
  v_sandbox_prices integer;
  v_settings integer;
  v_old_updated_by integer;
  v_options integer;
  v_policy_rows integer;
BEGIN
  SELECT count(*) INTO v_live_providers FROM public.payment_providers WHERE mode <> 'sandbox';
  IF v_live_providers <> 0 THEN
    RAISE EXCEPTION 'R10 VIOLATION: % payment_providers rows are not in sandbox mode', v_live_providers;
  END IF;

  SELECT count(*) INTO v_live_prices FROM public.catalog_prices WHERE livemode = true;
  IF v_live_prices <> 0 THEN
    RAISE EXCEPTION 'R10 VIOLATION: % catalog_prices rows have livemode = true', v_live_prices;
  END IF;

  SELECT count(*) INTO v_sandbox_prices FROM public.catalog_prices WHERE livemode = false;
  IF v_sandbox_prices <> 10 THEN
    RAISE EXCEPTION 'Expected 10 sandbox catalog_prices rows, got %', v_sandbox_prices;
  END IF;

  SELECT count(*) INTO v_settings FROM public.app_settings;
  IF v_settings < 150 THEN
    RAISE EXCEPTION 'Expected at least 150 app_settings rows, got %', v_settings;
  END IF;

  SELECT count(*) INTO v_old_updated_by
    FROM public.app_settings
   WHERE updated_by = '1fedf302-d94a-4c23-b005-c7a38dbb97b6'::uuid;
  IF v_old_updated_by <> 0 THEN
    RAISE EXCEPTION 'Found % app_settings rows still referencing old Lovable user UUID', v_old_updated_by;
  END IF;

  SELECT count(*) INTO v_options FROM public.option_catalog;
  IF v_options <> 97 THEN
    RAISE EXCEPTION 'Expected 97 option_catalog rows, got %', v_options;
  END IF;

  SELECT count(*) INTO v_policy_rows FROM public.option_policy_current;
  IF v_policy_rows <> 1 THEN
    RAISE EXCEPTION 'Expected 1 row in option_policy_current, got %', v_policy_rows;
  END IF;

  RAISE NOTICE 'PASS: config loaded & R10 sandbox invariants verified (settings=%, options=%, sandbox_prices=%, live_prices=0, live_providers=0)',
    v_settings, v_options, v_sandbox_prices;
END $$;
SQL
