#!/usr/bin/env bash
# Live HTTP verification probe for all 24 active Edge Functions + PostgREST
# security invariants (R4, R5, R6, R7, R8, R9, R10, R13) on a target Supabase project.
#
# Usage:
#   SUPABASE_URL="https://<ref>.supabase.co" \
#   SUPABASE_PUBLISHABLE_KEY="sb_publishable_..." \
#   STAGING_FRONTEND_URL="https://eatae-web-staging.info-shiapenn.workers.dev" \
#     ./scripts/deploy/verify-staging-edge.sh
#
# Or with flags:
#   ./scripts/deploy/verify-staging-edge.sh \
#     --project-ref <ref> \
#     --publishable-key <sb_publishable_...> \
#     --allowed-origin https://eatae-web-staging.info-shiapenn.workers.dev
#
# Safety:
#   - Read-only / negative probes only (no payments, no writes, no user creation).
#   - Refuses retired Lovable ref `yityvtolpcpbmxqnddan` and `ibuildeatae.lovable.app`.
#   - Sends publishable key on `apikey` header (R8), never as a valid Bearer JWT.
#   - Never prints key values.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/deploy/common.sh
source "${SCRIPT_DIR}/common.sh"

usage() {
  cat <<'EOF'
Usage: verify-staging-edge.sh [options]

Options:
  --supabase-url <url>      Target Supabase project URL (or SUPABASE_URL)
  --project-ref <ref>       Shorthand to build https://<ref>.supabase.co
  --publishable-key <key>   Supabase publishable key for apikey header (or SUPABASE_PUBLISHABLE_KEY)
  --allowed-origin <origin> Expected staging frontend origin for CORS check (or STAGING_FRONTEND_URL)
  -h, --help                Show this help message
EOF
}

TARGET_URL="${SUPABASE_URL:-}"
PROJECT_REF=""
PUBLISHABLE_KEY="${SUPABASE_PUBLISHABLE_KEY:-${STAGING_SUPABASE_PUBLISHABLE_KEY:-}}"
ALLOWED_ORIGIN="${STAGING_FRONTEND_URL:-}"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --supabase-url)
      [ "$#" -ge 2 ] || die "--supabase-url requires a value"
      TARGET_URL="$2"
      shift 2
      ;;
    --project-ref)
      [ "$#" -ge 2 ] || die "--project-ref requires a value"
      PROJECT_REF="$2"
      shift 2
      ;;
    --publishable-key)
      [ "$#" -ge 2 ] || die "--publishable-key requires a value"
      PUBLISHABLE_KEY="$2"
      shift 2
      ;;
    --allowed-origin)
      [ "$#" -ge 2 ] || die "--allowed-origin requires a value"
      ALLOWED_ORIGIN="$2"
      shift 2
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

if [ -z "$TARGET_URL" ] && [ -n "$PROJECT_REF" ]; then
  require_safe_project_ref "$PROJECT_REF"
  TARGET_URL="https://${PROJECT_REF}.supabase.co"
fi

require_safe_supabase_url "$TARGET_URL"
require_non_empty "--publishable-key (or SUPABASE_PUBLISHABLE_KEY)" "$PUBLISHABLE_KEY"

if [ -n "$ALLOWED_ORIGIN" ]; then
  require_safe_https_origin "--allowed-origin" "$ALLOWED_ORIGIN"
  ALLOWED_ORIGIN="${ALLOWED_ORIGIN%/}"
fi

require_command curl

BASE_ORIGIN="${TARGET_URL%/}"
BASE_ORIGIN="${BASE_ORIGIN%/functions/v1}"
FUNCTIONS_BASE="${BASE_ORIGIN}/functions/v1"
REST_BASE="${BASE_ORIGIN}/rest/v1"

# Synthetic sb_publishable_* token used ONLY for negative Bearer rejection tests (R8).
case "$PUBLISHABLE_KEY" in
  sb_publishable_*) BEARER_REJECT_PROBE="$PUBLISHABLE_KEY" ;;
  *) BEARER_REJECT_PROBE="sb_publishable_negative_probe_token" ;;
