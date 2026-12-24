#!/usr/bin/env bash
# Free-plan Postgres logical backup & archive/restore verification script (WP7c / M6).
#
# Usage:
#   ./scripts/db/backup-pg-dump.sh \
#     --db-url <postgres-url> \
#     --out-dir /path/outside/repo \
#     [--label production] \
#     [--verify-restore-url postgresql://postgres:postgres@127.0.0.1:54322/scratch_db] \
#     [--dry-run]
#
# Safety:
#   - Refuses retired Lovable project ref (`yityvtolpcpbmxqnddan`) & Lovable domains.
#   - Refuses writing backups inside the Git repository (checks canonical real paths).
#   - Sets `umask 077` and `chmod 600` on generated dump files.
#   - Never prints database passwords or secret tokens.
#   - `--verify-restore-url` is strictly restricted to `127.0.0.1` / `localhost`.

set -euo pipefail

umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd -P)"

readonly LEGACY_LOVABLE_REF="yityvtolpcpbmxqnddan"

usage() {
  cat <<'EOF'
Usage: backup-pg-dump.sh --out-dir <dir-outside-repo> [options]

Options:
  --db-url <url>                Source Postgres URL (or DATABASE_URL env var); required
  --out-dir <dir>               Output directory for .dump archive (required; MUST be outside the git repo)
  --label <name>                Archive filename label (default: production; [A-Za-z0-9._-]+)
  --verify-restore-url <url>    Optional disposable LOCAL Postgres URL (localhost/127.0.0.1 only)
                                to test `pg_restore --schema=public --no-owner --no-privileges`
  --dry-run                     Validate safety checks and print planned commands without connecting
  -h, --help                    Show this help message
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

validate_db_url() {
  local label="$1"
  local url="$2"
  if [ -z "$url" ]; then
    die "${label} is required and cannot be empty."
  fi
  case "$url" in
    *$'\n'*|*$'\r'*|*$'\t'*)
      die "Invalid ${label}: control characters (newline, carriage return, tab) are not allowed."
      ;;
  esac
  case "$url" in
    postgres://*|postgresql://*) ;;
    *)
      die "Invalid ${label}: must start with postgres:// or postgresql://"
      ;;
  esac
  local lower
  lower="$(to_lower "$url")"
  case "$lower" in
    *"${LEGACY_LOVABLE_REF}"*)
      die "Refusing ${label}: will never connect to retired Lovable project ${LEGACY_LOVABLE_REF}."
      ;;
    *"ibuildeatae.lovable.app"*|*"lovable.app"*|*"lovableproject.com"*)
      die "Refusing ${label}: contains retired Lovable domain."
      ;;
  esac
}

canonicalize_path() {
  local target="$1"
  if command -v python3 >/dev/null 2>&1; then
    python3 -c 'import os, sys; print(os.path.realpath(sys.argv[1]))' "$target"
    return 0
  fi

  local current="$target"
  local suffix=""
  case "$current" in
    /*) ;;
    *) current="${PWD}/${current}" ;;
  esac
  while [ "$current" != "/" ] && [ "${current%/}" != "$current" ]; do
    current="${current%/}"
  done
  while [ ! -d "$current" ]; do
    local base="${current##*/}"
    local parent="${current%/*}"
    [ -n "$parent" ] || parent="/"
    suffix="/${base}${suffix}"
    if [ "$parent" = "$current" ]; then
      break
    fi
    current="$parent"
  done
  local resolved
  resolved="$(cd "$current" && pwd -P)"
  if [ "$resolved" = "/" ]; then
    printf '/%s\n' "${suffix#/}"
  else
    printf '%s%s\n' "$resolved" "$suffix"
  fi
}

