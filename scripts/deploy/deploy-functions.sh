#!/usr/bin/env bash
# Deploy all 24 Eatae Supabase Edge Functions with --no-verify-jwt (matching
# supabase/config.toml R6/R8).
#
# Usage:
#   ./scripts/deploy/deploy-functions.sh --project-ref <ref> [--only <slug>] [--dry-run]
#
# Safety:
#   - Discovers every Edge Function directory under supabase/functions/ (excluding _shared)
#     and asserts discovered count == 24 before deploying.
#   - Refuses retired Lovable ref `yityvtolpcpbmxqnddan` and `ibuildeatae.lovable.app`.
#   - Supports `--dry-run` and `--only <slug>`.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/deploy/common.sh
source "${SCRIPT_DIR}/common.sh"

readonly EXPECTED_FUNCTION_COUNT=24

usage() {
  cat <<'EOF'
Usage: deploy-functions.sh --project-ref <ref> [options]

Options:
  --project-ref <ref>   Target Supabase project ref (or SUPABASE_PROJECT_REF)
  --only <slug>         Deploy only a single verified function slug
  --dry-run             Print planned deploy commands without executing them
  -h, --help            Show this help message
EOF
}

PROJECT_REF="${SUPABASE_PROJECT_REF:-}"
ONLY_SLUG=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --project-ref)
      [ "$#" -ge 2 ] || die "--project-ref requires a value"
      PROJECT_REF="$2"
      shift 2
      ;;
    --only)
      [ "$#" -ge 2 ] || die "--only requires a function slug"
      ONLY_SLUG="$2"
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

require_safe_project_ref "$PROJECT_REF"

REPO_ROOT="$(deploy_repo_root)"
FUNCTIONS_DIR="${REPO_ROOT}/supabase/functions"
[ -d "$FUNCTIONS_DIR" ] || die "Missing Edge Functions directory: ${FUNCTIONS_DIR}"

FUNCTIONS=()
while IFS= read -r slug; do
  [ -n "$slug" ] || continue
  FUNCTIONS+=("$slug")
done < <(
  find "$FUNCTIONS_DIR" -mindepth 1 -maxdepth 1 -type d \
    ! -name '_shared' \
    -exec basename {} \; | sort
)

DISCOVERED_COUNT="${#FUNCTIONS[@]}"
if [ "$DISCOVERED_COUNT" -ne "$EXPECTED_FUNCTION_COUNT" ]; then
  die "Expected exactly ${EXPECTED_FUNCTION_COUNT} Edge Functions under supabase/functions/ (excluding _shared), found ${DISCOVERED_COUNT}."
fi

# Verify every discovered function directory has an index.ts entrypoint.
for slug in "${FUNCTIONS[@]}"; do
  if [ ! -f "${FUNCTIONS_DIR}/${slug}/index.ts" ]; then
    die "Edge Function directory '${slug}' is missing index.ts."
  fi
done

TARGETS=()
if [ -n "$ONLY_SLUG" ]; then
  FOUND="0"
  for slug in "${FUNCTIONS[@]}"; do
    if [ "$slug" = "$ONLY_SLUG" ]; then
      FOUND="1"
      TARGETS+=("$slug")
      break
    fi
  done
  if [ "$FOUND" != "1" ]; then
    die "Unknown function slug '${ONLY_SLUG}' for --only (not among the ${EXPECTED_FUNCTION_COUNT} discovered functions)."
  fi
else
  TARGETS=("${FUNCTIONS[@]}")
fi

require_command supabase
cd "$REPO_ROOT"

log_info "Discovered ${DISCOVERED_COUNT}/${EXPECTED_FUNCTION_COUNT} Edge Functions; deploying ${#TARGETS[@]} function(s) to ${PROJECT_REF} with --no-verify-jwt (dry_run=${DRY_RUN})"

DEPLOYED=0
for slug in "${TARGETS[@]}"; do
  DEPLOYED=$((DEPLOYED + 1))
  log_info "Deploying (${DEPLOYED}/${#TARGETS[@]}): ${slug}"
  run_cmd supabase functions deploy "$slug" --project-ref "$PROJECT_REF" --no-verify-jwt
done

log_info "Successfully processed ${DEPLOYED}/${#TARGETS[@]} Edge Function(s) for ${PROJECT_REF} (dry_run=${DRY_RUN})."
