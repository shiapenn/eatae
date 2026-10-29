#!/usr/bin/env bash
# verify-edge-deploy.sh - Verifies deployed Supabase Edge Functions & Version Markers
# Usage: ./scripts/verify-edge-deploy.sh

set -euo pipefail

EXPECTED_VERSION="phase8-guestfix-v1"
BASE_URL="https://yityvtolpcpbmxqnddan.supabase.co/functions/v1"

echo "=========================================================="
echo "  Eatae Edge Function Deployment Verification Checklist   "
echo "  Target Project: yityvtolpcpbmxqnddan                     "
echo "  Expected Version: ${EXPECTED_VERSION}                   "
echo "=========================================================="
echo ""

# 1. Probe check-subscription & extract version marker
echo "[1/4] Probing check-subscription endpoint..."
TMP_RESP=$(mktemp)
trap 'rm -f "${TMP_RESP}"' EXIT
CS_HTTP=$(curl -s -o "${TMP_RESP}" -w "%{http_code}" -X POST "${BASE_URL}/check-subscription" -H "Content-Type: application/json" -d '{}' || true)
CS_BODY=$(cat "${TMP_RESP}")
echo "      HTTP Status: ${CS_HTTP}"
DEPLOYED_VERSION=$(echo "${CS_BODY}" | grep -o '"version":"[^"]*"' | cut -d':' -f2 | tr -d '"' || echo "unknown")
echo "      Deployed Version Marker: ${DEPLOYED_VERSION:-none}"

if [ "${DEPLOYED_VERSION}" = "${EXPECTED_VERSION}" ]; then
  echo "      ✅ check-subscription is running ${EXPECTED_VERSION}!"
else
  echo "      ⚠️  check-subscription is NOT running ${EXPECTED_VERSION} (Found: '${DEPLOYED_VERSION:-none}'). Run: supabase functions deploy check-subscription --project-ref yityvtolpcpbmxqnddan"
fi
echo ""

# 2. Probe verify-menu-purchase
echo "[2/4] Probing verify-menu-purchase endpoint..."
VMP_HTTP=$(curl -s -o /dev/null -w "%{http_code}" -X POST "${BASE_URL}/verify-menu-purchase" || true)
echo "      HTTP Status: ${VMP_HTTP}"
if [ "${VMP_HTTP}" = "401" ] || [ "${VMP_HTTP}" = "400" ]; then
  echo "      ✅ verify-menu-purchase is deployed and guarding auth (HTTP ${VMP_HTTP})!"
elif [ "${VMP_HTTP}" = "404" ]; then
  echo "      ❌ verify-menu-purchase returned 404 (NOT DEPLOYED). Run: supabase functions deploy verify-menu-purchase --project-ref yityvtolpcpbmxqnddan"
else
  echo "      Observed HTTP ${VMP_HTTP}"
fi
echo ""

# 3. Probe stripe-webhook
echo "[3/4] Probing stripe-webhook endpoint..."
SW_HTTP=$(curl -s -o /dev/null -w "%{http_code}" -X POST "${BASE_URL}/stripe-webhook" || true)
echo "      HTTP Status: ${SW_HTTP}"
if [ "${SW_HTTP}" = "400" ]; then
  echo "      ✅ stripe-webhook rejected request missing stripe-signature with 400 (Expected)."
elif [ "${SW_HTTP}" = "404" ]; then
  echo "      ❌ stripe-webhook returned 404 (NOT DEPLOYED). Run: supabase functions deploy stripe-webhook --project-ref yityvtolpcpbmxqnddan"
else
  echo "      Observed HTTP ${SW_HTTP}"
fi
echo ""

# 4. Probe create-checkout
echo "[4/4] Probing create-checkout endpoint..."
CC_HTTP=$(curl -s -o /dev/null -w "%{http_code}" -X POST "${BASE_URL}/create-checkout" || true)
echo "      HTTP Status: ${CC_HTTP}"
if [ "${CC_HTTP}" = "401" ] || [ "${CC_HTTP}" = "500" ]; then
  echo "      ✅ create-checkout is deployed and validating input/auth (HTTP ${CC_HTTP})."
elif [ "${CC_HTTP}" = "404" ]; then
  echo "      ❌ create-checkout returned 404 (NOT DEPLOYED). Run: supabase functions deploy create-checkout --project-ref yityvtolpcpbmxqnddan"
fi
echo ""

echo "=========================================================="
echo "  Next Step: Stripe Test Event Resend                     "
echo "=========================================================="
echo "1. Go to Stripe Dashboard -> Developers -> Webhooks:"
echo "   https://dashboard.stripe.com/test/webhooks"
echo "2. Open endpoint: ${BASE_URL}/stripe-webhook"
echo "3. Locate event for menu 693be929-0598-463d-a263-1870ebf9ddc9"
echo "   (Session: cs_test_a1fgyhLG8Qw41rv3rbnWddfCj3ryJtbjIhd0h1Ke4TNvRckdntJOrNRwpE)"
echo "4. Click 'Resend' to trigger fulfillment."
echo "5. Confirm the response code is 200 OK."
echo "=========================================================="
