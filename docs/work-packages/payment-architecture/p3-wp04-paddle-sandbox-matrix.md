# P3-WP04 — Paddle sandbox scenario matrix

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP02f, P3-WP03 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** both
- **Actor:** Antigravity, Owner

## Goal

Run the 23-scenario matrix in Paddle sandbox.

## Tasks

- [x] **First End-to-End Paddle Sandbox Menu Pass & Home Chef Monthly Purchases (2026-11-24):** `create-checkout` deployed (source SHA-256 `f2d90275...`) and frontend published. Real sandbox Menu Pass purchase succeeded (`txn_01m86hw093jrr2x32qta5esf58`, `payments.status = 'paid'` `543` cents / `44` tax, `payment_customers` `ctm_01m86hvzz1wk7j68fjvcc20ba8`, `entitlements.status = 'active'`, `customer.created` -> `200 ignored_unknown`, `transaction.completed` -> `200 processed`). Real sandbox Home Chef monthly purchase succeeded (`subscription.created`, `subscription.activated`, `transaction.completed` all `200 processed`, `/account/billing` accurate). Owner set quantity `1..1` on all five sandbox prices. Owner decision: the Paddle overlay stays for v1.
- [x] **Receipts & Neutral-Wording Items:**
  - [x] **Neutral wording (`PS4`, PR `#117` merged `79b46701`):** replaced remaining user-facing `"Stripe"` strings on checkout-return, pending-payment (`en.json`/`zh.json`), and `MenuView.tsx` purchase dialogs; legal pages and pricing/billing MoR disclosures staged in Phase 4 (`PY4` Draft PR `#139`, `PY5` Draft PR `#140`).
  - [x] **Paddle receipts (`P3-WP02g`, PR `#119` merged `bc97af37`, `PX1` PR `#130` merged `f30683ca`):** fetch short-lived transaction invoice PDF link on demand via Paddle `GET /transactions/{id}/invoice` (never store/cache in `payments.receipt_url`); client-side receipt URL memory cache expires after 5 minutes; **owner verified receipts now download a PDF on `/account/billing` and `/account/purchased-menus` (2026-11-25)**.
- [x] **Owner Dashboard-Driven Lifecycle & Refund Run (2026-11-25, all webhook events HTTP `200`):**
  1. **Pro Host upgrade:** `subscription.updated` + `transaction.completed` (prorated `$10.87`) both `processed`.
  2. **Scheduled cancel:** `subscription.updated` (`scheduled_change.action = 'cancel'`) `processed`.
  3. **Resume (remove scheduled cancel):** `subscription.updated` (`scheduled_change = null`) `processed`.
  4. **Immediate cancel:** `subscription.canceled` + `subscription.updated` both `processed`; final `billing_subscriptions.status = 'canceled'`, `/account/billing` shows Free plan.
  5. **Full refund of the Menu Pass:** `adjustment.created` -> `200 ignored_unknown`, `adjustment.updated` -> `200 processed` (later redelivery -> `200 duplicate_processed`); `payments` status `refunded` (`543`/`543`), `menu_pass` entitlement `revoked` (`revoked_reason = 'refund'`).
- [x] **Paddle Downgrade Policy (`P3-WP02d`, PR `#115` merged `8568dcad`):**
  - Derived strictly on the **server** from the current `billing_subscriptions` `(tier, billing_cycle)` and the target price resolved from `catalog_prices` (client `is_interval_downgrade` is accepted for backwards compatibility but ignored).
  - Any tier decrease (`pro_host -> home_chef`) **or** cycle decrease (`annual -> monthly`, including `home_chef annual -> pro_host monthly`) is blocked with HTTP `409` `{ code: "paddle_downgrade_unsupported" }` and gentle localized copy (`en.json` / `zh.json`).
  - Upgrades (`home_chef monthly -> pro_host monthly`, `home_chef monthly -> pro_host annual`, `home_chef monthly -> home_chef annual`, `pro_host monthly -> pro_host annual`) are allowed via `prorated_immediately`.
