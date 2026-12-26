#!/usr/bin/env bash
# Deploy Eatae database migrations (and optional staging sandbox seed,
# production live seed, or public_base_url) to a target Supabase project.
#
# Usage:
#   ./scripts/deploy/deploy-db.sh \
#     --project-ref <supabase-ref> \
#     [--env staging|production] \
#     [--db-url <postgres-url>] \
#     [--apply-seed] \
#     [--apply-production-seed] \
#     [--public-base-url https://eatae-web-staging.info-shiapenn.workers.dev] \
#     [--dry-run]
#
# Safety:
#   - Refuses retired Lovable ref `yityvtolpcpbmxqnddan` and `ibuildeatae.lovable.app`.
#   - Refuses `--apply-seed` on non-staging environments (R10).
#   - Refuses `--apply-production-seed` unless `--env production` (B1),
#     refuses both staging project refs (`vpqgwqbkdxaqtqpewcvf` and
#     `ozvezgyihzpfzalzpyho`) in `--project-ref` and `--db-url`, and
#     refuses combining `--apply-seed` with `--apply-production-seed`.
#   - Refuses production `eatae.xyz` values for `--public-base-url` on staging.
#   - Never prints database passwords or secret tokens.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/deploy/common.sh
source "${SCRIPT_DIR}/common.sh"

usage() {
  cat <<'EOF'
Usage: deploy-db.sh --project-ref <ref> [options]

Options:
  --project-ref <ref>        Target Supabase project ref (or SUPABASE_PROJECT_REF)
  --env <staging|production> Target environment (default: staging)
  --db-url <url>             Target Postgres connection URL (or DATABASE_URL);
                             required when --apply-seed, --apply-production-seed,
                             or --public-base-url is used
  --apply-seed               Apply sandbox seed (supabase/seed.sql via scripts/db/load-config.sh);
                             ONLY permitted when --env staging (R10)
  --apply-production-seed    Apply live production seed (supabase/seed.production.sql via
                             scripts/db/load-production-config.sh --confirm-production);
                             ONLY permitted when --env production (B1); cannot combine with --apply-seed
  --public-base-url <origin> Update app_settings['sharing.public_base_url'] to this HTTPS origin;
                             refuses production eatae.xyz origins on staging
  --dry-run                  Print planned actions without connecting or modifying anything
  -h, --help                 Show this help message
EOF
}

PROJECT_REF="${SUPABASE_PROJECT_REF:-}"
TARGET_ENV="staging"
DB_URL="${DATABASE_URL:-}"
APPLY_SEED="0"
APPLY_PRODUCTION_SEED="0"
PUBLIC_BASE_URL=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --project-ref)
      [ "$#" -ge 2 ] || die "--project-ref requires a value"
      PROJECT_REF="$2"
      shift 2
      ;;
    --env)
      [ "$#" -ge 2 ] || die "--env requires a value"
      TARGET_ENV="$2"
      shift 2
      ;;
    --db-url)
      [ "$#" -ge 2 ] || die "--db-url requires a value"
      DB_URL="$2"
      shift 2
      ;;
    --apply-seed)
      APPLY_SEED="1"
      shift
      ;;
    --apply-production-seed)
      APPLY_PRODUCTION_SEED="1"
      shift
      ;;
    --public-base-url)
      [ "$#" -ge 2 ] || die "--public-base-url requires a value"
      PUBLIC_BASE_URL="$2"
      shift 2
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

case "$TARGET_ENV" in
  staging|production) ;;
  *)
    die "Invalid --env '${TARGET_ENV}': expected 'staging' or 'production'."
    ;;
esac

require_safe_project_ref "$PROJECT_REF"

if [ "$APPLY_SEED" = "1" ] && [ "$APPLY_PRODUCTION_SEED" = "1" ]; then
  die "Refusing to combine --apply-seed and --apply-production-seed: choose sandbox (staging) OR production seed."
fi

if [ "$APPLY_SEED" = "1" ] && [ "$TARGET_ENV" != "staging" ]; then
  die "Refusing --apply-seed when --env ${TARGET_ENV}: sandbox seed (R10) is staging-only."
fi

