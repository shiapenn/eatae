#!/usr/bin/env bash
# verify-edge-deploy.sh - Verifies deployed Edge Functions and the version marker.
# Usage: ./scripts/verify-edge-deploy.sh
#
# ## Modification Guide
# - Bump EXPECTED_VERSION together with FUNCTION_VERSION/log markers in supabase/functions.
# - purge-menu-exports has its own marker (EXPORT_CLEANUP_VERSION); it is probed with the
#   publishable key and no one-time code, so it must answer 403 with that marker.
# - check-email-status (EMAIL_STATUS_VERSION) is probed without an Origin header: it must answer
#   403 with its marker and never perform a lookup.
# - phase10-v12: check-subscription, create-checkout and verify-menu-purchase bind client
#   session IDs to the caller's own purchase row before any Stripe lookup.
# - phase10-v13: generate-menu passes user free text as a delimited data block (GENERATION_VERSION);
#   probed with the publishable JWT, it must answer 401 with that marker.
# - Only unauthenticated probes: no checkout sessions, payments or data writes.
# - check-subscription returns its marker in the body; the others must reject anonymous
#   callers (their marker is printed in the function logs on every request).

set -uo pipefail

EXPECTED_VERSION="phase10-v6"
BILLING_AUDIT_VERSION="phase10-v12"
REFUND_RECOVERY_VERSION="phase10-v12"
MENU_REFUND_VERSION="phase10-v11"
EXPORT_CLEANUP_VERSION="phase10-v4"
EMAIL_STATUS_VERSION="phase10-v9"
GENERATION_VERSION="phase10-v13"
BASE_URL="https://yityvtolpcpbmxqnddan.supabase.co/functions/v1"
FAILURES=0

echo "Eatae Edge Function deployment check (baseline ${EXPECTED_VERSION}, billing audit ${BILLING_AUDIT_VERSION})"

TMP_RESP=$(mktemp)
trap 'rm -f "${TMP_RESP}"' EXIT
CS_HTTP=$(curl -s -o "${TMP_RESP}" -w "%{http_code}" -X POST "${BASE_URL}/check-subscription" \
  -H "Content-Type: application/json" -d '{}' || true)
DEPLOYED_VERSION=$(grep -o '"version":"[^"]*"' "${TMP_RESP}" | cut -d':' -f2 | tr -d '"' || true)
if [ "${DEPLOYED_VERSION}" = "${REFUND_RECOVERY_VERSION}" ]; then
  echo "  PASS check-subscription HTTP ${CS_HTTP} version ${DEPLOYED_VERSION}"
else
  echo "  FAIL check-subscription HTTP ${CS_HTTP} version '${DEPLOYED_VERSION:-none}'"
  FAILURES=$((FAILURES + 1))
fi

ES_HTTP=$(curl -s -o "${TMP_RESP}" -w "%{http_code}" -X POST "${BASE_URL}/check-email-status" \
  -H "Content-Type: application/json" -d '{"email":"probe@example.invalid"}' || true)
ES_VERSION=$(grep -o '"version":"[^"]*"' "${TMP_RESP}" | cut -d':' -f2 | tr -d '"' || true)
if [ "${ES_HTTP}" = "403" ] && [ "${ES_VERSION}" = "${EMAIL_STATUS_VERSION}" ]; then
  echo "  PASS check-email-status refuses a request without an allowed origin (HTTP 403 version ${ES_VERSION})"
else
  echo "  FAIL check-email-status HTTP ${ES_HTTP} version '${ES_VERSION:-none}' (expected 403 ${EMAIL_STATUS_VERSION})"
  FAILURES=$((FAILURES + 1))
fi

# name:accepted anonymous status codes
for probe in \
  "stripe-webhook:400" \
  "export-menu:401" \
  "authorize-menu-export:401" \
  "delete-account:401" \
  "create-checkout:401" \
  "verify-menu-purchase:401" \
  "menu-content:401 400" \
  "get-purchase-receipt:401" \
  "delete-menu-permanently:401" \
  "customer-portal:401" \
  "resume-subscription:401" \
  "purge-menu-exports:401 403"; do
  name="${probe%%:*}"
  expected=" ${probe#*:} "
  code=$(curl -s -o "${TMP_RESP}" -w "%{http_code}" -X POST "${BASE_URL}/${name}" \
    -H "Content-Type: application/json" -d '{}' || true)
  if [[ "${expected}" == *" ${code} "* ]]; then
    echo "  PASS ${name} rejects anonymous callers (HTTP ${code})"
    if [[ "${name}" == "create-checkout" ]]; then
      version=$(grep -o '"version":"[^"]*"' "${TMP_RESP}" | cut -d':' -f2 | tr -d '"' || true)
      if [ "${version}" = "${BILLING_AUDIT_VERSION}" ]; then
        echo "  PASS ${name} version ${version}"
      else
        echo "  FAIL ${name} version '${version:-none}'"
        FAILURES=$((FAILURES + 1))
      fi
    fi
  else
    echo "  FAIL ${name} HTTP ${code} (expected${expected% })"
    FAILURES=$((FAILURES + 1))
  fi
