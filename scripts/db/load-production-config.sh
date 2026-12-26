#!/usr/bin/env bash
# Idempotent, live-mode PRODUCTION configuration loader (WP7c / B1).
# Applies supabase/seed.production.sql to DATABASE_URL (or --db-url) and
# verifies all production invariants + resolve_checkout_route() behavior.
#
# Safety guards:
#   - Refuses retired Lovable project ref (`yityvtolpcpbmxqnddan`) & Lovable domains.
#   - Refuses both staging project refs (`vpqgwqbkdxaqtqpewcvf` and `ozvezgyihzpfzalzpyho`).
#   - Refuses any non-local DB URL unless `--confirm-production` is passed.
#   - Requires explicit DATABASE_URL or --db-url (never defaults to local dev DB).
#   - Never prints database passwords or secret tokens.
#
# Usage:
#   DATABASE_URL="postgresql://..." ./scripts/db/load-production-config.sh \
#     [--db-url <postgres-url>] \
#     [--seed-file supabase/seed.production.sql] \
#     [--confirm-production] \
#     [--dry-run]

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

readonly LEGACY_LOVABLE_REF="yityvtolpcpbmxqnddan"
readonly LEGACY_STAGING_PROJECT_REF="vpqgwqbkdxaqtqpewcvf"
readonly NEW_STAGING_PROJECT_REF="ozvezgyihzpfzalzpyho"

usage() {
  cat <<'EOF'
Usage: load-production-config.sh [options]

Options:
  --db-url <url>        Target Postgres connection URL (or DATABASE_URL env var);
                        required; non-local URLs require --confirm-production
  --seed-file <path>    Production seed SQL file (default: supabase/seed.production.sql)
  --confirm-production  Required when targeting any non-local (non-localhost/127.0.0.1) DB URL
  --dry-run             Validate safety checks and print planned actions without connecting
  -h, --help            Show this help message
EOF
}

to_lower() {
  printf '%s' "$1" | tr '[:upper:]' '[:lower:]'
}

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

redact_url_credentials() {
  printf '%s' "$1" | sed -E 's#(://[^:/@]+):.*@#\1:[REDACTED]@#g'
}

DB_URL="${DATABASE_URL:-}"
SEED_FILE="${REPO_ROOT}/supabase/seed.production.sql"
CONFIRM_PRODUCTION="0"
DRY_RUN="0"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --db-url)
      [ "$#" -ge 2 ] || die "--db-url requires a value"
      DB_URL="$2"
      shift 2
      ;;
    --seed-file)
      [ "$#" -ge 2 ] || die "--seed-file requires a value"
      SEED_FILE="$2"
      shift 2
      ;;
    --confirm-production)
      CONFIRM_PRODUCTION="1"
      shift
      ;;
    --dry-run)
      DRY_RUN="1"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      die "Unknown argument: $1 (use --help for usage)"
      ;;
  esac
done

if [ -z "$DB_URL" ]; then
  die "--db-url (or DATABASE_URL) is required; refusing to default to local dev database."
fi

case "$DB_URL" in
  *$'\n'*|*$'\r'*|*$'\t'*)
    die "Invalid DATABASE_URL: control characters (newline, carriage return, tab) are not allowed."
    ;;
esac

case "$DB_URL" in
  postgres://*|postgresql://*) ;;
  *)
    die "Invalid DATABASE_URL: must start with postgres:// or postgresql://"
    ;;
esac

DB_URL_LOWER="$(to_lower "$DB_URL")"

case "$DB_URL_LOWER" in
  *"${LEGACY_LOVABLE_REF}"*)
    die "Refusing DATABASE_URL: will never connect to retired Lovable project ${LEGACY_LOVABLE_REF}."
    ;;
  *"${LEGACY_STAGING_PROJECT_REF}"*)
    die "Refusing DATABASE_URL: will never apply production live-mode seed to staging project ${LEGACY_STAGING_PROJECT_REF}."
    ;;
  *"${NEW_STAGING_PROJECT_REF}"*)
    die "Refusing DATABASE_URL: will never apply production live-mode seed to staging project ${NEW_STAGING_PROJECT_REF}."
    ;;
  *"ibuildeatae.lovable.app"*|*"lovable.app"*|*"lovableproject.com"*)
    die "Refusing DATABASE_URL: contains retired Lovable domain."
    ;;
esac