if [ "$APPLY_PRODUCTION_SEED" = "1" ] && [ "$TARGET_ENV" != "production" ]; then
  die "Refusing --apply-production-seed when --env ${TARGET_ENV}: production seed is ONLY permitted when --env production."
fi

if [ "$APPLY_PRODUCTION_SEED" = "1" ]; then
  case "$(to_lower "$PROJECT_REF")" in
    *vpqgwqbkdxaqtqpewcvf*)
      die "Refusing --apply-production-seed on staging project ref vpqgwqbkdxaqtqpewcvf."
      ;;
    *ozvezgyihzpfzalzpyho*)
      die "Refusing --apply-production-seed on staging project ref ozvezgyihzpfzalzpyho."
      ;;
  esac
  if [ -n "$DB_URL" ]; then
    case "$(to_lower "$DB_URL")" in
      *vpqgwqbkdxaqtqpewcvf*)
        die "Refusing --apply-production-seed on staging DB URL (vpqgwqbkdxaqtqpewcvf)."
        ;;
      *ozvezgyihzpfzalzpyho*)
        die "Refusing --apply-production-seed on staging DB URL (ozvezgyihzpfzalzpyho)."
        ;;
    esac
  fi
fi

if [ -n "$PUBLIC_BASE_URL" ]; then
  require_safe_https_origin "--public-base-url" "$PUBLIC_BASE_URL"
  PUBLIC_BASE_URL="${PUBLIC_BASE_URL%/}"
  refuse_production_origin_on_staging "$TARGET_ENV" "--public-base-url" "$PUBLIC_BASE_URL"
fi

if [ -n "$DB_URL" ]; then
  require_safe_db_url "$DB_URL"
elif [ "$DRY_RUN" != "1" ] && { [ "$APPLY_SEED" = "1" ] || [ "$APPLY_PRODUCTION_SEED" = "1" ] || [ -n "$PUBLIC_BASE_URL" ]; }; then
  die "--db-url (or DATABASE_URL) is required when using --apply-seed, --apply-production-seed, or --public-base-url."
fi

REPO_ROOT="$(deploy_repo_root)"
cd "$REPO_ROOT"

MIGRATIONS_DIR="${REPO_ROOT}/supabase/migrations"
[ -d "$MIGRATIONS_DIR" ] || die "Missing migrations directory: ${MIGRATIONS_DIR}"

MIGRATION_COUNT="$(find "$MIGRATIONS_DIR" -maxdepth 1 -type f -name '*.sql' | wc -l | tr -d ' ')"
if [ "$MIGRATION_COUNT" -lt 1 ]; then
  die "No SQL migration files found under ${MIGRATIONS_DIR}"
fi

require_command supabase
if [ "$APPLY_SEED" = "1" ] || [ "$APPLY_PRODUCTION_SEED" = "1" ] || [ -n "$PUBLIC_BASE_URL" ]; then
  require_command psql
fi

log_info "Target project ref: ${PROJECT_REF} (env=${TARGET_ENV}, migrations=${MIGRATION_COUNT}, dry_run=${DRY_RUN})"

# Step 1: Push supabase/migrations/ to remote database (Supabase CLI 3.7+ requires --remote)
if [ -n "$DB_URL" ]; then
  REDACTED_DB_URL="$(redact_url_credentials "$DB_URL")"
  log_info "Pushing migrations to ${PROJECT_REF} via explicit remote DB URL (${REDACTED_DB_URL})"
  if [ "$DRY_RUN" = "1" ]; then
    printf '[dry-run] supabase db push --remote=%q\n' "$REDACTED_DB_URL"
  else
    supabase db push --remote="$DB_URL"
  fi
else
  log_info "Linking project ${PROJECT_REF} and pushing supabase/migrations/ (--remote)"
  run_cmd supabase link --project-ref "$PROJECT_REF"
  run_cmd supabase db push --remote
fi