esac

TMP_BODY="$(mktemp)"
TMP_HDRS="$(mktemp)"
trap 'rm -f "${TMP_BODY}" "${TMP_HDRS}"' EXIT

PASS_COUNT=0
FAIL_COUNT=0

record_pass() {
  PASS_COUNT=$((PASS_COUNT + 1))
  log_pass "$1"
}

record_fail() {
  FAIL_COUNT=$((FAIL_COUNT + 1))
  log_fail "$1"
}

# Helper to verify status code is in a space-separated allowlist.
status_in_set() {
  local code="$1"
  local allowed=" $2 "
  case "$allowed" in
    *" ${code} "*) return 0 ;;
    *) return 1 ;;
  esac
}

# Helper to run a lightweight JSON inspection with node/bun/python3.
json_check() {
  local expr="$1"
  if command -v bun >/dev/null 2>&1; then
    bun -e "const fs=require('fs'); const data=JSON.parse(fs.readFileSync(process.argv[1],'utf8')); ${expr}" "$TMP_BODY"
  elif command -v node >/dev/null 2>&1; then
    node -e "const fs=require('fs'); const data=JSON.parse(fs.readFileSync(process.argv[1],'utf8')); ${expr}" "$TMP_BODY"
  else
    die "Either bun or node is required for JSON assertions."
  fi
}

echo "=== Eatae Staging Edge & PostgREST Verification ==="
echo "Target: ${BASE_ORIGIN}"

# ---------------------------------------------------------------------------
# 1. Public / optional-auth Edge Functions (4) — clean response, never 500
# ---------------------------------------------------------------------------
echo ""
echo "--- [1/5] Public / optional-auth Edge Functions (4) ---"

NIL_UUID="00000000-0000-0000-0000-000000000000"

# shared-menu
CODE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${FUNCTIONS_BASE}/shared-menu" \
  -H "Content-Type: application/json" \
  -H "apikey: ${PUBLISHABLE_KEY}" \
  -d "{\"menuId\":\"${NIL_UUID}\"}" || true)"
if status_in_set "$CODE" "400 404"; then
  record_pass "shared-menu (missing UUID -> HTTP ${CODE})"
else
  record_fail "shared-menu returned HTTP ${CODE} (expected 400 or 404, never 500)"
fi

# menu-og
CODE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X GET "${FUNCTIONS_BASE}/menu-og/${NIL_UUID}" \
  -H "apikey: ${PUBLISHABLE_KEY}" || true)"
if status_in_set "$CODE" "200 404"; then
  record_pass "menu-og (missing UUID -> HTTP ${CODE})"
else
  record_fail "menu-og returned HTTP ${CODE} (expected 200 or 404, never 500)"
fi

# menu-content
CODE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${FUNCTIONS_BASE}/menu-content" \
  -H "Content-Type: application/json" \
  -H "apikey: ${PUBLISHABLE_KEY}" \
  -d "{\"menuId\":\"${NIL_UUID}\"}" || true)"
if status_in_set "$CODE" "400 404"; then
  record_pass "menu-content (anonymous missing UUID -> HTTP ${CODE})"
else
  record_fail "menu-content returned HTTP ${CODE} (expected 400 or 404, never 500)"
fi

# check-email-status (no Origin header -> must refuse with 403)
CODE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${FUNCTIONS_BASE}/check-email-status" \
  -H "Content-Type: application/json" \
  -H "apikey: ${PUBLISHABLE_KEY}" \
  -d '{"email":"probe@example.invalid"}' || true)"
if status_in_set "$CODE" "403"; then
  record_pass "check-email-status (no Origin -> HTTP ${CODE})"
else
  record_fail "check-email-status returned HTTP ${CODE} (expected 403 without allowed Origin)"
fi

# ---------------------------------------------------------------------------
# 2. Auth-gated user Edge Functions (14) — reject missing auth & Bearer sb_publishable_* with 401
# ---------------------------------------------------------------------------
echo ""
echo "--- [2/5] Auth-gated Edge Functions (14 x 2 negative probes = 28) [R6/R7/R8] ---"