# Determine whether DB_URL targets localhost / 127.0.0.1 (handling passwords containing '@')
IS_LOCAL="0"
DB_REST="${DB_URL_LOWER#*://}"
if [[ "$DB_REST" == */* ]]; then
  DB_AUTH="${DB_REST%%/*}"
  DB_PATH="${DB_REST#*/}"
  DB_HOSTPORT="${DB_AUTH##*@}"
  DB_HOST="${DB_HOSTPORT%%:*}"
  if [ -n "$DB_PATH" ] && { [ "$DB_HOST" = "localhost" ] || [ "$DB_HOST" = "127.0.0.1" ]; }; then
    IS_LOCAL="1"
  fi
fi

if [ "$IS_LOCAL" != "1" ] && [ "$CONFIRM_PRODUCTION" != "1" ]; then
  die "Refusing non-local DATABASE_URL without --confirm-production (this loads LIVE Paddle payment config)."
fi

if [ ! -f "$SEED_FILE" ]; then
  die "Missing production seed file: ${SEED_FILE}"
fi

REDACTED_DB_URL="$(redact_url_credentials "$DB_URL")"

if [ "$DRY_RUN" = "1" ]; then
  printf '[dry-run] Target DB: %s (local=%s, confirm_production=%s)\n' "$REDACTED_DB_URL" "$IS_LOCAL" "$CONFIRM_PRODUCTION"
  printf '[dry-run] psql <redacted-db-url> -v ON_ERROR_STOP=1 -q -X -f %q\n' "$SEED_FILE"
  printf '[dry-run] psql <redacted-db-url> -v ON_ERROR_STOP=1 -X <<SQL (verify production invariants & resolve_checkout_route)\n'
  exit 0
fi

if ! command -v psql >/dev/null 2>&1; then
  die "Required command 'psql' not found in PATH."
fi

printf '[info] Applying production configuration seed to %s\n' "$REDACTED_DB_URL"
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -X -f "$SEED_FILE"

# Verify production live-mode invariants, settings hygiene, and resolve_checkout_route()
psql "$DB_URL" -v ON_ERROR_STOP=1 -X <<'SQL'
DO $$
DECLARE
  v_paddle_mode text;
  v_paddle_enabled boolean;
  v_paddle_retired boolean;
  v_stripe_enabled boolean;
  v_live_prices integer;
  v_sandbox_prices integer;
  v_non_paddle_live integer;
  v_settings integer;
  v_non_null_updated_by integer;
  v_public_base_url text;
  v_gen_model text;
  v_gen_fallback text;
  v_lovable_hits integer;
  v_options integer;
  v_policy_rows integer;
  v_routes integer;
  v_enabled_paddle_routes integer;
  v_enabled_stripe_routes integer;
  v_test_user uuid := '00000000-0000-4000-8000-000000000001';
  v_rec record;
  v_case record;
  v_denied boolean;
BEGIN
  -- 1. payment_providers
  SELECT mode, enabled, retired
    INTO v_paddle_mode, v_paddle_enabled, v_paddle_retired
    FROM public.payment_providers
   WHERE provider = 'paddle';

  IF NOT FOUND OR v_paddle_mode <> 'live' OR v_paddle_enabled IS NOT TRUE OR v_paddle_retired IS NOT FALSE THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: paddle provider must be mode=live, enabled=true, retired=false (got mode=%, enabled=%, retired=%)',
      v_paddle_mode, v_paddle_enabled, v_paddle_retired;
  END IF;

  SELECT enabled
    INTO v_stripe_enabled
    FROM public.payment_providers
   WHERE provider = 'stripe';

  IF NOT FOUND OR v_stripe_enabled IS NOT FALSE THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: stripe provider must be enabled=false (got %)', v_stripe_enabled;
  END IF;

  -- 2. catalog_prices
  SELECT count(*) INTO v_live_prices
    FROM public.catalog_prices
   WHERE livemode = true AND active = true;
  IF v_live_prices <> 5 THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: expected 5 active live catalog_prices rows, got %', v_live_prices;
  END IF;

  SELECT count(*) INTO v_non_paddle_live
    FROM public.catalog_prices
   WHERE livemode = true
     AND (provider <> 'paddle' OR provider_price_id NOT LIKE 'pri_%');
  IF v_non_paddle_live <> 0 THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: found % non-Paddle or invalid live catalog_prices rows', v_non_paddle_live;
  END IF;

  SELECT count(*) INTO v_sandbox_prices
    FROM public.catalog_prices
   WHERE livemode = false;
  IF v_sandbox_prices <> 0 THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: expected 0 sandbox catalog_prices rows, got %', v_sandbox_prices;
  END IF;

  -- 3. payment_routes
  SELECT count(*) INTO v_routes FROM public.payment_routes;
  SELECT count(*) INTO v_enabled_paddle_routes FROM public.payment_routes WHERE provider = 'paddle' AND enabled = true;
  SELECT count(*) INTO v_enabled_stripe_routes FROM public.payment_routes WHERE provider = 'stripe' AND enabled = true;
  IF v_routes <> 2 OR v_enabled_paddle_routes <> 1 OR v_enabled_stripe_routes <> 0 THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: expected 2 payment_routes (1 enabled paddle, 0 enabled stripe); got total=%, paddle=%, stripe=%',
      v_routes, v_enabled_paddle_routes, v_enabled_stripe_routes;
  END IF;

  -- 4. app_settings
  SELECT count(*) INTO v_settings FROM public.app_settings;
  IF v_settings < 150 THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: expected at least 150 app_settings rows, got %', v_settings;
  END IF;

  SELECT count(*) INTO v_non_null_updated_by
    FROM public.app_settings
   WHERE updated_by IS NOT NULL;
  IF v_non_null_updated_by <> 0 THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: found % app_settings rows with non-null updated_by', v_non_null_updated_by;
  END IF;

  SELECT value #>> '{}' INTO v_public_base_url
    FROM public.app_settings
   WHERE key = 'sharing.public_base_url';
  IF v_public_base_url IS DISTINCT FROM 'https://eatae.xyz' THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: sharing.public_base_url must be https://eatae.xyz, got %', v_public_base_url;
  END IF;

  SELECT value #>> '{}' INTO v_gen_model
    FROM public.app_settings
   WHERE key = 'generation.model';
  SELECT value #>> '{}' INTO v_gen_fallback
    FROM public.app_settings
   WHERE key = 'generation.fallback_model';

  IF v_gen_model IS DISTINCT FROM 'gemini-3.5-flash-lite'
     OR v_gen_fallback IS DISTINCT FROM 'gemini-helium'
     OR v_gen_model LIKE 'google/%'
     OR v_gen_fallback LIKE 'google/%' THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: unexpected AI models (model=%, fallback=%)', v_gen_model, v_gen_fallback;
  END IF;

  SELECT count(*) INTO v_lovable_hits
    FROM public.app_settings
   WHERE lower(key || ' ' || value::text || ' ' || description::text) ~ '(yityvtolpcpbmxqnddan|ibuildeatae\.lovable\.app|lovable\.app|lovable\.dev|lovableproject\.com)';
  IF v_lovable_hits <> 0 THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: found % app_settings rows containing legacy Lovable strings', v_lovable_hits;
  END IF;

  -- 5. option_catalog & option_policy_current
  SELECT count(*) INTO v_options FROM public.option_catalog;
  IF v_options <> 97 THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: expected 97 option_catalog rows, got %', v_options;
  END IF;

  SELECT count(*) INTO v_policy_rows FROM public.option_policy_current;
  IF v_policy_rows <> 1 THEN
    RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: expected 1 row in option_policy_current, got %', v_policy_rows;
  END IF;

  -- 6. Exercise resolve_checkout_route() for all 5 live products & confirm sandbox fails closed
  FOR v_case IN
    SELECT *
    FROM (
      VALUES
        ('menu_pass', 'one_time', 499),
        ('subscription.home_chef', 'monthly', 999),
        ('subscription.home_chef', 'annual', 9900),
        ('subscription.pro_host', 'monthly', 1999),
        ('subscription.pro_host', 'annual', 19900)
    ) AS cases(kind, cycle, expected_cents)
  LOOP
    SELECT * INTO v_rec
      FROM public.resolve_checkout_route(
        p_user_id => v_test_user,
        p_kind => v_case.kind,
        p_cycle => v_case.cycle,
        p_region => 'any',
        p_currency => 'USD',
        p_livemode => true
      );

    IF v_rec.provider <> 'paddle'
       OR v_rec.provider_price_id NOT LIKE 'pri_%'
       OR v_rec.amount_cents <> v_case.expected_cents
       OR v_rec.presentation_type <> 'overlay' THEN
      RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: resolve_checkout_route(%, %, livemode=true) returned unexpected route: provider=%, price=%, cents=%, presentation=%',
        v_case.kind, v_case.cycle, v_rec.provider, v_rec.provider_price_id, v_rec.amount_cents, v_rec.presentation_type;
    END IF;

    RAISE NOTICE 'ROUTE OK [live]: %/% -> provider=%, price_id=%, amount_cents=%',
      v_case.kind, v_case.cycle, v_rec.provider, v_rec.provider_price_id, v_rec.amount_cents;

    -- Confirm livemode=false fails closed (SQLSTATE P0002 / no_data_found)
    v_denied := false;
    BEGIN
      PERFORM *
        FROM public.resolve_checkout_route(
          p_user_id => v_test_user,
          p_kind => v_case.kind,
          p_cycle => v_case.cycle,
          p_region => 'any',
          p_currency => 'USD',
          p_livemode => false
        );
    EXCEPTION WHEN no_data_found THEN
      v_denied := true;
    END;

    IF NOT v_denied THEN
      RAISE EXCEPTION 'PRODUCTION INVARIANT FAILED: resolve_checkout_route(%, %, livemode=false) MUST fail closed',
        v_case.kind, v_case.cycle;
    END IF;
  END LOOP;

  RAISE NOTICE 'PASS: production config verified (settings=%, options=%, policy_rows=%, routes=%, live_prices=%, sandbox_prices=0, model=%, fallback=%, base_url=%, sandbox_routes=fail-closed)',
    v_settings, v_options, v_policy_rows, v_routes, v_live_prices, v_gen_model, v_gen_fallback, v_public_base_url;
END $$;
SQL