# Step 2: Optional staging sandbox seed via scripts/db/load-config.sh (R10)
if [ "$APPLY_SEED" = "1" ]; then
  SEED_SCRIPT="${REPO_ROOT}/scripts/db/load-config.sh"
  SEED_FILE="${REPO_ROOT}/supabase/seed.sql"
  [ -x "$SEED_SCRIPT" ] || [ -f "$SEED_SCRIPT" ] || die "Missing config loader: ${SEED_SCRIPT}"
  [ -f "$SEED_FILE" ] || die "Missing seed file: ${SEED_FILE}"

  log_info "Applying staging sandbox configuration seed (scripts/db/load-config.sh)"
  if [ "$DRY_RUN" = "1" ]; then
    printf '[dry-run] DATABASE_URL=<redacted> bash scripts/db/load-config.sh supabase/seed.sql\n'
  else
    DATABASE_URL="$DB_URL" bash "$SEED_SCRIPT" "$SEED_FILE"
  fi
fi

# Step 2b: Optional production live-mode seed via scripts/db/load-production-config.sh (B1)
if [ "$APPLY_PRODUCTION_SEED" = "1" ]; then
  PROD_SEED_SCRIPT="${REPO_ROOT}/scripts/db/load-production-config.sh"
  PROD_SEED_FILE="${REPO_ROOT}/supabase/seed.production.sql"
  [ -x "$PROD_SEED_SCRIPT" ] || [ -f "$PROD_SEED_SCRIPT" ] || die "Missing production config loader: ${PROD_SEED_SCRIPT}"
  [ -f "$PROD_SEED_FILE" ] || die "Missing production seed file: ${PROD_SEED_FILE}"

  log_info "Applying production live-mode configuration seed (scripts/db/load-production-config.sh --confirm-production)"
  if [ "$DRY_RUN" = "1" ]; then
    printf '[dry-run] DATABASE_URL=<redacted> bash scripts/db/load-production-config.sh --confirm-production\n'
  else
    DATABASE_URL="$DB_URL" bash "$PROD_SEED_SCRIPT" --confirm-production
  fi
fi

# Step 3: Optional app_settings['sharing.public_base_url'] update
# Note: validate_setting_mutation trigger requires NEW.version = OLD.version + 1 on UPDATE.
if [ -n "$PUBLIC_BASE_URL" ]; then
  log_info "Updating app_settings['sharing.public_base_url'] -> ${PUBLIC_BASE_URL}"
  if [ "$DRY_RUN" = "1" ]; then
    printf '[dry-run] psql <redacted-db-url> -v ON_ERROR_STOP=1 -v public_base_url=%q <<SQL\n' "$PUBLIC_BASE_URL"
    cat <<'SQL'
  UPDATE public.app_settings
     SET value = to_jsonb(:'public_base_url'::text),
         version = version + 1,
         updated_at = now()
   WHERE key = 'sharing.public_base_url'
     AND value IS DISTINCT FROM to_jsonb(:'public_base_url'::text);
SQL
  else
    psql "$DB_URL" -v ON_ERROR_STOP=1 -X -v public_base_url="$PUBLIC_BASE_URL" <<'SQL'
BEGIN;

UPDATE public.app_settings
   SET value = to_jsonb(:'public_base_url'::text),
       version = version + 1,
       updated_at = now()
 WHERE key = 'sharing.public_base_url'
   AND value IS DISTINCT FROM to_jsonb(:'public_base_url'::text);

DO $$
DECLARE
  v_actual text;
BEGIN
  SELECT value #>> '{}' INTO v_actual
    FROM public.app_settings
   WHERE key = 'sharing.public_base_url';

  IF v_actual IS NULL THEN
    RAISE EXCEPTION 'Missing app_settings row for sharing.public_base_url';
  END IF;

  IF lower(v_actual) LIKE '%yityvtolpcpbmxqnddan%'
     OR lower(v_actual) LIKE '%lovable.app%'
     OR lower(v_actual) LIKE '%lovableproject.com%' THEN
    RAISE EXCEPTION 'Refusing legacy Lovable value in sharing.public_base_url: %', v_actual;
  END IF;

  RAISE NOTICE 'Verified sharing.public_base_url = %', v_actual;
END $$;

COMMIT;
SQL
  fi
fi

log_info "Database deploy steps complete for ${PROJECT_REF} (dry_run=${DRY_RUN})."
