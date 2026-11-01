#!/usr/bin/env bash
# verify-edge-deploy.sh - Verifies deployed Edge Functions and the version marker.
# Usage: ./scripts/verify-edge-deploy.sh
#
# ## Modification Guide
# - Bump EXPECTED_VERSION together with FUNCTION_VERSION/log markers in supabase/functions.
# - Only unauthenticated probes: no checkout sessions, payments or data writes.
# - check-subscription returns its marker in the body; the others must reject anonymous
#   callers (their marker is printed in the function logs on every request).

set -uo pipefail

EXPECTED_VERSION="phase10-v2"
BASE_URL="https://yityvtolpcpbmxqnddan.supabase.co/functions/v1"
FAILURES=0

echo "Eatae Edge Function deployment check (expected ${EXPECTED_VERSION})"

TMP_RESP=$(mktemp)
trap 'rm -f "${TMP_RESP}"' EXIT
CS_HTTP=$(curl -s -o "${TMP_RESP}" -w "%{http_code}" -X POST "${BASE_URL}/check-subscription" \
  -H "Content-Type: application/json" -d '{}' || true)
DEPLOYED_VERSION=$(grep -o '"version":"[^"]*"' "${TMP_RESP}" | cut -d':' -f2 | tr -d '"' || true)
if [ "${DEPLOYED_VERSION}" = "${EXPECTED_VERSION}" ]; then
  echo "  PASS check-subscription HTTP ${CS_HTTP} version ${DEPLOYED_VERSION}"
else
  echo "  FAIL check-subscription HTTP ${CS_HTTP} version '${DEPLOYED_VERSION:-none}'"
  FAILURES=$((FAILURES + 1))
fi

# name:accepted anonymous status codes
for probe in \
  "stripe-webhook:400" \
  "export-menu:401" \
  "authorize-menu-export:401" \
  "delete-account:401" \
  "create-checkout:401 500" \
  "menu-content:401 400" \
  "get-purchase-receipt:401" \
  "delete-menu-permanently:401" \
  "customer-portal:401 500" \
  "purge-menu-exports:401 403"; do
  name="${probe%%:*}"
  expected=" ${probe#*:} "
  code=$(curl -s -o /dev/null -w "%{http_code}" -X POST "${BASE_URL}/${name}" \
    -H "Content-Type: application/json" -d '{}' || true)
  if [[ "${expected}" == *" ${code} "* ]]; then
    echo "  PASS ${name} rejects anonymous callers (HTTP ${code})"
  else
    echo "  FAIL ${name} HTTP ${code} (expected${expected% })"
    FAILURES=$((FAILURES + 1))
  fi
done

if [ "${FAILURES}" -eq 0 ]; then
  echo "All probes passed. Confirm '[... v=${EXPECTED_VERSION}]' lines in the function logs."
else
  echo "${FAILURES} probe(s) failed."
  exit 1
fi
