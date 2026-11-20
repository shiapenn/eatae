# P2-WP03 — Unified payment-webhook

- **Plan:** `docs/plans/payment-architecture.md` (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP01, P1-WP06 (frozen contract, gated on P0-WP05 fixtures), P0-WP05 (Paddle fixtures deferral deadline) · **Estimate:** 1.5 days
- **Status:** done
- **Gate type:** both
- **Actor:** Antigravity (code), Lovable (deploy), Owner (Stripe dashboard)

---

## 1. Goal

Ship the unified `payment-webhook` Edge Function to replace legacy per-provider webhooks with strict runtime independence, path-based routing, environment isolation, atomic database ingest/apply, and rigorous security boundaries.

> [!IMPORTANT]
> **Hard Gates Before Production Deployment:**
>
> 1. P1-WP06 frozen contract guard merged and active.
> 2. P0-WP05 Stripe sandbox fixtures (Task O / PR #39) and Paddle sandbox fixtures captured and validated against contract test suites.
> 3. Zero dependency on runtime globals or ambient platform state.
> 4. `verify_jwt = false` explicitly configured for `payment-webhook` in `supabase/config.toml`.
> 5. Owner sign-off on secret values and webhook re-pointing.

---

## 2. Architecture & Request Pipeline

### 2.1 Path Routing & Environment Resolution

The webhook receives requests routed by path suffix:

- `/payment-webhook/<provider>` → environment: `live`
- `/payment-webhook/<provider>-sandbox` → environment: `sandbox`

Supported route paths:

- `/payment-webhook/stripe` (live mode)
- `/payment-webhook/stripe-sandbox` (sandbox mode)
- `/payment-webhook/paddle` (live mode)
- `/payment-webhook/paddle-sandbox` (sandbox mode)

### 2.2 Environment Enabling (Per Provider)

There is ONE Supabase project and database shared by preview and production (`docs/plans/payment-architecture.md:709`). "Staging defaults to sandbox" does not exist. Environment enabling is defined per provider:

- **Stripe:** Sandbox enabled for all users now (`Eatae Sandbox`, `livemode: false`). Live mode enabled only at production launch.
- **Paddle:** Sandbox enabled strictly for users in the `PAYMENT_SANDBOX_USER_IDS` allowlist; live mode disabled until Phase 3 go-live.
- **Feature Gating Setting:** Configured via setting for `provider:environment` pairs (default empty). If a route or environment is disabled or not allowlisted:
  - Returns HTTP `200` with JSON body `{"status":"ignored_disabled"}` (never HTTP 403, preventing external providers from disabling webhook destinations or flooding retries).

### 2.3 Secret Management & Injected Credentials

Secrets follow the strict naming convention:
`<PROVIDER>_WEBHOOK_SECRET_<ENV>`

- `STRIPE_WEBHOOK_SECRET_SANDBOX`
- `STRIPE_WEBHOOK_SECRET_LIVE`
- `PADDLE_WEBHOOK_SECRET_SANDBOX`
- `PADDLE_WEBHOOK_SECRET_LIVE`

Secrets are read in the function entry point (`index.ts`) from environment variables and injected into pure adapter instances. Secrets are never logged or exposed in error messages.

### 2.4 Explicit Stripe Destination API Version

When the owner creates or updates the Stripe webhook endpoint in Stripe Sandbox (Workbench/Dashboard), the destination must be created with explicit API version:
`"api_version": "2025-12-15.clover"`
(Matching the pinned Clover version verified across adapter contracts, not the account default).

### 2.5 Request Pipeline & Execution Order

1. **HTTP Guardrails:**
   - POST method only (non-POST returns `405 Method Not Allowed` with `Allow: POST` header).
   - Content-Type verification (rejects non-json / unsupported types with `415 Unsupported Media Type`).
   - 1 MB body size cap (exceeded payloads return `413 Payload Too Large`).
   - No CORS headers exposed on webhook endpoints.
2. **Correlation ID & Structured Logging:**
   - Request-bound correlation ID generated for every invocation.
   - Redacted operational logging: logs provider, environment, length, and sha256 hash. Never logs raw payload bodies, customer emails, PII, or secret keys.
3. **Signature & Normalization:**
   - Pure adapter instance executes `verifyAndNormalize(rawBody, headers)`.
   - Projects normalized event via `projectNormalizedPaymentEvent`.
4. **Livemode Verification:**
   - If an incoming Stripe payload's `livemode` does not match the route environment (e.g. `livemode: true` received on a sandbox endpoint), the handler raises `EnvironmentMismatchError`.
5. **Database Ingestion & Atomic Application:**
   - Transforms event via `toIngestParams`.
   - Calls `public.ingest_payment_event(p_provider, p_provider_event_id, p_livemode, p_raw, p_normalized)`.
   - If the event is newly received (`is_new = true`), immediately invokes `public.apply_payment_event(v_event_id)`.
6. **Duplicate Handling:**
   - **Processed Duplicate:** If `ingest_payment_event` returns `is_new = false` and `status = 'processed'`, returns HTTP `200` immediately with `{"status":"duplicate_processed"}`.
   - **Received or Failed Duplicate:** If `ingest_payment_event` returns `is_new = false` and `status IN ('received', 'failed')`, the handler re-applies the event immediately via `public.apply_payment_event(v_event_id)` and returns HTTP `200`.

---

## 3. Response Status Code Mapping

The webhook returns deterministic HTTP status codes to govern provider retries:

| Error / Condition                      | HTTP Code                    | Response Body                                                   | Provider Retry Behavior         |
| -------------------------------------- | ---------------------------- | --------------------------------------------------------------- | ------------------------------- |
| Success (newly processed)              | `200 OK`                     | `{"status":"processed","eventId":"..."}`                        | Acknowledged; no retry          |
| Duplicate (already processed)          | `200 OK`                     | `{"status":"duplicate_processed"}`                              | Acknowledged; no retry          |
| Duplicate (re-applied received/failed) | `200 OK`                     | `{"status":"reapplied","eventId":"..."}`                        | Acknowledged; no retry          |
| Disabled Provider or Environment       | `200 OK`                     | `{"status":"ignored_disabled"}`                                 | Acknowledged; no retry          |
| Non-allowlisted Sandbox User           | `200 OK`                     | `{"status":"ignored_disabled","reason":"user_not_allowlisted"}` | Acknowledged; no retry          |
| Unknown Event Type                     | `200 OK`                     | `{"status":"ignored_unknown"}`                                  | Acknowledged; no retry          |
| `SignatureVerificationError`           | `400 Bad Request`            | `{"error":"invalid_signature"}`                                 | Client error; provider alerts   |
| `EnvironmentMismatchError`             | `400 Bad Request`            | `{"error":"environment_mismatch"}`                              | Client error; loud security log |
| `Method Not Allowed`                   | `405 Method Not Allowed`     | `{"error":"method_not_allowed"}`                                | Client error (`Allow: POST`)    |
| `Payload Too Large` (> 1 MB)           | `413 Payload Too Large`      | `{"error":"payload_too_large"}`                                 | Client error                    |
| `Unsupported Media Type`               | `415 Unsupported Media Type` | `{"error":"unsupported_media_type"}`                            | Client error                    |
| `ValidationError`                      | `500 Internal Server Error`  | `{"error":"validation_error"}`                                  | Provider retries delivery       |
| `ProviderLookupError`                  | `500 Internal Server Error`  | `{"error":"provider_lookup_error"}`                             | Provider retries delivery       |
| Database / Transport Failure           | `500 Internal Server Error`  | `{"error":"service_unavailable"}`                               | Provider retries delivery       |

---

## 4. Platform Delivery & Lovable Handover Rules

Per `docs/plans/payment-architecture.md` (section 8.1) and `docs/plans/migration-conventions.md`:

- **Code & Repository:** Authored in external IDE, merged to `main` via GitHub pull requests. Pushing code or `.sql` files to GitHub deploys nothing to the hosted Supabase project.
- **Edge Function Deployment:** Deployed exclusively via Lovable chat prompt:
  ```
  Deploy payment-webhook
  ```
- **Function Configuration:** `verify_jwt = false` configured in `supabase/config.toml` under `[functions.payment-webhook]`, taking effect upon the next Lovable deploy.
- **Secrets Management:** Secrets are added exclusively via Lovable Platform UI (**Settings** → **Secrets**). Secret values never appear in chat or git.
- **Database Migrations:** Applied as atomic batches via Lovable migration tooling / Drizzle Kit triggered by trailing marker migrations (DL14).
- **Scheduled Background Retries:** Automated retries via `pg_cron` for `public.retry_failed_payment_events()` are scheduled in P2-WP05 (`cutover-migration.md`). Until P2-WP05 deploys, event retries are triggered manually via `SELECT public.retry_failed_payment_events()`.

---

## 5. Go-Live Hygiene & Entitlement Invariants

- **Entitlements Table Invariant:**
  `public.entitlements` has NO `livemode` column. Both test and live payments grant rows into `public.entitlements`.
- **Pre-Cutover Cleanup Requirement:**
  Before live transactions are enabled (`livemode: true`):
  1. All test rows in `payment_events`, `payments`, and `billing_subscriptions` (`livemode = false`) must be cleared or archived.
  2. All test entitlements in `public.entitlements` created during sandbox testing (`source = 'payment'` or `source = 'subscription'`) must be ended (`status = 'ended'`) or purged.
  3. Catalog queries (`get_public_catalog`) must query `p_livemode = true`.
  4. The live webhook endpoint `/payment-webhook/stripe` is activated with `STRIPE_WEBHOOK_SECRET_LIVE`.

---

## 6. Owner Sign-Off Checklist

- [ ] Stripe Sandbox destination (`/functions/v1/payment-webhook/stripe-sandbox`) and live destination (`/functions/v1/payment-webhook/stripe`) created with explicit API version `2025-12-15.clover` and the 12 events used by the capture destination (`checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_succeeded`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`).
- [x] Stripe Sandbox Customer Portal configuration lists Eatae catalog products and prices (`prod_UWA3t7dfBdeAFk` Home Chef monthly `price_1UXuf9FuRDRxvkauLjVfbNB2` & annual `price_1UXufiFuRDRxvkauPW0eBfbT`; `prod_UWA4cFTeDYuKxm` Pro Host monthly `price_1UXugQFuRDRxvkauOcTBKX0T` & annual `price_1UXugdFuRDRxvkaufeRxhglk`) under `"Customers can switch plans"` (dashboard label `UNVERIFIED`) — **sandbox DONE** (owner confirmed plan changes work in the app after a hard refresh; Stripe capture destination is disabled). Mirror to live before Stripe go-live.
- [ ] Secrets added to Lovable platform: `STRIPE_WEBHOOK_SECRET_SANDBOX` and `STRIPE_WEBHOOK_SECRET_LIVE`.
- [ ] Webhook URL configured in provider dashboard:
      `https://<project-ref>.supabase.co/functions/v1/payment-webhook/stripe-sandbox`
- [ ] Existing Stripe test endpoint re-pointed to unified webhook (no duplicate delivery).
- [ ] Go-live sandbox data cleanup verified before real money processing (sandbox Stripe and Paddle `livemode: false` rows and sandbox-granted `entitlements` rows cleared or excluded before real money flows).

## Evidence

### Scenario Matrix (Stripe Sandbox, Accounts B & D)

| #   | Cell                                                  | Expected                                                                                                                                                                                                            | Evidence                                                                                                                                                                                                                                                                                      |
| --- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4   | Immediate cancel from Stripe Dashboard (twice)        | `customer.subscription.deleted` transitions `billing_subscriptions` to `canceled` and ends active entitlement; `/pricing` and Billing agree (`Free`)                                                                | **PASS** (`03acca86` + `a2a2bef5` / `sub_1Ud4dDFuRDRxvkau8GPkxVjd`, verified twice live)                                                                                                                                                                                                      |
| 5   | Executor proof (full refund `$99` payment `a2d5494d`) | `payments.status=refunded`, `refunded_amount_cents=9900`, `billing_subscriptions=canceled`, entitlement revoked, `payment-webhook` issues `DELETE /v1/subscriptions/...`                                            | **PASS** (Request `req_nkQmWQkb1unjeD`, Idempotency-Key `cancel_sub:8a58047e-ff03-494e-864b-7657fc3fa28f:sub_1UckwMFuRDRxvkau9y3ZBYO0`, `billing_subscriptions a641b8ac` canceled, app Free)                                                                                                  |
| 7   | Dispute (`4000 0000 0000 0259`)                       | `payments.status=disputed` (`8d5d9ca7`); entitlement revoked (`dispute`); return page shows disputed review state                                                                                                   | **PASS** (data PASS live; return-page UI fixed by AY1)                                                                                                                                                                                                                                        |
| 15b | Test clock (Account D): renewal, past due, recovery   | Renewal (`invoice.paid` -> `payment.succeeded`), past due (`status='past_due'`, entitlement active, `"Payment past due"` + `Update payment method`), recovery (`Charge customer` -> `status='active'`, notice gone) | **PASS** (Account D `cus_VenJKgepM5fZIa` / `8d5e69a0-d03f-44cd-93af-cacfb1fb7ba7`: renewal `0816c912` paid 999 w/ receipt, `2027-01-19`; `past_due` w/ entitlement active, `"Payment past due"`, invoice Retrying; recovery `c5b7dbb4` paid w/ receipt, `active`, notice gone; clock deleted) |
