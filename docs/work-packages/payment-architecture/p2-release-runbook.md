# Phase 2 Maintenance-Window Release Runbook

- **Plan:** `docs/plans/payment-architecture.md` (sections 8.1, 8.2)
- **Migration rules:** `docs/plans/migration-conventions.md` (sections 1.1, 3.3, 3.4)
- **Actors:** **Owner** (Lovable chat prompts, Lovable Secrets UI, Stripe Dashboard), **Antigravity / Repo** (PR merges only; never invokes Lovable), **Lovable** (runs migrations, `run_sql`, deploys Edge Functions, publishes frontend)
- **Estimated Total Window Time:** ~35–50 minutes (`UNVERIFIED` — depends on Lovable build/deploy latency and Stripe sandbox smoke-test speed)

---

## 1. Preconditions (Must Be True Before Window Starts)

1. **Merged PRs on `main`:**
   - Phase 1 foundation (`0035`–`0040`, `supabase/seeds/01_payment_foundation.sql`)
   - P2-WP01 & P2-WP02 (`_shared/payments/core/**`, `_shared/payments/stripe/**` including PR #51)
   - P2-WP03 (`supabase/functions/payment-webhook/**`, PR #42)
   - P2-WP04a & P2-WP04b (`create-checkout`, `get-payment-status`, `get-purchase-receipt`, `manage-subscription`, `get-billing-status`, `sync-catalog`, `delete-account` update, plus `supabase/config.toml` entry PR)
   - P2-WP05 staged SQL (`drizzle/unapplied/p2_wp05_payment_cutover.sql`, `drizzle/unapplied/p2_wp05_rollback.sql`, PR #52)
   - P2-WP06 frontend cutover (`src/**`, architect-approved and merged)
   - P2-WP07 (`payment-reconcile`, if included in this window)
2. **Secrets Present in Lovable Platform UI (Secrets Tab — NEVER via chat or migrations; can be configured BEFORE the window):**
   - `ENABLED_PAYMENT_ROUTES` (e.g. `stripe:sandbox`)
   - `PAYMENT_SANDBOX_USER_IDS` (applies **only to Paddle sandbox**; comma-separated user UUIDs for Paddle sandbox gating)
   - `STRIPE_SECRET_KEY_SANDBOX` (and `STRIPE_SECRET_KEY_LIVE` when live is enabled; `create-checkout` also falls back to `STRIPE_SECRET_KEY`)
   - `STRIPE_WEBHOOK_SECRET_SANDBOX` (and `STRIPE_WEBHOOK_SECRET_LIVE` when live is enabled; `create-checkout` also falls back to `STRIPE_WEBHOOK_SECRET`)
   - `PADDLE_WEBHOOK_SECRET_SANDBOX` / `PADDLE_WEBHOOK_SECRET_LIVE` (when Paddle is enabled)
   - Platform-provided: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
3. **Stripe Sandbox Webhook Destination Configured (can be created BEFORE the window — the deployed spike answers `200` meanwhile):**
   - URL: `https://<project-ref>.supabase.co/functions/v1/payment-webhook/stripe-sandbox`
   - Explicit API version: **`2025-12-15.clover`**
   - 12 subscribed events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_succeeded`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`
   - Capture destination disabled; Sandbox Customer Portal configured with Eatae products/prices.

---

## 2. Ordered Maintenance-Window Steps

### Step 0 — Pre-Apply Database Audit (~5 min, Owner + Lovable)

Per `docs/plans/migration-conventions.md` §3.4, ask Lovable to run a single aggregated `jsonb` audit query via `run_sql` (never inspect secrets).

**Exact Lovable Prompt (`UNVERIFIED`):**

> Use `run_sql` (read-only) to return ONE aggregated `jsonb` object checking: (1) applied migrations count and latest tag in `drizzle.__drizzle_migrations`, (2) row counts in `payment_providers`, `payment_routes`, `catalog_prices`, `payments`, `billing_subscriptions`, `entitlements`, and `payment_events`, and (3) existing `pg_cron` job names in `cron.job`. Return the single JSON object only.

**Verification Query:**

```sql
SELECT jsonb_build_object(
  'latest_migration', (SELECT tag FROM drizzle.__drizzle_migrations ORDER BY id DESC LIMIT 1),
  'providers', (SELECT count(*) FROM public.payment_providers),
  'routes', (SELECT count(*) FROM public.payment_routes),
  'catalog_prices', (SELECT count(*) FROM public.catalog_prices),
  'payments', (SELECT count(*) FROM public.payments),
  'billing_subscriptions', (SELECT count(*) FROM public.billing_subscriptions),
  'entitlements', (SELECT count(*) FROM public.entitlements),
  'payment_events', (SELECT count(*) FROM public.payment_events),
  'cron_jobs', (SELECT COALESCE(jsonb_agg(jsonb_build_object('jobname', jobname, 'schedule', schedule, 'active', active)), '[]'::jsonb) FROM cron.job)
) AS pre_apply_audit;
```

**Gate:** Confirm `providers >= 1`, `catalog_prices >= 5` (if 0, run `supabase/seeds/01_payment_foundation.sql` via `run_sql` before Step 1).

---

### Step 1 — Promote & Apply Cutover Migration (~5–10 min, Repo + Owner + Lovable)

1. **Repo (Antigravity / Owner):** Move the staged cutover file into the active migration queue and register it in `drizzle/migrations/meta/_journal.json`:
   - `git mv drizzle/unapplied/p2_wp05_payment_cutover.sql drizzle/migrations/0041_p2_wp05_payment_cutover.sql`
   - Add `idx: 41`, `tag: "0041_p2_wp05_payment_cutover"` to `drizzle/migrations/meta/_journal.json`
   - Merge to `main` (with architect approval because `drizzle/migrations/**` and `drizzle/migrations/meta/**` are hot files).
2. **Owner -> Lovable Prompt (`UNVERIFIED`):**

> Sync from GitHub `main` and apply pending Drizzle migrations through `0041_p2_wp05_payment_cutover`. Do not run any `INSERT`/`UPDATE` statements outside the migration tool. After apply, run a single `run_sql` check returning `pg_get_functiondef` hashes or `proname` for `get_effective_limits`, `consume_usage_quota_for`, `refund_eligibility_for`, and `expire_stale_pending_purchases`.

**Per-Step Verification Query:**

```sql
SELECT jsonb_build_object(
  'applied_0041', EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE tag = '0041_p2_wp05_payment_cutover'),
  'expire_noop', public.expire_stale_pending_purchases(),
  'functions_present', (
    SELECT jsonb_agg(p.proname ORDER BY p.proname)
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('get_effective_limits', 'consume_usage_quota_for', 'refund_eligibility_for', 'expire_stale_pending_purchases')
  )
) AS step1_verify;
```

---

### Step 2 — Schedule Neutral Cron Jobs & Unschedule Legacy Job via `run_sql` (~3 min, Owner + Lovable)

Per the zero-data-statements rule (`docs/plans/migration-conventions.md` §3.3), `cron.schedule` and `cron.unschedule` run via Lovable `run_sql`, never inside a migration file.

**Exact Lovable Prompt (`UNVERIFIED`):**

> Run these `cron.unschedule` and `cron.schedule` statements via `run_sql` and return the resulting `cron.job` rows as one `jsonb` array:

```sql
SELECT cron.unschedule('expire-stale-pending-purchases')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-stale-pending-purchases');

SELECT cron.schedule('expire-stale-pending-payments', '0 * * * *', $$SELECT public.expire_stale_pending_payments();$$);
SELECT cron.schedule('retry-failed-payment-events', '*/5 * * * *', $$SELECT public.retry_failed_payment_events();$$);
SELECT cron.schedule('purge-payment-event-payloads', '15 3 * * *', $$SELECT public.purge_payment_event_payloads();$$);
```

**Per-Step Verification Query:**

```sql
SELECT jsonb_agg(jsonb_build_object('jobname', jobname, 'schedule', schedule, 'active', active) ORDER BY jobname) AS cron_verify
FROM cron.job
WHERE jobname IN ('expire-stale-pending-purchases', 'expire-stale-pending-payments', 'retry-failed-payment-events', 'purge-payment-event-payloads');
```

---

### Step 3 — Deploy Edge Functions (~5–10 min, Owner + Lovable)

Keep all legacy function names (`verify-menu-purchase`, `customer-portal`, `resume-subscription`, `check-subscription`, `stripe-webhook`) deployed until Step 4 completes so live clients never hit a 404.

**Exact Lovable Prompt (`UNVERIFIED`):**

> Deploy the following Supabase Edge Functions from `main` using `supabase/config.toml`: `payment-webhook`, `create-checkout`, `get-payment-status`, `get-purchase-receipt`, `manage-subscription`, `get-billing-status`, `sync-catalog`, `delete-account`, and `payment-reconcile`. Confirm each deployed function's `verify_jwt` setting matches `supabase/config.toml`.

**Per-Step Verification:** Confirm `payment-webhook/stripe-sandbox` responds `400`/`401` (signature error, not `404`) on an unsigned `POST`, and `get-payment-status` returns `401` without a JWT (not `404`).

---

### Step 4 — Publish Frontend (~5 min, Owner + Lovable)

**Exact Lovable Prompt (`UNVERIFIED`):**

> Publish the latest synced `main` frontend build to production, verify the build meta tag matches the `main` commit SHA, and confirm no console or runtime errors on `/pricing` and `/checkout-return`.

---

### Step 5 — Sandbox Smoke Test (~10 min, Owner)

Run with a sandbox test user (note: `PAYMENT_SANDBOX_USER_IDS` applies only to Paddle sandbox; Stripe sandbox uses `stripe:sandbox` route / sandbox keys):

1. **Menu Pass Purchase:** Unlock one saved menu via `/pricing` or menu paywall -> confirm Stripe Checkout redirect -> `/checkout-return?payment_id=<uuid>` polls `get-payment-status` and unlocks full recipes -> click Receipt (`get-purchase-receipt`) and confirm Stripe receipt URL opens.
2. **Subscription Purchase:** Subscribe to Home Chef Monthly -> confirm redirect & return -> confirm `get_effective_limits()` returns Home Chef limits and Billing page shows active subscription.
3. **Refund Verification:** Issue a refund in Stripe Sandbox Dashboard for the Menu Pass (or subscription) -> confirm `charge.refunded` arrives at `payment-webhook/stripe-sandbox` -> verify `payments.status = 'refunded'` and `entitlements.status = 'revoked'`.

**Smoke-Test Verification Query (via Lovable `run_sql`):**

```sql
SELECT jsonb_build_object(
  'recent_payments', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'status', status, 'amount_cents', amount_cents, 'receipt_present', receipt_url IS NOT NULL) ORDER BY created_at DESC), '[]'::jsonb)
    FROM (SELECT id, kind, status, amount_cents, receipt_url, created_at FROM public.payments ORDER BY created_at DESC LIMIT 5) p
  ),
  'recent_entitlements', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('kind', kind, 'status', status, 'tier', tier) ORDER BY updated_at DESC), '[]'::jsonb)
    FROM (SELECT kind, status, tier, updated_at FROM public.entitlements ORDER BY updated_at DESC LIMIT 5) e
  ),
  'recent_events', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('provider_event_id', provider_event_id, 'status', status, 'event_type', normalized->>'type') ORDER BY received_at DESC), '[]'::jsonb)
    FROM (SELECT provider_event_id, status, normalized, received_at FROM public.payment_events ORDER BY received_at DESC LIMIT 10) ev
  )
) AS smoke_test_verify;
```

---

## 3. Sandbox Data Cleanup (Before Enabling Live Mode)

Before enabling the live Stripe route (`stripe:live`) in `ENABLED_PAYMENT_ROUTES`:

1. Delete sandbox rows (`livemode = false`) from `payment_events`, `payments`, `billing_subscriptions`, `payment_customers`, and sandbox-granted rows in `entitlements` (which has no `livemode` column — filter by sandbox user IDs or `created_at` before go-live timestamp).
2. Clear legacy sandbox rows from `menu_purchases`, `subscriptions`, `subscription_starts`, `subscription_refunds` if any were created during earlier tests.
3. Mirror Sandbox Customer Portal & Webhook Destination (`2025-12-15.clover`, 12 events) in Stripe Live Mode and set `STRIPE_SECRET_KEY_LIVE`, `STRIPE_WEBHOOK_SECRET_LIVE`, and `ENABLED_PAYMENT_ROUTES=stripe:live` in Lovable Secrets UI.

---

## 4. Rollback Per Step

- **Step 4 (Frontend Publish):** In Lovable, revert/re-publish the previous production deployment snapshot (`UNVERIFIED` UI action name).
- **Step 3 (Edge Functions):** Re-deploy the previous commit's edge functions; legacy function names (`verify-menu-purchase`, `customer-portal`, `resume-subscription`, `check-subscription`) remain intact throughout the window.
- **Step 2 (Cron Jobs):** Run via `run_sql`:
  ```sql
  SELECT cron.unschedule('expire-stale-pending-payments');
  SELECT cron.unschedule('retry-failed-payment-events');
  SELECT cron.unschedule('purge-payment-event-payloads');
  SELECT cron.schedule('expire-stale-pending-purchases', '0 * * * *', $$SELECT public.expire_stale_pending_purchases();$$);
  ```
- **Step 1 (Cutover Migration):** Apply `drizzle/unapplied/p2_wp05_rollback.sql` via `run_sql` (restores exact `0012`/`0020`/`0023` definitions of `get_effective_limits`, `consume_usage_quota_for`, `refund_eligibility_for`, and `expire_stale_pending_purchases`).