AUTH_GATED_FUNCTIONS=(
  "generate-menu"
  "export-menu"
  "authorize-menu-export"
  "admin-menu-content"
  "consume-quota"
  "delete-account"
  "delete-menu-permanently"
  "submit-feedback"
  "create-checkout"
  "get-billing-status"
  "get-payment-status"
  "get-purchase-receipt"
  "manage-subscription"
  "sync-catalog"
)

for fn in "${AUTH_GATED_FUNCTIONS[@]}"; do
  # (a) Missing Authorization header (apikey only)
  CODE_NOAUTH="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${FUNCTIONS_BASE}/${fn}" \
    -H "Content-Type: application/json" \
    -H "apikey: ${PUBLISHABLE_KEY}" \
    -d '{}' || true)"
  if [ "$CODE_NOAUTH" = "401" ]; then
    record_pass "${fn} rejects missing auth (HTTP 401)"
  else
    record_fail "${fn} missing-auth probe returned HTTP ${CODE_NOAUTH} (expected 401)"
  fi

  # (b) Authorization: Bearer sb_publishable_* must also be rejected with 401 (R8)
  CODE_BEARER="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${FUNCTIONS_BASE}/${fn}" \
    -H "Content-Type: application/json" \
    -H "apikey: ${PUBLISHABLE_KEY}" \
    -H "Authorization: Bearer ${BEARER_REJECT_PROBE}" \
    -d '{}' || true)"
  if [ "$CODE_BEARER" = "401" ]; then
    record_pass "${fn} rejects Bearer sb_publishable_* (HTTP 401)"
  else
    record_fail "${fn} Bearer sb_publishable_* probe returned HTTP ${CODE_BEARER} (expected 401)"
  fi
done

# ---------------------------------------------------------------------------
# 3. Server / cron / webhook Edge Functions (6) — reject missing/invalid secrets or signatures
# ---------------------------------------------------------------------------
echo ""
echo "--- [3/5] Server / Cron / Webhook Edge Functions (6) [R6/R8] ---"

# cleanup-draft-menus
CODE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${FUNCTIONS_BASE}/cleanup-draft-menus" \
  -H "Content-Type: application/json" \
  -H "apikey: ${PUBLISHABLE_KEY}" \
  -H "x-cron-secret: invalid-probe-secret" \
  -d '{}' || true)"
if status_in_set "$CODE" "401 403"; then
  record_pass "cleanup-draft-menus rejects invalid x-cron-secret (HTTP ${CODE})"
else
  record_fail "cleanup-draft-menus returned HTTP ${CODE} (expected 401/403)"
fi

# reset-weekly-counters
CODE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${FUNCTIONS_BASE}/reset-weekly-counters" \
  -H "Content-Type: application/json" \
  -H "apikey: ${PUBLISHABLE_KEY}" \
  -H "x-cron-secret: invalid-probe-secret" \
  -d '{}' || true)"
if status_in_set "$CODE" "401 403"; then
  record_pass "reset-weekly-counters rejects invalid x-cron-secret (HTTP ${CODE})"
else
  record_fail "reset-weekly-counters returned HTTP ${CODE} (expected 401/403)"
fi

# purge-menu-exports
CODE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${FUNCTIONS_BASE}/purge-menu-exports" \
  -H "Content-Type: application/json" \
  -H "apikey: ${PUBLISHABLE_KEY}" \
  -H "x-cleanup-code: invalid-probe-code" \
  -d '{"dry_run":true}' || true)"
if status_in_set "$CODE" "401 403"; then
  record_pass "purge-menu-exports rejects invalid x-cleanup-code (HTTP ${CODE})"
else
  record_fail "purge-menu-exports returned HTTP ${CODE} (expected 401/403)"
fi

# payment-reconcile
CODE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${FUNCTIONS_BASE}/payment-reconcile" \
  -H "Content-Type: application/json" \
  -H "apikey: ${PUBLISHABLE_KEY}" \
  -H "Authorization: Bearer invalid-reconcile-secret" \
  -d '{"limit":1}' || true)"
