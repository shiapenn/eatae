# Phase 2 Maintenance-Window Release Runbook

- **Plan:** `docs/plans/payment-architecture.md` (sections 8.1, 8.2)
- **Migration rules:** `docs/plans/migration-conventions.md` (sections 1.1, 3.3, 3.4)
- **Actors:** **Owner** (Lovable chat prompts, Lovable Secrets UI, Stripe Dashboard), **Antigravity / Repo** (PR merges only; never invokes Lovable), **Lovable** (runs migrations, `run_sql`, deploys Edge Functions, publishes frontend)
- **Estimated Total Window Time:** ~35–50 minutes (`UNVERIFIED` — depends on Lovable build/deploy latency and Stripe sandbox smoke-test speed)

---

## 1. Preconditions (Must Be True Before Window Starts)

> **Operational Rule (PV7 + PZ4 lessons, 2026-11-26):** **Deploy only after Antigravity confirms every needed merge on `main`, and verify every deploy by the exact `main` commit SHA reported by Lovable after syncing.** Deploying from an intermediate commit (such as `4eb713eb` before PR `#119` merged, or `18978ee4` before `#127`/`#132`/`#138`) ships stale Edge Functions or frontend code and forces a second deploy cycle. Every Lovable deploy prompt must begin with: `"Sync with the latest main first and report the exact commit SHA; stop if it is older than <expected SHA>."`