done

# Publishable key only (never a service credential); read from the environment or .env.
ANON_KEY="${VITE_SUPABASE_PUBLISHABLE_KEY:-$(grep -s '^VITE_SUPABASE_PUBLISHABLE_KEY=' .env | cut -d= -f2- | tr -d '"')}"
if [ -n "${ANON_KEY}" ]; then
  EC_HTTP=$(curl -s -o "${TMP_RESP}" -w "%{http_code}" -X POST "${BASE_URL}/purge-menu-exports" \
    -H "Content-Type: application/json" -H "apikey: ${ANON_KEY}" \
    -H "Authorization: Bearer ${ANON_KEY}" -d '{"dry_run":true}' || true)
  EC_VERSION=$(grep -o '"version":"[^"]*"' "${TMP_RESP}" | cut -d':' -f2 | tr -d '"' || true)
  if [ "${EC_HTTP}" = "403" ] && [ "${EC_VERSION}" = "${EXPORT_CLEANUP_VERSION}" ]; then
    echo "  PASS purge-menu-exports rejects a valid JWT without a one-time code (HTTP 403 version ${EC_VERSION})"
  else
    echo "  FAIL purge-menu-exports HTTP ${EC_HTTP} version '${EC_VERSION:-none}' (expected 403 ${EXPORT_CLEANUP_VERSION})"
    FAILURES=$((FAILURES + 1))
  fi
  # verify-menu-purchase requires a gateway JWT; a publishable JWT reaches in-code
  # auth refusal without reading purchases or calling Stripe.
  VP_HTTP=$(curl -s -o "${TMP_RESP}" -w "%{http_code}" -X POST "${BASE_URL}/verify-menu-purchase" \
    -H "Content-Type: application/json" -H "apikey: ${ANON_KEY}" \
    -H "Authorization: Bearer ${ANON_KEY}" -d '{}' || true)
  VP_VERSION=$(grep -o '"version":"[^"]*"' "${TMP_RESP}" | cut -d':' -f2 | tr -d '"' || true)
  if [ "${VP_HTTP}" = "401" ] && [ "${VP_VERSION}" = "${BILLING_AUDIT_VERSION}" ]; then
    echo "  PASS verify-menu-purchase in-code anonymous rejection (HTTP 401 version ${VP_VERSION})"
  else
    echo "  FAIL verify-menu-purchase gateway JWT probe HTTP ${VP_HTTP} version '${VP_VERSION:-none}'"
    FAILURES=$((FAILURES + 1))
  fi
  GM_HTTP=$(curl -s -o "${TMP_RESP}" -w "%{http_code}" -X POST "${BASE_URL}/generate-menu" \
    -H "Content-Type: application/json" -H "apikey: ${ANON_KEY}" \
    -H "Authorization: Bearer ${ANON_KEY}" -d '{}' || true)
  GM_VERSION=$(grep -o '"version":"[^"]*"' "${TMP_RESP}" | cut -d':' -f2 | tr -d '"' || true)
  if [ "${GM_HTTP}" = "401" ] && [ "${GM_VERSION}" = "${GENERATION_VERSION}" ]; then
    echo "  PASS generate-menu in-code anonymous rejection (HTTP 401 version ${GM_VERSION})"
  else
    echo "  FAIL generate-menu HTTP ${GM_HTTP} version '${GM_VERSION:-none}' (expected 401 ${GENERATION_VERSION})"
    FAILURES=$((FAILURES + 1))
  fi
else
  echo "  SKIP purge-menu-exports code probe (publishable key unavailable)"
fi

if [ "${FAILURES}" -eq 0 ]; then
  echo "All probes passed. Confirm check-subscription v=${REFUND_RECOVERY_VERSION}, stripe-webhook v=${MENU_REFUND_VERSION} (explicit Menu Pass refund date), billing audit v=${BILLING_AUDIT_VERSION}, email status v=${EMAIL_STATUS_VERSION}, generation v=${GENERATION_VERSION} and unchanged baseline v=${EXPECTED_VERSION} in function logs."
else
  echo "${FAILURES} probe(s) failed."
  exit 1
fi