choose_compress_flag() {
  if ! command -v pg_dump >/dev/null 2>&1; then
    printf '%s\n' "--compress=9"
    return 0
  fi

  local pg_dump_bin ver major libs cfg
  pg_dump_bin="$(command -v pg_dump)"
  ver="$(pg_dump --version 2>/dev/null || true)"
  ver="$(grep -oE '[0-9]+\.[0-9]+' <<< "$ver" | head -n 1 || true)"
  major="${ver%%.*}"

  if [ -n "$major" ] && [ "$major" -ge 16 ] 2>/dev/null; then
    if command -v otool >/dev/null 2>&1; then
      libs="$(otool -L "$pg_dump_bin" 2>/dev/null || true)"
      if grep -qi 'zstd' <<< "$libs"; then
        printf '%s\n' "--compress=zstd"
        return 0
      fi
    fi
    if command -v ldd >/dev/null 2>&1; then
      libs="$(ldd "$pg_dump_bin" 2>/dev/null || true)"
      if grep -qi 'zstd' <<< "$libs"; then
        printf '%s\n' "--compress=zstd"
        return 0
      fi
    fi
    if command -v pg_config >/dev/null 2>&1; then
      cfg="$(pg_config --configure 2>/dev/null || true)"
      if grep -q -- '--with-zstd' <<< "$cfg"; then
        printf '%s\n' "--compress=zstd"
        return 0
      fi
    fi
  fi

  printf '%s\n' "--compress=9"
}

compute_sha256() {
  local file="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$file" | awk '{print $1}'
  else
    die "Neither sha256sum nor shasum found in PATH."
  fi
}

DB_URL="${DATABASE_URL:-}"
OUT_DIR=""
LABEL="production"
VERIFY_RESTORE_URL=""
DRY_RUN="0"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --db-url)
      [ "$#" -ge 2 ] || die "--db-url requires a value"
      DB_URL="$2"
      shift 2
      ;;
    --out-dir)
      [ "$#" -ge 2 ] || die "--out-dir requires a value"
      OUT_DIR="$2"
      shift 2
      ;;
    --label)
      [ "$#" -ge 2 ] || die "--label requires a value"
      LABEL="$2"
      shift 2
      ;;
    --verify-restore-url)
      [ "$#" -ge 2 ] || die "--verify-restore-url requires a value"
      VERIFY_RESTORE_URL="$2"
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

validate_db_url "--db-url (or DATABASE_URL)" "$DB_URL"

if [ -z "$OUT_DIR" ]; then
  die "--out-dir is required and must point to a directory outside the Git repository."
fi

if [[ ! "$LABEL" =~ ^[A-Za-z0-9._-]+$ ]]; then
  die "Invalid --label '${LABEL}': expected [A-Za-z0-9._-]+."
fi

# Ensure --out-dir is strictly outside the Git repository
REAL_REPO_ROOT="$(canonicalize_path "$REPO_ROOT")"
REAL_OUT_DIR="$(canonicalize_path "$OUT_DIR")"

case "$REAL_OUT_DIR" in
  "$REAL_REPO_ROOT"|"$REAL_REPO_ROOT"/*)
    die "Refusing --out-dir '${OUT_DIR}': backup directory must be OUTSIDE the Git repository (${REAL_REPO_ROOT})."
    ;;
esac

# Also guard against the primary git toplevel if running from a worktree or nested checkout
if command -v git >/dev/null 2>&1; then
  GIT_TOPLEVEL="$(git -C "$REPO_ROOT" rev-parse --show-toplevel 2>/dev/null || true)"
  if [ -n "$GIT_TOPLEVEL" ]; then
    REAL_GIT_TOPLEVEL="$(canonicalize_path "$GIT_TOPLEVEL")"
    case "$REAL_OUT_DIR" in
      "$REAL_GIT_TOPLEVEL"|"$REAL_GIT_TOPLEVEL"/*)
        die "Refusing --out-dir '${OUT_DIR}': backup directory must be OUTSIDE the Git repository (${REAL_GIT_TOPLEVEL})."
        ;;
    esac
  fi
fi

# If --verify-restore-url is provided, enforce localhost / 127.0.0.1 ONLY (handling passwords containing '@')
if [ -n "$VERIFY_RESTORE_URL" ]; then
  validate_db_url "--verify-restore-url" "$VERIFY_RESTORE_URL"
  VERIFY_LOWER="$(to_lower "$VERIFY_RESTORE_URL")"
  VERIFY_REST="${VERIFY_LOWER#*://}"
  VERIFY_LOCAL="0"
  if [[ "$VERIFY_REST" == */* ]]; then
    VERIFY_AUTH="${VERIFY_REST%%/*}"
    VERIFY_PATH="${VERIFY_REST#*/}"
    VERIFY_HOSTPORT="${VERIFY_AUTH##*@}"
    VERIFY_HOST="${VERIFY_HOSTPORT%%:*}"
    if [ -n "$VERIFY_PATH" ] && { [ "$VERIFY_HOST" = "localhost" ] || [ "$VERIFY_HOST" = "127.0.0.1" ]; }; then
      VERIFY_LOCAL="1"
    fi
  fi
  if [ "$VERIFY_LOCAL" != "1" ]; then
    die "Refusing --verify-restore-url: restore verification is ONLY allowed against localhost or 127.0.0.1."
  fi