- [ ] **P5 Display-Only Follow-Up Item (Historical Subscription Payment Plan Label, traced in PT7):**
  - **Observation:** After upgrading a Home Chef monthly subscription to Pro Host monthly, the earlier Home Chef payment record on `/account/billing` displays `"Pro Host · Monthly"`.
  - **Root cause (display-only):** `useSubscriptionRefunds.ts` (`src/hooks/useSubscriptionRefunds.ts:44-90`) joins `payments` by `provider_subscription_id` to the mutable `billing_subscriptions.tier` and `billing_cycle` columns because `payments` does not snapshot plan tier/cycle at payment time. Amounts (`amount_cents`), refund totals, and entitlements are unaffected.
  - **Proposed P5 fix (medium):** Add nullable snapshot columns (`plan_tier`, `plan_billing_cycle` or `provider_price_id`) to `public.payments` stamped at checkout/webhook ingestion, and read them in `useSubscriptionRefunds.ts` with fallback to `billing_subscriptions` for legacy rows.

### Owner Sandbox Test Program — Stages E–H

- [x] **Stage E — Apply Migration `0050` (byte-identical to `0049`) & Deploy Functions + Frontend (2026-11-25):**
  - Applied `drizzle/migrations/0050_payment_refunds_accounting.sql` via Lovable Option B migration tool (commit `4eb713eb`, generating `0050_payment_refunds_accounting.sql`, `0050_snapshot.json`, journal entry `idx: 50`, and regenerated `src/integrations/supabase/types.ts`).
  - **Lovable Option B Artifacts Decision (PV2, PR `#124` merged `98ef8775`):** When Lovable's migration tool creates a new numbered migration (`0050`) byte-identical to an unapplied repo migration (`0049`), keep the actually-applied migration (`0050`) as the single canonical file and remove the duplicate (`0049`) so the repo journal and hosted DB stay 1:1.
  - Deployed `manage-subscription` (`40774b16...`), `get-purchase-receipt` (`cc78b4dd...`), and published frontend from `4eb713eb` (before `#119` merged; see deploy-runbook rule: **deploy only after Antigravity confirms every needed merge**).
- [x] **Stage F — In-App Manage & Receipts Verification (2026-11-25 — Manage Verified; Receipt Client Fix Merged in PX1 `#130`):**
  - **Passed:**
    - In-app Pro Host upgrade succeeded; downgrade blocked with gentle localized message (`409 paddle_downgrade_unsupported`).
    - After PV3 (`#125`), Paddle overlay works and Home Chef monthly purchase succeeded.
    - **In-app Paddle Cancel (scheduled, ends Dec 25), Resume, and immediate end all work with no redirect** (`#126` verified in sandbox).
  - **Findings & Fixes:**
    - **Overlay `allowQuantity` finding (confirmed via browser console):** Paddle returned HTTP `400` `"settings.allowQuantity (/data/settings/allow_quantity): validation.no_validation_set"`. Paddle rejects `allowQuantity` in checkout settings; the Paddle price quantity cap (`1..1`, enforced by `sync-catalog` and `checkPaddleCatalog.ts`) is the control that hides the quantity selector. Removed in PV3 (`#125` merged `2be629b7`).
    - **Staged P3 Item:** Re-test Paddle.js `allowLogout` in isolation in sandbox (never re-add `allowQuantity`).
    - **Receipt root cause & fix (`PX1`, PR `#130` merged `f30683ca`):** `get-purchase-receipt` (`p3-wp02g-v1`) worked end-to-end and returned HTTP `200` with a valid Paddle S3 pre-signed PDF URL (`https://s3.us-east-1.amazonaws.com/paddle-sandbox-invoice-service-pdfs/invoices/<id>/<uuid>/invoice_<n>_Eatae.pdf?X-Amz-...&response-content-disposition=attachment`, 1h TTL), but client `validReceiptUrl` (`src/lib/purchasedMenus.ts`) only allowed `stripe.com` / `*.stripe.com`, rejecting the S3 link, closing the tab, and showing `"Could not open your receipt"`. Fixed in `#130` (`f30683ca`): client accepts any credential-free `https:` URL from our authenticated function and navigates the opened tab without closing it on attachment downloads; provider host/bucket validation moved to the server (`stripe.com` / `*.stripe.com` for Stripe; `s3.<region>.amazonaws.com` + `paddle-sandbox-invoice-service-pdfs` in sandbox and `PADDLE_LIVE_INVOICE_BUCKETS` in live, plus sanitized error codes `paddle_not_configured`, `paddle_invoice_not_found`, `receipt_forbidden`, `paddle_api_unavailable` and `Ref:` toast).
    - **Go-Live Gate Added (`P3-WP05`):** Capture one real **live** Paddle invoice URL via `GET /transactions/{id}/invoice` and confirm/extend `PADDLE_LIVE_INVOICE_BUCKETS` in `supabase/functions/get-purchase-receipt/handler.ts`.
    - **Avatar ring on Free plan (`PW2` `#129` merged `94eeea69` — verified fixed by owner 2026-11-25):** Owner confirmed free plan displays stone-grey ring and Home Chef displays gold ring; Draft PR `#133` (`PX4`) closed without merging (`"not needed: ring verified by the owner"`).
