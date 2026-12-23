#!/usr/bin/env bash
# Shared deployment helpers and safety guards for Eatae migration scripts (WP7).
# Compatible with macOS Bash 3.2+ and GNU Bash 4/5+.
#
# Guarantees:
#   - Enforces non-empty target project ref / URLs.
#   - Strictly refuses the retired Lovable Cloud project ref (`yityvtolpcpbmxqnddan`)
#     and retired Lovable domain (`ibuildeatae.lovable.app`) case-insensitively.
#   - Provides consistent `--dry-run` execution and URL credential redaction.

set -euo pipefail

readonly LEGACY_LOVABLE_REF="yityvtolpcpbmxqnddan"
readonly LEGACY_LOVABLE_HOST="ibuildeatae.lovable.app"

DRY_RUN="${DRY_RUN:-0}"

deploy_repo_root() {
  local script_dir
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  (cd "${script_dir}/../.." && pwd)
}

to_lower() {
  printf '%s' "$1" | tr '[:upper:]' '[:lower:]'
}

log_info() {
  printf '[info] %s\n' "$*"
}

log_warn() {
  printf '[warn] %s\n' "$*" >&2
}

log_pass() {
  printf '  PASS %s\n' "$*"
}

log_fail() {
  printf '  FAIL %s\n' "$*" >&2
}

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

# Redacts user:password@ credentials in a postgres/http URL before printing.
# Uses greedy match up to the final `@` so passwords containing `@` are fully redacted.
redact_url_credentials() {
  local raw="$1"
  printf '%s' "$raw" | sed -E 's#(://[^:/@]+):.*@#\1:[REDACTED]@#g'
}

# Case-insensitively refuses any string referencing the retired Lovable project or host.
refuse_legacy_targets() {
  local label="$1"
  local value="$2"
  local lower
  lower="$(to_lower "$value")"

  case "$lower" in
    *"${LEGACY_LOVABLE_REF}"*)
      die "Refusing ${label}: contains retired Lovable Cloud project ref (${LEGACY_LOVABLE_REF})."
      ;;
    *"${LEGACY_LOVABLE_HOST}"*)
      die "Refusing ${label}: contains retired Lovable host (${LEGACY_LOVABLE_HOST})."
      ;;
    *"lovable.app"*|*"lovableproject.com"*)
      die "Refusing ${label}: contains retired Lovable domain."
      ;;
  esac
}

require_non_empty() {
  local label="$1"
  local value="${2:-}"
  if [ -z "$value" ]; then
    die "${label} is required and cannot be empty."
  fi
}

require_safe_project_ref() {
  local ref="${1:-}"
  local nl=$'\n'
  require_non_empty "--project-ref (or SUPABASE_PROJECT_REF)" "$ref"
  refuse_legacy_targets "project ref" "$ref"

  if [[ "$ref" == *"$nl"* ]] || [[ ! "$ref" =~ ^[a-z0-9]{10,32}$ ]]; then
    die "Invalid Supabase project ref '${ref}' (expected 10-32 lowercase alphanumeric characters)."
  fi
}

require_safe_https_origin() {
  local label="$1"
  local raw="${2:-}"
  local nl=$'\n'
  require_non_empty "$label" "$raw"
  refuse_legacy_targets "$label" "$raw"

  # Strip single trailing slash for normalization checks.
  local normalized="${raw%/}"
  if [[ "$raw" == *"$nl"* ]] || [[ ! "$normalized" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]]; then
    die "Invalid ${label} '${raw}': must be a clean https://<host> origin with no path, query, fragment, or credentials."
  fi
}

# Refuses production eatae.xyz origins when targeting staging (normalizing port and trailing dots).
refuse_production_origin_on_staging() {
  local env_name="$1"
  local label="$2"
  local origin="$3"
  local lower host
  lower="$(to_lower "${origin%/}")"
  host="${lower#https://}"
  host="${host#http://}"
  host="${host%%/*}"
  host="${host%%:*}"
  # Strip trailing FQDN dot(s) (e.g. eatae.xyz.)
  while [ "${host%.}" != "$host" ]; do
    host="${host%.}"
  done

  if [ "$(to_lower "$env_name")" = "staging" ]; then
    case "$host" in
      "eatae.xyz"|"www.eatae.xyz")
        die "Refusing ${label} '${origin}' when --env staging (production origin is not allowed on staging)."
        ;;
    esac
  fi
}

require_safe_supabase_url() {
  local url="${1:-}"
  local nl=$'\n'
  require_non_empty "--supabase-url (or SUPABASE_URL)" "$url"
  refuse_legacy_targets "SUPABASE_URL" "$url"

  local normalized="${url%/}"
  normalized="${normalized%/functions/v1}"
  if [[ "$url" == *"$nl"* ]] || [[ ! "$normalized" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]]; then
    die "Invalid SUPABASE_URL '${url}': expected https://<project-ref>.supabase.co"
  fi
}

require_safe_db_url() {
  local db_url="${1:-}"
  require_non_empty "--db-url (or DATABASE_URL)" "$db_url"
  case "$db_url" in
    *$'\n'*|*$'\r'*|*$'\t'*)
      die "Invalid DATABASE_URL: control characters (newline, carriage return, tab) are not allowed."
      ;;
  esac
  refuse_legacy_targets "DATABASE_URL" "$db_url"

  case "$db_url" in
    postgres://*|postgresql://*) ;;
    *)
      die "Invalid DATABASE_URL: must start with postgres:// or postgresql://"
      ;;
  esac
}

require_command() {
  local bin="$1"
  if [ "$DRY_RUN" = "1" ]; then
    return 0
  fi
  if ! command -v "$bin" >/dev/null 2>&1; then
    die "Required command '${bin}' not found in PATH."
  fi
}

# Executes a command or prints it when DRY_RUN=1.
# Pass display-safe arguments (never pass raw passwords or secret tokens directly).
run_cmd() {
  if [ "$DRY_RUN" = "1" ]; then
    printf '[dry-run]'
    local arg
    for arg in "$@"; do
      printf ' %q' "$arg"
    done
    printf '\n'
    return 0
  fi
  "$@"
}