if status_in_set "$CODE" "401 403"; then
  record_pass "payment-reconcile rejects invalid secret (HTTP ${CODE})"
else
  record_fail "payment-reconcile returned HTTP ${CODE} (expected 401/403)"
fi

# payment-health-check
CODE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${FUNCTIONS_BASE}/payment-health-check" \
  -H "Content-Type: application/json" \
  -H "apikey: ${PUBLISHABLE_KEY}" \
  -H "x-health-secret: invalid-health-secret" \
  -d '{}' || true)"
if status_in_set "$CODE" "401 403"; then
  record_pass "payment-health-check rejects invalid x-health-secret (HTTP ${CODE})"
else
  record_fail "payment-health-check returned HTTP ${CODE} (expected 401/403)"
fi

# payment-webhook/paddle-sandbox (invalid HMAC signature)
# Handler returns HTTP 400 { "error": "invalid_signature" } (or 401/403).
# Must NEVER return 200 (ignored_disabled) or 500 (config_error).
CODE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${FUNCTIONS_BASE}/payment-webhook/paddle-sandbox" \
  -H "Content-Type: application/json" \
  -H "apikey: ${PUBLISHABLE_KEY}" \
  -H "Paddle-Signature: ts=1700000000;h1=0000000000000000000000000000000000000000000000000000000000000000" \
  -d '{"event_id":"evt_probe_invalid_sig","event_type":"transaction.completed"}' || true)"
if status_in_set "$CODE" "400 401 403"; then
  record_pass "payment-webhook/paddle-sandbox rejects invalid signature (HTTP ${CODE})"
else
  record_fail "payment-webhook/paddle-sandbox returned HTTP ${CODE} (expected 400/401/403 invalid_signature; check ENABLED_PAYMENT_ROUTES & PADDLE_WEBHOOK_SECRET_SANDBOX)"
fi

# ---------------------------------------------------------------------------
# 4. CORS preflight checks (R13)
# ---------------------------------------------------------------------------
echo ""
echo "--- [4/5] CORS Preflight Checks [R13] ---"

curl -sS -D "$TMP_HDRS" -o /dev/null -X OPTIONS "${FUNCTIONS_BASE}/generate-menu" \
  -H "Origin: https://ibuildeatae.lovable.app" \
  -H "Access-Control-Request-Method: POST" || true
LOVABLE_ACAO="$(grep -i '^access-control-allow-origin:' "$TMP_HDRS" | tail -n 1 | cut -d':' -f2- | tr -d '\r' | sed 's/^ *//;s/ *$//' || true)"
if [ -n "$LOVABLE_ACAO" ] && [ "$(to_lower "$LOVABLE_ACAO")" != "https://ibuildeatae.lovable.app" ] && [ "$LOVABLE_ACAO" != "*" ]; then
  record_pass "CORS refuses https://ibuildeatae.lovable.app (returned ACAO=${LOVABLE_ACAO})"
else
  record_fail "CORS failed to refuse https://ibuildeatae.lovable.app (ACAO='${LOVABLE_ACAO}')"
fi

EXPECTED_ORIGIN="${ALLOWED_ORIGIN:-https://eatae.xyz}"
curl -sS -D "$TMP_HDRS" -o /dev/null -X OPTIONS "${FUNCTIONS_BASE}/generate-menu" \
  -H "Origin: ${EXPECTED_ORIGIN}" \
  -H "Access-Control-Request-Method: POST" || true
STAGING_ACAO="$(grep -i '^access-control-allow-origin:' "$TMP_HDRS" | tail -n 1 | cut -d':' -f2- | tr -d '\r' | sed 's/^ *//;s/ *$//' || true)"
if [ "$STAGING_ACAO" = "$EXPECTED_ORIGIN" ]; then
  record_pass "CORS accepts configured origin ${EXPECTED_ORIGIN}"
else
  record_fail "CORS rejected configured origin ${EXPECTED_ORIGIN} (returned ACAO='${STAGING_ACAO}'; set CORS_ALLOWED_ORIGINS on Supabase)"
fi

