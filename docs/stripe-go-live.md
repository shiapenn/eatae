# Eatae — settings-only Stripe live switch

Status: preparation only. Stripe remains sandbox. Do not execute until `GO STAGE 8` and owner confirmation of live secrets. Owner checkout verification on 2026-10-30 passed Home Chef monthly USD 7.99, Pro Host annual USD 169, and Menu Pass USD 2.99 (prices before the Nov 4, 2026 change to 9.99/99, 19.99/199 and 4.99); no additional sessions are needed.

## Prerequisites and snapshot

1. Owner approves legal retention/refund wording and payment cutover window. Disable new sales through reviewed offer settings during cutover; do not revoke existing paid Menu Pass access.
2. Record all current settings values/versions, offer toggles, currency, public return domain and secret **names**, never secret values. Preserve sandbox Stripe objects and webhook configuration for rollback.
3. In Stripe **live** mode create two Products and four recurring USD Prices: Home Chef monthly/annual, Pro Host monthly/annual. Verify amount/interval/active status and account identity. Existing sandbox subscription/customer IDs cannot be used against the live key; do not silently overwrite their records or map unknown products to a paid tier. Resolve sandbox subscriber handling explicitly before switching.
4. Confirm live customer portal settings, payment methods, public return URLs, receipts and tax settings. Avoid guided price sync: its `sync_subscription_price` RPC is absent in the production schema; UI failure is closed and cannot fabricate an ID.

## Configuration switch — owner-run only

- Replace all eight private `app_settings` entries using authorized, optimistic-lock setting operations with reason/history: `subscription.{home_chef,pro_host}.{monthly,annual}_price_id` and corresponding `_product_id`. Keep shared Products consistent within each tier. Update `_price_cents` display settings to the intended amounts and verify offer currency; Menu Pass uses `offers.menu_pass.price_cents`/currency with inline price data, not a hardcoded Price.
- Owner sets `STRIPE_SECRET_KEY` to the live key through Lovable Cloud Secrets. Never put it in code, logs, docs or a frontend environment variable.
- Configure the live Stripe endpoint using the exact deployed `stripe-webhook` URL shown by Cloud function tooling (do not guess it). Replace `STRIPE_WEBHOOK_SECRET` with that live endpoint's signing secret. Ensure async signature verification and deployed `phase10-v1` markers.
- Subscribe to the handler-supported checkout completion/async success/async failure/expiry, subscription created/updated/deleted, invoice paid/payment failed, charge refunded and dispute events; inspect the current handler event allowlist before configuring.
- Deploy changed functions only after settings/secrets are ready. Settings-only readers fail closed on absent, malformed or conflicting IDs; clients send tier/cycle, never Price IDs. No frontend code change is required for ID replacement.

## Owner acceptance before enabling sales

The owner performs one explicitly authorized live purchase, receipt and PDF download, then refund; verify return state, signed webhook delivery, correct paid amount/currency and refund revocation. Do not have the agent create an extra session or pay. Refunded/disputed passes lose recipe entitlement; already-deleted menus get the earlier seven-day unpaid deadline unless another paid pass remains. Re-enable reviewed sales toggles only after acceptance.

## Rollback

Disable new sales; restore reviewed sandbox settings and sandbox key/signing-secret **pair** using fresh expected versions and an audit reason; retain live webhook records and payments for reconciliation. Do not erase purchases, restore a refunded paid status, archive live Prices blindly, or reuse sandbox IDs with a live key. Verify free-tier fallback and existing receipts explicitly. Mismatched key/objects must remain an unavailable error, never a paid entitlement. No cleanup schedule or data wipe is part of this switch.

## Environment-value scan

Runtime source/function billing ID guard rejects concrete Stripe IDs outside test fixtures. Reviewed sandbox seeds were moved into `src/__tests__/fixtures/monetization-seeds.json`; extraction preserves those reviewed IDs, and no production module imports the fixture. Other retained literals: allowlisted Eatae origins/CORS/SEO, Google Places/Nominatim/currency endpoints, renderer/font endpoints, pinned SDK/API versions and seed/display amounts. These are integration or security contracts, not secret replacements. Private key and webhook-secret patterns yielded no runtime literal matches. Cloud-generated client configuration is not edited. Provider limits and public-domain changes require separate reviewed settings/config work; no live mode, settings or secrets changed here.
