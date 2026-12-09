# Eatae — Stripe Live Activation Guide (Sandbox-Only Status)

> **Current Status:** **Paddle is the live payment provider** (`PADDLE_API_KEY_LIVE`,
> `PADDLE_WEBHOOK_SECRET_LIVE`). **Stripe remains sandbox-only** (`STRIPE_SECRET_KEY_SANDBOX`,
> `STRIPE_WEBHOOK_SECRET_SANDBOX`). Live Stripe secrets (`STRIPE_SECRET_KEY_LIVE`,
> `STRIPE_WEBHOOK_SECRET_LIVE`) are intentionally absent from production secrets.
>
> Do not execute a Stripe live switch without explicit owner approval, a planned cutover window,
> and verified live secrets.

---

## 1. Current Payment Architecture (Code-Verified)

Eatae uses a provider-neutral payment layer backed by `public.payment_providers`,
`public.payment_routes`, and `public.catalog_prices` rather than legacy `app_settings` price IDs
or single-provider endpoints:

- **Active payment Edge Functions:**
  - `create-checkout` — resolves the route via `resolve_checkout_route` and dispatches to the
    registered adapter (`PaddlePaymentAdapter` or `StripePaymentAdapter`).
  - `payment-webhook` — unified webhook endpoint at
    `/functions/v1/payment-webhook/{stripe|paddle}/{live|sandbox}`, verifying provider signatures
    (`Stripe-Signature` / `Paddle-Signature`), ingesting idempotently via `ingest_payment_event`,
    and applying mutations under an advisory lock (`apply_payment_event`).
  - `manage-subscription`, `get-billing-status`, `get-payment-status`, `get-purchase-receipt`,
    `payment-reconcile`, `payment-health-check`, `sync-catalog`.
- **Retired legacy functions (404 NOT_FOUND):**
  `stripe-webhook`, `check-subscription`, `customer-portal`, `resume-subscription`,
  `verify-menu-purchase`, and `sync-stripe-price`.

---

## 2. Secret Names Required for Stripe Live vs. Current Production State

| Secret Name                     | Current Production State | Used By                                                                                                                        |
| ------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `PADDLE_API_KEY_LIVE`           | Configured (live)        | `create-checkout`, `manage-subscription`, `get-purchase-receipt`, `payment-reconcile`, `sync-catalog`                          |
| `PADDLE_WEBHOOK_SECRET_LIVE`    | Configured (live)        | `payment-webhook` (`/paddle/live`)                                                                                             |
| `STRIPE_SECRET_KEY_SANDBOX`     | Configured (sandbox)     | `create-checkout`, `manage-subscription`, `get-billing-status`, `get-purchase-receipt`, `payment-reconcile`, `payment-webhook` |
| `STRIPE_WEBHOOK_SECRET_SANDBOX` | Configured (sandbox)     | `payment-webhook` (`/stripe/sandbox`)                                                                                          |
| `STRIPE_SECRET_KEY_LIVE`        | **Absent** (intentional) | Required before enabling `stripe:live` in `ENABLED_PAYMENT_ROUTES`                                                             |
| `STRIPE_WEBHOOK_SECRET_LIVE`    | **Absent** (intentional) | Required by `payment-webhook` (`/stripe/live`); missing secret fails closed with `500 config_error`                            |
| `PAYMENT_LIVEMODE`              | Configured               | Selects live vs. sandbox adapter registration in Edge Functions                                                                |
| `ENABLED_PAYMENT_ROUTES`        | Configured               | Comma-separated `provider:environment` allowlist checked by `payment-webhook`                                                  |
| `PAYMENT_SANDBOX_USER_IDS`      | Configured               | Allowlist of user IDs permitted to use sandbox routes                                                                          |

_(Secret names only — never record secret values in git, logs, or docs.)_

---

## 3. Prerequisites to Enable `stripe:live` (If Approved Later)

Only the parts evidenced in current code are listed here:

1. **Stripe live catalog & `catalog_prices` sync:**
   Create live Stripe Products and Prices (`price_...`) for the active plans and sync them into
   `public.catalog_prices` via the admin-only `sync-catalog` Edge Function (which enforces
   `price_` prefix validation for `provider = 'stripe'` and prevents cross-product `provider_price_id`
   collisions). Do not reuse sandbox Stripe customer, subscription, or price IDs in live mode.
2. **Backend secrets (owner-set in Lovable Cloud → Backend → Secrets):**
   - Set `STRIPE_SECRET_KEY_LIVE`.
   - Configure a Stripe live webhook endpoint pointing to
     `https://<PROJECT_REF>.supabase.co/functions/v1/payment-webhook/stripe/live` and set its
     signing secret as `STRIPE_WEBHOOK_SECRET_LIVE`.
   - Add `stripe:live` to `ENABLED_PAYMENT_ROUTES` only after secrets and catalog entries are in
     place. If `stripe:live` is enabled while `STRIPE_WEBHOOK_SECRET_LIVE` is missing,
     `payment-webhook` fails closed with `500 config_error`.
3. **Database routing (`payment_routes` / `payment_providers`):**
   Update `public.payment_routes` and `public.payment_providers` so `resolve_checkout_route`
   routes intended markets/products to Stripe live, keeping existing Paddle live subscriptions
   readable by `manage-subscription`, `get-billing-status`, `get-purchase-receipt`, and
   `payment-reconcile`.
4. **Owner acceptance & rollback:**
   - Before opening live Stripe traffic broadly, the owner verifies one live purchase, webhook
     ingestion/application, receipt retrieval, and refund/revocation path.
   - To roll back, remove `stripe:live` from `ENABLED_PAYMENT_ROUTES` and revert
     `public.payment_routes` to Paddle live. Do not delete live `payments`, `payment_events`, or
     `billing_subscriptions` rows; keep them intact for `payment-reconcile` and audit history.

---

## 4. Static Billing ID Guard

`scripts/monetization/checkBillingIds.ts` (run via `bun run check:guards`) rejects hardcoded
provider price/product IDs in runtime source and Edge Functions outside test fixtures
(`src/__tests__/fixtures/monetization-seeds.json`). No production module imports that fixture.