# ---------------------------------------------------------------------------
# 5. PostgREST Data API checks (R4, R5, R9, R10) — apikey header only (R8)
# ---------------------------------------------------------------------------
echo ""
echo "--- [5/5] PostgREST Data API Checks [R4/R5/R9/R10] ---"

# R4: option_policy_current returns 200 with ONLY version, policy, created_at
CODE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X GET "${REST_BASE}/option_policy_current?select=*" \
  -H "apikey: ${PUBLISHABLE_KEY}" || true)"
if [ "$CODE" = "200" ] && json_check 'if (!Array.isArray(data) || data.length < 1) process.exit(1); const keys = Object.keys(data[0]).sort().join(","); if (keys !== "created_at,policy,version") process.exit(1);'; then
  record_pass "R4 option_policy_current returns HTTP 200 with exact columns (created_at,policy,version)"
else
  record_fail "R4 option_policy_current probe failed (HTTP ${CODE})"
fi

# R5: feedback & payment_contexts reject anon with 401
for table in feedback payment_contexts; do
  CODE_GET="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X GET "${REST_BASE}/${table}?select=id&limit=1" \
    -H "apikey: ${PUBLISHABLE_KEY}" || true)"
  if status_in_set "$CODE_GET" "401 403"; then
    record_pass "R5 ${table} GET rejects anon (HTTP ${CODE_GET})"
  else
    record_fail "R5 ${table} GET returned HTTP ${CODE_GET} (expected 401/403)"
  fi

  CODE_POST="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${REST_BASE}/${table}" \
    -H "Content-Type: application/json" \
    -H "apikey: ${PUBLISHABLE_KEY}" \
    -d '{}' || true)"
  if status_in_set "$CODE_POST" "401 403"; then
    record_pass "R5 ${table} POST rejects anon (HTTP ${CODE_POST})"
  else
    record_fail "R5 ${table} POST returned HTTP ${CODE_POST} (expected 401/403)"
  fi
done

# R9: app_settings returns public rows only
CODE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X GET "${REST_BASE}/app_settings?select=key,is_public" \
  -H "apikey: ${PUBLISHABLE_KEY}" || true)"
if [ "$CODE" = "200" ] && json_check 'if (!Array.isArray(data) || data.length < 1) process.exit(1); if (data.some((r) => r.is_public !== true)) process.exit(1);'; then
  record_pass "R9 app_settings exposes public rows only (HTTP 200)"
else
  record_fail "R9 app_settings probe failed (HTTP ${CODE})"
fi

# R10: rpc/get_public_catalog live=[] and sandbox=rows
CODE_LIVE="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${REST_BASE}/rpc/get_public_catalog" \
  -H "Content-Type: application/json" \
  -H "apikey: ${PUBLISHABLE_KEY}" \
  -d '{"p_currency":"USD","p_livemode":true}' || true)"
if [ "$CODE_LIVE" = "200" ] && json_check 'if (!Array.isArray(data) || data.length !== 0) process.exit(1);'; then
  record_pass "R10 get_public_catalog(p_livemode=true) returns [] (HTTP 200)"
else
  record_fail "R10 get_public_catalog(p_livemode=true) failed (HTTP ${CODE_LIVE}; live prices MUST be empty on staging)"
fi

CODE_SDBX="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' -X POST "${REST_BASE}/rpc/get_public_catalog" \
  -H "Content-Type: application/json" \
  -H "apikey: ${PUBLISHABLE_KEY}" \
  -d '{"p_currency":"USD","p_livemode":false}' || true)"
if [ "$CODE_SDBX" = "200" ] && json_check 'if (!Array.isArray(data) || data.length < 1) process.exit(1);'; then
  record_pass "R10 get_public_catalog(p_livemode=false) returns sandbox catalog rows (HTTP 200)"
else
  record_fail "R10 get_public_catalog(p_livemode=false) failed (HTTP ${CODE_SDBX})"
fi

echo ""
echo "=== Summary: ${PASS_COUNT} passed, ${FAIL_COUNT} failed ==="
if [ "$FAIL_COUNT" -ne 0 ]; then
  exit 1
fi