fi

COMPRESS_FLAG="$(choose_compress_flag)"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP_FILE="${REAL_OUT_DIR}/eatae-${LABEL}-${TIMESTAMP}.dump"
REDACTED_DB_URL="$(redact_url_credentials "$DB_URL")"

if [ "$DRY_RUN" = "1" ]; then
  printf '[dry-run] Source DB: %s\n' "$REDACTED_DB_URL"
  printf '[dry-run] Archive:   %s (umask 077, mode 0600, %s)\n' "$DUMP_FILE" "$COMPRESS_FLAG"
  printf '[dry-run] pg_dump --format=custom --no-owner --no-privileges %s --file=%q <redacted-db-url>\n' "$COMPRESS_FLAG" "$DUMP_FILE"
  printf '[dry-run] pg_restore --list %q (verify archive integrity, size, SHA-256)\n' "$DUMP_FILE"
  if [ -n "$VERIFY_RESTORE_URL" ]; then
    REDACTED_RESTORE_URL="$(redact_url_credentials "$VERIFY_RESTORE_URL")"
    printf '[dry-run] pg_restore --schema=public --no-owner --no-privileges --dbname=%q %q\n' "$REDACTED_RESTORE_URL" "$DUMP_FILE"
  fi
  exit 0
fi

for bin in pg_dump pg_restore; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    die "Required command '${bin}' not found in PATH."
  fi
done

mkdir -p "$REAL_OUT_DIR"
chmod 700 "$REAL_OUT_DIR" 2>/dev/null || true

printf '[info] Dumping database (%s) -> %s (%s)\n' "$REDACTED_DB_URL" "$DUMP_FILE" "$COMPRESS_FLAG"

if ! pg_dump --format=custom --no-owner --no-privileges "$COMPRESS_FLAG" --file="$DUMP_FILE" "$DB_URL"; then
  if [ "$COMPRESS_FLAG" = "--compress=zstd" ]; then
    printf '[warn] pg_dump with --compress=zstd failed; retrying with --compress=9\n' >&2
    rm -f "$DUMP_FILE"
    COMPRESS_FLAG="--compress=9"
    pg_dump --format=custom --no-owner --no-privileges "$COMPRESS_FLAG" --file="$DUMP_FILE" "$DB_URL"
  else
    rm -f "$DUMP_FILE"
    exit 1
  fi
fi

chmod 600 "$DUMP_FILE"

# Verify archive integrity via pg_restore --list
TOC_LIST="$(pg_restore --list "$DUMP_FILE")"
OBJECT_COUNT="$(printf '%s\n' "$TOC_LIST" | grep -cvE '^[[:space:]]*(;|$)' || true)"
BYTE_SIZE="$(wc -c < "$DUMP_FILE" | tr -d ' ')"
SHA256_SUM="$(compute_sha256 "$DUMP_FILE")"

if [ "${OBJECT_COUNT:-0}" -lt 1 ] || [ "${BYTE_SIZE:-0}" -lt 1 ]; then
  die "Archive integrity check failed: empty TOC (${OBJECT_COUNT} objects) or 0 bytes."
fi

printf '[info] Archive verified:\n'
printf '  file:        %s\n' "$DUMP_FILE"
printf '  compression: %s\n' "$COMPRESS_FLAG"
printf '  objects:     %s\n' "$OBJECT_COUNT"
printf '  bytes:       %s\n' "$BYTE_SIZE"
printf '  sha256:      %s\n' "$SHA256_SUM"

if [ -n "$VERIFY_RESTORE_URL" ]; then
  REDACTED_RESTORE_URL="$(redact_url_credentials "$VERIFY_RESTORE_URL")"
  printf '[info] Testing pg_restore --schema=public into local scratch DB (%s)\n' "$REDACTED_RESTORE_URL"
  pg_restore --schema=public --no-owner --no-privileges --exit-on-error --dbname="$VERIFY_RESTORE_URL" "$DUMP_FILE"
  printf '[info] PASS: pg_restore --schema=public succeeded against %s\n' "$REDACTED_RESTORE_URL"
fi