1. **Merged PRs on `main`:**
   - Phase 1 foundation (`0035`–`0040`, `supabase/seeds/01_payment_foundation.sql`)
   - P2-WP01 & P2-WP02 (`_shared/payments/core/**`, `_shared/payments/stripe/**` including PR #51)
   - P2-WP03 (`supabase/functions/payment-webhook/**`, PR #42)
   - P2-WP04a & P2-WP04b (`create-checkout`, `get-payment-status`, `get-purchase-receipt`, `manage-subscription`, `get-billing-status`, `sync-catalog`, `delete-account` update, plus `supabase/config.toml` entry PRs)
   - P2-WP05 staged SQL (`drizzle/unapplied/p2_wp05_payment_cutover.sql`, `drizzle/unapplied/p2_wp05_rollback.sql`, PR #52 & PR #59)
   - P2-WP06 frontend cutover (`src/**`, PR #62 — architect-approved and merged at window start)
2. **Hosted Pre-Flight Facts (Verified via Owner Read-Only Audit):**
   - **Applied migrations:** `41` applied, latest tag `0040_payment_foundation_queue_marker`; **next migration prefix is `0041`** (`idx: 41`).
   - **Neutral foundation rows:** `payment_providers = 2`, `payment_routes = 2`, `catalog_prices = 5`; `payments`, `billing_subscriptions`, `entitlements`, `payment_events` all `0`.
   - **Legacy rows:** `subscriptions = 4` rows, `menu_purchases = 6` rows (sandbox test data; **ignored after cutover** — the owner re-buys during the Step 5 smoke test).
   - **Active `pg_cron` jobs:** `eatae-pending-expiry` (`0 * * * *`, active, `SELECT public.expire_stale_pending_purchases();`), `eatae-menu-purge` (`10 1 * * *`, active), `eatae-export-cleanup` (`30 2 * * 0`, active).
   - **Deployed Edge Functions (24):** `admin-menu-content`, `authorize-menu-export`, `check-email-status`, `check-subscription`, `cleanup-draft-menus`, `consume-quota`, `create-checkout`, `customer-portal`, `delete-account`, `delete-menu-permanently`, `export-menu`, `generate-menu`, `get-purchase-receipt`, `menu-content`, `menu-og`, `payment-webhook`, `purge-menu-exports`, `reset-weekly-counters`, `resume-subscription`, `shared-menu`, `stripe-webhook`, `submit-feedback`, `sync-stripe-price`, `verify-menu-purchase`.
3. **Secrets Present in Lovable Platform UI (Secrets Tab — NEVER via chat or migrations):**
   - **Already created for Sandbox:** `STRIPE_SECRET_KEY_SANDBOX`, `STRIPE_WEBHOOK_SECRET_SANDBOX`, `ENABLED_PAYMENT_ROUTES=stripe:sandbox`.
   - **Legacy secrets (keep until legacy functions are retired):** `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (Lovable-badged; legacy functions still use them — **never delete anything with the Lovable badge**).
   - **Paddle (only if Paddle is enabled):** `PAYMENT_SANDBOX_USER_IDS` (applies **only to Paddle sandbox**; comma-separated user UUIDs for Paddle sandbox gating), `PADDLE_WEBHOOK_SECRET_SANDBOX` / `PADDLE_WEBHOOK_SECRET_LIVE`.
   - **Go-Live (added in Section 3 after sandbox verification):** `STRIPE_SECRET_KEY_LIVE`, `STRIPE_WEBHOOK_SECRET_LIVE`.
   - **Platform-provided:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
4. **Stripe Sandbox Webhook Destination Configured:**
   - Already created in Stripe Sandbox (`API version: 2025-12-15.clover`, URL `https://<project-ref>.supabase.co/functions/v1/payment-webhook/stripe-sandbox`).
   - 12 subscribed events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_succeeded`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`.
   - Capture destination disabled; Sandbox Customer Portal configured with Eatae products/prices.

---

## 2. Ordered Maintenance-Window Steps

### Step 0 — Pre-Apply Database & Function-MD5 Gate (~5 min, Owner + Lovable)

Per `docs/plans/migration-conventions.md` §3.4, ask Lovable to run a single aggregated `jsonb` audit query via `run_sql` (never inspect secrets) and confirm the hosted function `md5(pg_get_functiondef(p.oid))` values match the pre-cutover disposable-Postgres baseline (AB2):

| Function                                                 | Expected Pre-Cutover MD5           | Expected Post-Cutover MD5          |
| -------------------------------------------------------- | ---------------------------------- | ---------------------------------- |
| `get_tier_limits(subscription_tier)`                     | `d89a50c3c0bfcf2c5cf7f1c7ccffe6ad` | `d89a50c3c0bfcf2c5cf7f1c7ccffe6ad` |
| `get_effective_limits()`                                 | `e9a3413464a5536c047a395c21793a8a` | `a2deefe2a3ba253e6b7208c33c1c2716` |
| `consume_usage_quota_for(text,uuid)`                     | `ba7795196f556b915e9de4026a01f962` | `213bcde3f34157177e9227ce983ff7d8` |
| `refund_eligibility_for(uuid,timestamp with time zone)`  | `f83b55e60b0fc7e40c1dde3dda04a3a3` | `46c187aae33401e138c7891a1c046549` |
| `expire_stale_pending_purchases()`                       | `06d858fa7cdd2b458b8acca613c8a566` | `e1b1eb8c6ddd007f3715a4f155013f82` |
| `menu_lifecycle_guard()`                                 | `de33f85af107804f7726fc1d1f815e24` | `39d321bbfd7151335f69c3e9b62449aa` |
| `restore_saved_menu(uuid)`                               | `fc039d358b5be4d285d5eb08ce41c842` | `9a23a0668cf7f7c1852156f857f70f90` |
| `purge_deleted_menus()`                                  | `4f47068e942fcecd7dec369bd3b7a367` | `767c9ef5eb9220df8e685bbedda547e0` |
| `update_setting(text,jsonb,integer,text,boolean,bigint)` | `0e4f3fd1209d2ec19dc54155f0520df7` | `db48b34493ab07f30817a9b61ad96e00` |
| `log_pdf_export(uuid,uuid,boolean,text)`                 | `188083b84257bcdbc9a1c92ee7dd8632` | `2c490b548bc65fe959d58af16b54fbab` |

**Gate:** Confirm migration count `41` (`0040_payment_foundation_queue_marker`), `payment_providers = 2`, `payment_routes = 2`, `catalog_prices = 5`, and all 10 pre-cutover `md5(pg_get_functiondef(p.oid))` values match the table above before proceeding to Step 1.

---

### Step 1 — Promote & Apply Cutover Migration `0041` (~5–10 min, Repo + Owner + Lovable)

1. **Repo (Antigravity / Owner):** Move the staged cutover file into the active migration queue and register it in `drizzle/migrations/meta/_journal.json`:
   - `git mv drizzle/unapplied/p2_wp05_payment_cutover.sql drizzle/migrations/0041_p2_wp05_payment_cutover.sql`
   - Add `idx: 41`, `tag: "0041_p2_wp05_payment_cutover"` to `drizzle/migrations/meta/_journal.json`
   - Merge to `main` (with architect approval because `drizzle/migrations/**` and `drizzle/migrations/meta/**` are hot files).
2. **Owner -> Lovable Prompt (`UNVERIFIED`):**

> List pending Drizzle migrations first and stop unless exactly one is pending (`0041_p2_wp05_payment_cutover`). If the migration tool requires creating a new numbered migration, create ONLY one trailing no-op marker migration containing `COMMENT ON TABLE public.payment_providers IS 'p2-wp05 cutover marker';` (like `0040_payment_foundation_queue_marker`) and no other DDL/DML, then apply pending Drizzle migrations through `0041_p2_wp05_payment_cutover` and the marker. Do not run any `INSERT`/`UPDATE` statements outside the migration tool. After apply, run a single `run_sql` check returning `applied_migrations` as `jsonb_build_object('count', count(*), 'max_id', max(id), 'last_three', (SELECT jsonb_agg(jsonb_build_object('id', id, 'hash', hash, 'created_at', created_at) ORDER BY id DESC) FROM (SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id DESC LIMIT 3) t))` (do NOT select a `tag` column—`drizzle.__drizzle_migrations` only has `id, hash, created_at`) plus `md5(pg_get_functiondef(p.oid))` for `get_tier_limits`, `get_effective_limits`, `consume_usage_quota_for`, `refund_eligibility_for`, `expire_stale_pending_purchases`, `menu_lifecycle_guard`, `restore_saved_menu`, `purge_deleted_menus`, `update_setting`, and `log_pdf_export`.

**Per-Step Verification:** Confirm `drizzle.__drizzle_migrations` `count` is `43` (`max_id = 43` after the trailing marker `0042_payment_providers_cutover_comment`), map the `last_three` `hash` values to tags through `drizzle/migrations/meta/_journal.json` (`0040`, `0041`, `0042`), and confirm all 10 function MD5s match the **Expected Post-Cutover MD5** column above (`all_functions_match: true`). The platform sync commits the new trailing migration file, `drizzle/migrations/meta/_journal.json`, snapshot, and regenerated `src/integrations/supabase/types.ts` to `main` (merge `main` into PR #62 afterwards).

---

### Step 2 — Unschedule `eatae-pending-expiry` & Schedule Neutral Cron Jobs via `run_sql` (~3 min, Owner + Lovable)

Per the zero-data-statements rule (`docs/plans/migration-conventions.md` §3.3), `cron.schedule` and `cron.unschedule` run via Lovable `run_sql`, never inside a migration file.

**Exact Lovable Prompt (`UNVERIFIED`):**

> Run these `cron.unschedule` and `cron.schedule` statements via `run_sql` and return the resulting `cron.job` rows as one `jsonb` array:

```sql
SELECT cron.unschedule('eatae-pending-expiry')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'eatae-pending-expiry');

SELECT cron.schedule('expire-stale-pending-payments', '0 * * * *', $$SELECT public.expire_stale_pending_payments();$$);
SELECT cron.schedule('retry-failed-payment-events', '*/5 * * * *', $$SELECT public.retry_failed_payment_events();$$);
SELECT cron.schedule('purge-payment-event-payloads', '15 3 * * *', $$SELECT public.purge_payment_event_payloads();$$);
```

**Per-Step Verification Query:**

```sql
SELECT jsonb_agg(jsonb_build_object('jobname', jobname, 'schedule', schedule, 'active', active) ORDER BY jobname) AS cron_verify
FROM cron.job
WHERE jobname IN ('eatae-pending-expiry', 'expire-stale-pending-payments', 'retry-failed-payment-events', 'purge-payment-event-payloads');
```

Confirm `eatae-pending-expiry` is absent and `expire-stale-pending-payments`, `retry-failed-payment-events`, and `purge-payment-event-payloads` are active.

---

### Step 3 — Deploy Edge Functions (~5–10 min, Owner + Lovable)

Deploy **only** the 8 cutover functions listed below. Keep all legacy function names (`stripe-webhook`, `check-subscription`, `customer-portal`, `resume-subscription`, `verify-menu-purchase`, `sync-stripe-price`) deployed until retired post-window so live clients never hit a 404.

**Exact Lovable Prompt (`UNVERIFIED`):**

> Sync with the latest `main` first and report the exact commit SHA; stop if it is older than `<expected SHA>`. Deploy the following 8 Supabase Edge Functions from `main` using `supabase/config.toml` (and no others): `create-checkout`, `get-payment-status`, `get-purchase-receipt`, `manage-subscription`, `get-billing-status`, `sync-catalog`, `delete-account`, and `payment-webhook`. Confirm the deployed commit SHA and that each deployed function's `verify_jwt` setting matches `supabase/config.toml`.

**Per-Step Verification:** Confirm `payment-webhook/stripe-sandbox` responds `400`/`401` (signature error, not `404`) on an unsigned `POST`, and `get-payment-status` / `get-billing-status` / `manage-subscription` return `401` without a JWT (not `404`).

---

### Step 4 — Publish Frontend (~5 min, Owner + Lovable)

**Exact Lovable Prompt (`UNVERIFIED`):**

> Sync with the latest `main` first and report the exact commit SHA; stop if it is older than `<expected SHA>`. Publish the synced `main` frontend build to production, verify the build meta tag matches that exact `main` commit SHA, and confirm no console or runtime errors on `/pricing` and `/checkout-return`.

---

### Step 5 — Sandbox Smoke Test (~10 min, Owner)

Note: Existing legacy rows (`subscriptions`: 4 rows, `menu_purchases`: 6 rows — sandbox test data) are **ignored after cutover**; the owner re-buys fresh sandbox purchases during this smoke test.

0. **Step 5.0 (Precondition — Provider Route & Stripe Catalog Prices):**
   `01_payment_foundation.sql` seeds `payment_providers` with `enabled = false` and `catalog_prices` with only the 5 Paddle sandbox rows (`0` Stripe rows). Before running any purchase, verify via `run_sql` that `payment_providers` has `provider = 'stripe'` with `enabled = true, retired = false`, `payment_routes` has an enabled `stripe` route, and `catalog_prices` has 5 active `stripe` rows for `livemode = false` (`menu_pass`, `subscription.home_chef` monthly/annual, `subscription.pro_host` monthly/annual). If missing, populate Stripe sandbox `catalog_prices` via `sync-catalog` (admin JWT) or `run_sql` and enable `stripe` in `payment_providers`.
   ```sql
   SELECT jsonb_build_object(
     'providers', (SELECT coalesce(jsonb_agg(jsonb_build_object('provider', provider, 'mode', mode, 'enabled', enabled, 'retired', retired) ORDER BY provider), '[]'::jsonb) FROM public.payment_providers),
     'routes', (SELECT coalesce(jsonb_agg(jsonb_build_object('priority', priority, 'kind', kind, 'currency', currency, 'provider', provider, 'enabled', enabled) ORDER BY priority), '[]'::jsonb) FROM public.payment_routes),
     'stripe_sandbox_catalog', (SELECT coalesce(jsonb_agg(jsonb_build_object('product_key', product_key, 'cycle', cycle, 'amount_cents', amount_cents, 'provider_price_id', provider_price_id, 'active', active) ORDER BY product_key, cycle), '[]'::jsonb) FROM public.catalog_prices WHERE provider = 'stripe' AND livemode = false)
   ) AS step_5_0_precondition;
   ```
1. **Menu Pass Purchase:** Unlock one saved menu via `/pricing` or menu paywall -> confirm Stripe Checkout redirect -> `/checkout-return?payment_id=<uuid>` polls `get-payment-status` and unlocks full recipes -> click Receipt (`get-purchase-receipt`) and confirm Stripe receipt URL opens.
2. **Subscription Purchase:** Subscribe to Home Chef Monthly -> confirm redirect & return -> confirm `get_effective_limits()` returns Home Chef limits and Billing page shows active subscription.
3. **Refund Verification:** Issue a refund in Stripe Sandbox Dashboard for the Menu Pass (or subscription) -> confirm `charge.refunded` arrives at `payment-webhook/stripe-sandbox` -> verify `payments.status = 'refunded'` and `entitlements.status = 'revoked'`.

**Smoke-Test Verification Query (via Lovable `run_sql`):**

```sql
SELECT jsonb_build_object(
  'recent_payments', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'status', status, 'livemode', livemode, 'amount_cents', amount_cents, 'receipt_present', receipt_url IS NOT NULL) ORDER BY created_at DESC), '[]'::jsonb)
    FROM (SELECT id, kind, status, livemode, amount_cents, receipt_url, created_at FROM public.payments ORDER BY created_at DESC LIMIT 5) p
  ),
  'recent_entitlements', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('kind', kind, 'status', status, 'tier', tier, 'menu_id', menu_id) ORDER BY updated_at DESC), '[]'::jsonb)
    FROM (SELECT kind, status, tier, menu_id, updated_at FROM public.entitlements ORDER BY updated_at DESC LIMIT 5) e
  ),
  'recent_subscriptions', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('tier', tier, 'cycle', cycle, 'status', status, 'livemode', livemode) ORDER BY updated_at DESC), '[]'::jsonb)
    FROM (SELECT tier, cycle, status, livemode, updated_at FROM public.billing_subscriptions ORDER BY updated_at DESC LIMIT 5) bs
  ),
  'recent_events', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('provider_event_id', provider_event_id, 'status', status, 'event_type', event_type, 'last_error', last_error) ORDER BY received_at DESC), '[]'::jsonb)
    FROM (SELECT provider_event_id, status, event_type, last_error, received_at FROM public.payment_events ORDER BY received_at DESC LIMIT 10) ev
  )
) AS smoke_test_verify;
```

---

## 3. Go-Live & Post-Verification Cleanup

### Step 6 — Sandbox Data Cleanup & Go-Live (LIVE Secrets)

Before enabling the live Stripe route (`stripe:live`) in `ENABLED_PAYMENT_ROUTES`:

1. Delete sandbox rows (`livemode = false`) from `payment_events`, `payments`, `billing_subscriptions`, `payment_customers`, and sandbox-granted rows in `entitlements` (which has no `livemode` column — filter by sandbox user IDs or `created_at` before go-live timestamp).
2. Clear legacy sandbox rows from `menu_purchases`, `subscriptions`, `subscription_starts`, `subscription_refunds` if any were created during earlier tests.
3. Mirror Sandbox Customer Portal & Webhook Destination (`2025-12-15.clover`, 12 events) in Stripe Live Mode and set `STRIPE_SECRET_KEY_LIVE`, `STRIPE_WEBHOOK_SECRET_LIVE`, and `ENABLED_PAYMENT_ROUTES=stripe:live` in Lovable Secrets UI.

### Step 7 — Secrets Cleanup (After Legacy Function Retirement)

Only **after** all 6 legacy functions (`stripe-webhook`, `check-subscription`, `customer-portal`, `resume-subscription`, `verify-menu-purchase`, `sync-stripe-price`) are retired and deleted in a post-window cleanup PR/deploy:

- Remove legacy `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` **only if they are custom user-added secrets without the Lovable badge** — **never delete any secret carrying the Lovable badge**.
- Disable and remove the legacy Stripe webhook destination pointing to `/functions/v1/stripe-webhook`.

---

## 4. Rollback Per Step

- **Step 4 (Frontend Publish):** In Lovable, revert/re-publish the previous production deployment snapshot (`UNVERIFIED` UI action name).
- **Step 3 (Edge Functions):** Re-deploy the previous commit's edge functions; legacy function names (`stripe-webhook`, `check-subscription`, `customer-portal`, `resume-subscription`, `verify-menu-purchase`, `sync-stripe-price`) remain intact throughout the window.
- **Step 2 (Cron Jobs):** Run via `run_sql` (restores `eatae-pending-expiry` with its exact original schedule and command):
  ```sql
  SELECT cron.unschedule('expire-stale-pending-payments');
  SELECT cron.unschedule('retry-failed-payment-events');
  SELECT cron.unschedule('purge-payment-event-payloads');
  SELECT cron.schedule('eatae-pending-expiry', '0 * * * *', $$SELECT public.expire_stale_pending_purchases();$$);
  ```
- **Step 1 (Cutover Migration):** Apply `drizzle/unapplied/p2_wp05_rollback.sql` via `run_sql`, then verify `applied_migrations` (`count`, `max_id`, `last_three` with `id, hash, created_at`—no `tag` column) and confirm all 10 functions restore to their **Expected Pre-Cutover MD5** values (`all_pre_cutover_match: true`).