- [x] **Stage G — Partial Refund Tests (2026-11-25, v1 Revoke Rule Confirmed):**
  - Two partial refunds (`100` + `150` cents) recorded 2 distinct rows in `public.payment_refunds` (`100`, `150`), `payments.refunded_amount_cents = 250`, `payments.status = 'refunded'`, and canceled the subscription per v1 rule.
- [ ] **Stage H — Declined Card, Receipts/Ring Verification & Renewal / `past_due` Tests (2026-11-25 – 2026-11-26):**
  - [x] **`payment-webhook` redeployed from `1b557fc9` (2026-11-26):** Lovable synced to `1b557fc9` and deployed `payment-webhook` (source SHA-256 `a2029381c11b0675c6a58eb5482c10a092a6416d9820557497b7f46761226678`), shipping `#127`, `#132` (`PX2`), `#138` (`PY2`), and `#137` (`PY3`/`PZ2` `attempts = 10` parking safeguard). Owner also set `PAYMENT_RECONCILE_SECRET` in Lovable Secrets.
  - [x] **In-app subscription lifecycle verified (2026-11-25):** In-app Paddle scheduled cancel, resume, and immediate end all work with no redirect (`#126`); in-app Pro Host upgrade succeeds; downgrade blocked with localized `409 paddle_downgrade_unsupported`.
  - [x] **Receipts verified fixed (2026-11-25):** Receipts download a PDF end-to-end on `/account/billing` and `/account/purchased-menus` (`#130` `PX1`).
  - [x] **Avatar ring verified across all three tiers (2026-11-25 – 2026-11-26):** Free (stone-grey), Home Chef (gold), and Pro Host (amber/orange) all verified by owner (`#129` `PW2`; Draft PR `#133` closed without merge).
  - [x] **Declined card at checkout -> `checkout.failed` processed + retry on same checkout (2026-11-25 – 2026-11-26):**
    - Test card `4000 0000 0000 0002`: Paddle overlay showed the bank decline message; Paddle delivered `transaction.payment_failed` (`evt_01m89hb5psf32q82xhxes5gfyz`, `origin: "api"`, `status: "ready"`, `subscription_id: null`, `payments[0].error_code: "declined"`, card `last4: "0002"`). Normalized to `checkout.failed` and processed (`#127` `0a87c012`, `PY2` `#138` `7d33281a` + real scrubbed fixture `#142` `189e6798`, deployed with `1b557fc9`).
    - Retry on the **same** checkout with `4000 0027 6000 3184` + 3DS paid the transaction: `payments` row `paid`, `billing_subscriptions` `active`, `subscription.created`, `subscription.activated`, and `transaction.completed` all `processed`. Earlier abandoned checkout became `expired` via cron.
  - [x] **Edit billing date modal behavior & proration credit hardening (`PX2` `#132` merged `dc7b21d4`, fixture `#136` merged `e291d684`):**
    - Confirmed in Paddle sandbox Edit billing date modal: when **"Charge for what's remaining of the current billing period?"** is **ON**, Paddle creates a prorated credit transaction (`txn_01m896vz2pnpzxnqh476jtqfjb`, `"Quantity: -1"`, net zero, no card charge and no decline); with the **default** date change (toggle OFF), the modal shows `"Next payment"` and `"Recurring payment $10.88"`.
    - Fixed in `PX2` (`#132` `dc7b21d4`) and covered by real scrubbed fixture `transaction-completed-proration-credit-app-01.json` (`#136` `e291d684`): `PaddlePaymentAdapter` maps non-positive `transaction.completed` events (negative/zero line quantities, zero/negative totals, negative tax) to `type: "unknown"` with a PII-free `PADDLE_EVENT_IGNORED` reason code (`no_positive_line_item`, `zero_quantity_line_item`, `zero_total`, `negative_total`, `negative_tax`).
  - [x] **Renewal script 30-minute offset requirement discovered & fixed (`R1` `#146` merged `03f7a7ec`):**
    - Preflight `GET /subscriptions/{id}` succeeded; `PATCH` with `next_billed_at` 2 minutes ahead returned HTTP `409 subscription_next_billed_at_too_soon` (`"must be at least 30 minutes from now"`). Updated `scripts/monetization/paddleSandboxRenewal.ts` default to `1860` seconds and minimum to `1800` seconds (30 minutes).
  - [ ] **Pending Sandbox Items (awaiting owner's `--offset-seconds 1860` run):**
    - [ ] **Real failed recurring renewal (pending):** Owner to run `scripts/monetization/paddleSandboxRenewal.ts --sub <sub_id> --offset-seconds 1860 --yes` on a `4000 0027 6000 3184` subscription and record the observed `transaction.payment_failed` (`origin: "subscription_recurring"` -> `200 ignored_unknown`), `subscription.past_due`, and `subscription.updated` (`status: "past_due"`).
    - [ ] **`past_due` billing banner & payment-method update (`P3-WP07`, pending):** Verify `/account/billing` renders the localized `past_due` warning banner and Update Payment Method flow per `docs/work-packages/payment-architecture/p3-wp06-wp07-sandbox-verification-kit.md`.
    - [ ] **Scheduled downgrade & early tier flip measurement (`P3-WP06`, pending):** Execute Runbook 1 in `docs/work-packages/payment-architecture/p3-wp06-wp07-sandbox-verification-kit.md` and record the `next_billed_at - subscription.updated.received_at` delta (up to 2 hours early in production).
  - **Deploy Verification Rule:** Every Lovable deploy must begin by syncing with latest `main` and reporting the exact commit SHA; deploys are verified by that commit SHA (stop immediately if it is older than `<expected SHA>`).
  - **Pending Redeploy List (after owner sign-off):**
    - `payment-reconcile` (deployed in Stage I below; `PAYMENT_RECONCILE_SECRET` now set by owner).
    - Frontend publish (ships `PY4` `#139`, `PY5` `#140`, and `R3` live switch together at go-live per `docs/work-packages/payment-architecture/p3-wp05-paddle-go-live-plan.md`).

- [ ] **Stage I — `payment-reconcile` Deploy, Manual Dry-Run Probe & `pg_cron` Schedule:**
  - **Owner secret setup (`PAYMENT_RECONCILE_SECRET` is NOT set yet):** Before Step I.1, the owner generates a random 32+ byte secret locally (e.g., `openssl rand -hex 32`) and sets `PAYMENT_RECONCILE_SECRET` himself in the Lovable Secrets UI (never ask Lovable to generate, set, or print secret values; never commit the secret). Confirm `PAYMENT_LIVEMODE` is `false` for sandbox testing and `PADDLE_API_KEY_SANDBOX` is present.
  - **Prerequisite (`supabase/config.toml`):** `payment-reconcile` MUST have `[functions.payment-reconcile]` with `verify_jwt = false` in `supabase/config.toml` (tracked in HOT DRAFT PR `#151`). Without `verify_jwt = false`, the Supabase Edge Gateway rejects `Authorization: Bearer <PAYMENT_RECONCILE_SECRET>` (not a Supabase JWT) with HTTP `401 Invalid JWT` before the function runs, and Lovable's deploy scanner can skip a newly added function folder that lacks a `config.toml` entry or explicit file path in the prompt.
  - **Step I.1 — Deploy `payment-reconcile` (Lovable prompt — run only AFTER `#151` is merged to `main` and the owner sets `PAYMENT_RECONCILE_SECRET` in Lovable Secrets):**
    > Sync with the latest `main` first and report the exact commit SHA; stop if it is older than `<expected SHA>`. Deploy the new Edge Function `payment-reconcile` from `supabase/functions/payment-reconcile/index.ts` (handler at `supabase/functions/payment-reconcile/handler.ts`) using its `[functions.payment-reconcile]` `verify_jwt = false` setting in `supabase/config.toml`. Do NOT modify or print any secret values (the owner sets `PAYMENT_RECONCILE_SECRET` himself in Lovable Secrets). Confirm the function is listed as deployed (not 404), report the deployed commit SHA and `verify_jwt` setting, and confirm `PAYMENT_RECONCILE_SECRET` and `PADDLE_API_KEY_SANDBOX` are present in the function environment (names only, never values).
    - **Verification check (unauthenticated probe must return HTTP `401` `{ code: "unauthorized", version: "p3-wp02f-v1" }` — NOT `404 NOT_FOUND`):**
      ```bash
      curl -i -X POST "https://yityvtolpcpbmxqnddan.supabase.co/functions/v1/payment-reconcile" \
        -H "Content-Type: application/json" \
        -d '{"limit": 10}'
      ```
  - **Step I.2 — Pre-flight Read-Only Inspection & First Manual Run (Dry-Run Check):**
    - Note: `payment-reconcile/handler.ts` (`p3-wp02f-v1`) only mutates rows that are actually settled (for `pending` payments older than 5 minutes) or drifted (for `active`/`trialing`/`past_due` subscriptions). Run the read-only inspection SQL first via Lovable `run_sql` to see the exact candidate set before invoking:
      ```sql
      -- Candidate stale pending payments (> 5 minutes old)
      SELECT id, provider, livemode, kind, provider_session_id, provider_payment_ref, status, created_at
      FROM public.payments
      WHERE livemode = false
        AND status = 'pending'
        AND created_at <= now() - interval '5 minutes'
      ORDER BY created_at ASC
      LIMIT 10;

      -- Candidate active / trialing / past_due subscriptions
      SELECT id, provider, livemode, provider_subscription_id, tier, billing_cycle, status, cancel_at_period_end, current_period_end, updated_at
      FROM public.billing_subscriptions
      WHERE livemode = false
        AND status IN ('active', 'trialing', 'past_due')
      ORDER BY updated_at ASC
      LIMIT 10;
      ```
    - **First manual invocation (owner runs with their `PAYMENT_RECONCILE_SECRET`; expects HTTP `200` with `{ ok: true, checkedPayments, repairedPayments, checkedSubscriptions, driftedSubscriptions, repairedSubscriptions, errors: 0, version: "p3-wp02f-v1" }`):**
      ```bash
      curl -sS -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/payment-reconcile" \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer <PAYMENT_RECONCILE_SECRET>" \
        -d '{"limit": 10}'
      ```
    - **Verification SQL (run via Lovable `run_sql` after manual invocation):**
      ```sql
      SELECT id, provider, provider_event_id, livemode, status, last_error, received_at, processed_at, normalized->>'type' AS normalized_type
      FROM public.payment_events
      WHERE provider_event_id LIKE 'reconcile:%'
      ORDER BY received_at DESC
      LIMIT 20;
      ```
  - **Step I.3 — Schedule Hourly `pg_cron` Job (Lovable prompt, after Step I.2 returns `errors: 0`):**
    - **Where the cron header secret lives:** In the SQL below, the `Authorization: Bearer <PAYMENT_RECONCILE_SECRET>` header is stored inside the `pg_cron` job definition (`cron.job.command`), which is readable by database admins / superusers only (never committed to git and never readable by `anon` or `authenticated` roles). **Supabase Vault note (`UNVERIFIED`):** Storing the token in Supabase Vault and reading `vault.decrypted_secrets` inside the `pg_cron` command would avoid keeping the plaintext token in `cron.job.command`, but agent Vault reads are blocked on this platform and whether `pg_cron` jobs in this hosted project can read `vault.decrypted_secrets` is **unverified**.
    - Owner supplies `<PROJECT_REF>` and `<PAYMENT_RECONCILE_SECRET>` directly in the Lovable `run_sql` session (never commit the secret in git or migrations):
    > Run the following SQL via `run_sql` to schedule `payment-reconcile-hourly` at minute 17 of every hour, then run the read-only `cron.job` verification query (redacting the Authorization header in the response):
    ```sql
    SELECT cron.unschedule('payment-reconcile-hourly')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'payment-reconcile-hourly');

    SELECT cron.schedule(
      'payment-reconcile-hourly',
      '17 * * * *',
      $$
      SELECT net.http_post(
        url := 'https://<PROJECT_REF>.supabase.co/functions/v1/payment-reconcile',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer <PAYMENT_RECONCILE_SECRET>'
        ),
        body := '{"limit": 50}'::jsonb
      );
      $$
    );
    ```
    - **Verification SQL (read-only — checks job registration and latest run status without exposing the secret):**
      ```sql
      SELECT jobid, jobname, schedule, active
      FROM cron.job
      WHERE jobname = 'payment-reconcile-hourly';

      SELECT jobid, runid, status, return_message, start_time, end_time
      FROM cron.job_run_details
      WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'payment-reconcile-hourly')
      ORDER BY start_time DESC
      LIMIT 5;
      ```

### Runbook Prompts (Lovable — Never Inside Migrations)

#### 1. PT3 — Apply Migration `0050` (Applied via Lovable Option B; Rollback)

> Apply `drizzle/migrations/0050_payment_refunds_accounting.sql` to our Supabase database (creates service-only `public.payment_refunds` with RLS and explicit `service_role` privileges, and replaces `public.apply_payment_event`). After applying, run two read-only checks: `SELECT to_regclass('public.payment_refunds');` and `SELECT pg_get_functiondef('public.apply_payment_event(uuid)'::regprocedure) ILIKE '%payment_refunds%';`.

Rollback:

> Re-apply `public.apply_payment_event(uuid)` from `drizzle/migrations/0047_apply_payment_cancel_at.sql`. Optionally run `DROP TABLE IF EXISTS public.payment_refunds;` only if no Paddle refund rows need retention.

#### 2. PU2(d) — Schedule `payment-reconcile` via `pg_cron` (Superseded by Stage I Above)

See **Stage I** above for the canonical runbook: the owner generates and sets `PAYMENT_RECONCILE_SECRET` himself in Lovable Secrets (never via a Lovable prompt), deploys `payment-reconcile` with the commit-SHA sync check, runs the Step I.2 pre-flight SQL + manual probe, and then schedules `payment-reconcile-hourly` via `run_sql` (the header secret lives in `cron.job.command`, readable by database admins only; Supabase Vault lookup from `pg_cron` is `UNVERIFIED`).

### Known Gap / Backlog (`P3-WP02h` — Do Not Start Yet)

- [ ] **`P3-WP02h` — Lost Renewal Payment Rows Are Not Repaired:** `payment-reconcile` (`P3-WP02f`) repairs stale `pending` payments and drifted `billing_subscriptions` rows, but a completely missed recurring renewal `transaction.completed` webhook has no pre-existing `pending` row in `public.payments` to trigger `getPayment`. Planned approach: list recent completed transactions per active subscription via Paddle `GET /transactions?subscription_id={id}&status=completed` (and Stripe `GET /v1/invoices?subscription={id}&status=paid`) and ingest any missing settled renewal transactions through `ingest_payment_event` + `apply_payment_event`.

### Read-Only Verification SQL (verified columns from `0036`–`0048`)

```sql
-- Subscriptions & entitlements (Steps 1–4)
SELECT id, user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status, cancel_at_period_end, cancel_at, canceled_at, current_period_end, updated_at
FROM public.billing_subscriptions
WHERE provider = 'paddle' AND livemode = false
ORDER BY updated_at DESC;

SELECT id, user_id, type, menu_id, tier, status, revoked_at, revoked_reason, source, payment_id, subscription_id, updated_at
FROM public.entitlements
ORDER BY updated_at DESC
LIMIT 10;

-- Menu Pass payment & refund state (Step 5)
SELECT id, user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, status, amount_cents, tax_cents, refunded_amount_cents, refund_id, refund_reason, paid_at, refunded_at
FROM public.payments
WHERE provider = 'paddle' AND livemode = false
ORDER BY created_at DESC;

-- Webhook events ledger (Steps 1–5)
SELECT id, provider, provider_event_id, livemode, status, attempts, last_error, received_at, processed_at, normalized->>'type' AS normalized_type
FROM public.payment_events
WHERE provider = 'paddle' AND livemode = false
ORDER BY received_at DESC
LIMIT 25;
```

### App-Originated Fixture Capture Procedure (`*-app-01.json`)

1. Open Paddle sandbox dashboard -> **Developer Tools -> Notifications -> Notification Logs**.
2. For each lifecycle event triggered by our app / dashboard run (`transaction.completed`, `subscription.created`, `subscription.activated`, `subscription.updated`, `subscription.canceled`, `adjustment.created`, `adjustment.updated`), copy the raw JSON request body.
3. Apply the architect-approved scrub rules before committing:
   - Replace buyer email with `buyer@example.test`
   - Replace buyer name / address / billing details PII with synthetic placeholders (`Test Buyer`, `123 Test St`)
   - Remove or replace any card holder name, card last4, expiry, or payment-method PII with synthetic values (`4242`, `12/2030`)
   - Preserve `custom_data` (`user_id`, `payment_id`, `kind`, `menu_id`), `id`/`event_id`/`event_type`, `status`, `items`, `details.totals`, and `scheduled_change` structure intact
4. Save under `docs/contracts/fixtures/paddle/` using filename pattern `*-app-01.json` (e.g., `transaction-completed-menu-pass-app-01.json`, `subscription-updated-upgrade-app-01.json`, `adjustment-refund-menu-pass-app-01.json`).

- [ ] New matrix scenarios added after first purchase:
  - [ ] Buyer tries `quantity > 1` in overlay -> must be impossible (`allowQuantity: false` in `Paddle.Initialize` / `Checkout.open` AND Paddle price `quantity.minimum === 1, quantity.maximum === 1` enforced by `sync-catalog` and `checkPaddleCatalog.ts`).
  - [ ] Buyer tries to change email in overlay ("Not you? Change") -> must be impossible (`allowLogout: false` in `Paddle.Initialize` / `Checkout.open`).
  - [ ] Home Chef sandbox purchase events observed end-to-end: `transaction.completed`, `subscription.created`, `subscription.activated` all `200 processed`, `billing_subscriptions` active, entitlement granted.
- [ ] **P4 Copy Item (Tax Disclosure):** Pricing copy must state `"plus tax where applicable"` because the Paddle overlay adds tax on top of catalog price (verified on first sandbox purchase: `$4.99 + $0.44 = $5.43`).
- [ ] Prerequisite (`PD4` `custom_data` capture round): runs after `P3-WP02c` and `P3-WP03` (before the sandbox matrix), capturing Menu Pass and Subscription flows through our own checkout so `custom_data.user_id` and `menu_id` are verified on `transaction.*`, `subscription.*`, and `adjustment.*` events (plus simulator-generated chargeback fixture clearly labelled `simulator-generated`).
- [ ] Retry timestamp observation (`P3-WP01d`): during the sandbox matrix, observe the `Paddle-Signature` `ts` timestamp on a real Paddle retry delivery against `DEFAULT_PADDLE_SIGNATURE_TOLERANCE_SECONDS` (`30` seconds) to confirm whether Paddle re-signs retries with a fresh `ts` or reuses the original timestamp.

## Exit gate

- [ ] All simulable scenarios pass and are recorded

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p3-wp04.md
