# P3-WP06 & P3-WP07 — Sandbox Verification Kit (U3/U4/V3 Owner Runbook)

- **Scope:** End-to-end owner sandbox verification for in-app payment-method update from `past_due` (`P3-WP07`, PR `#160`) and scheduled Paddle downgrades (`P3-WP06`, PRs `#155`–`#159`).
- **Required Test Order (V3):** Run **Runbook 1 (Update-Payment-Method Recovery from `past_due`) FIRST** so the Pro Host monthly subscription recovers to `status = 'active'`, then run **Runbook 2 (Scheduled Downgrade) SECOND** on that **same** active Pro Host subscription.
- **Convention:** Every unverified Paddle Billing sandbox behavior for the owner to observe and report is marked **`[UNVERIFIED]`**.

---

## 1. Design Notes (`P3-WP06` — U3(a)–(e))

### Early Tier Flip Window (Up to 2 Hours Before Renewal — U3(b))

- `payment-reconcile-hourly` runs at minute `:17` of every hour with `DEFAULT_SCHEDULED_CHANGE_WINDOW_MINUTES = 120` (2 hours).
- When `subscription_scheduled_changes.effective_at <= now() + interval '120 minutes'`, `payment-reconcile` sends `PATCH /subscriptions/{id}` to Paddle with the lower `to_price_id` and `proration_billing_mode: "do_not_bill"`.
- Paddle immediately emits `subscription.updated` carrying the new lower price ID, which `payment-webhook` applies to `public.billing_subscriptions` (`tier`, `billing_cycle`, `provider_price_id`).
- **User-visible effect:** The user's displayed tier and weekly quota limits switch to the lower tier **0 to 120 minutes before** the scheduled renewal charge occurs (`next_billed_at`). No refund or proration credit is issued, and the next renewal invoice bills at the lower price.
- **Sandbox measurement required (Runbook 2, Step 5):** Record `applied_at`, `subscription.updated` `received_at`, and `next_billed_at` to confirm the exact delta in minutes and verify Paddle does not shift `next_billed_at`.

### Downgrade Requested Already Inside the Executor Window (U3(c))

- If a user requests a downgrade when `current_period_end` is already within 2 hours of `now()`, `manage-subscription` **still queues a `pending` row** in `public.subscription_scheduled_changes` (`0` immediate Paddle `PATCH` calls at HTTP request time).
- On the **next `payment-reconcile` run** (hourly `:17` cron or manual trigger), `effective_at <= now() + windowMinutes` matches immediately and the executor applies the downgrade.
- If the user requests the downgrade fewer than 60 minutes before renewal and Paddle renews before the next `:17` cron, Paddle bills one cycle at the old price and `payment-reconcile` detects the moved `current_period_end` (`recomputeScheduledChangeEffectiveAt`) and defers the downgrade to the new period end.

### State Transitions for Pending Scheduled Changes (U3(d)–(e))

- **Upgrade (`change_plan` to higher tier or monthly -> annual):** cancels any `pending` scheduled change before applying the immediate `prorated_immediately` upgrade.
- **Cancel (`mode: "period_end"` or `mode: "immediately"`):** cancels any `pending` scheduled change so a canceled subscription is never mutated near period end.
- **`past_due` / `paused` / `canceled` remote Paddle state:** `payment-reconcile` **holds** the `pending` row (`heldScheduledChanges += 1`, neither `applied` nor `failed`, no Paddle `PATCH`).
- **Covered downgrade shapes:** tier decrease (`pro_host -> home_chef`), cycle decrease (`annual -> monthly` on both tiers), and combined tier + cycle decrease (`pro_host annual -> home_chef monthly`).

### Monitoring Queries (Also Added to `p3-wp05-paddle-go-live-plan.md` — U3(a))

```sql
-- 1. Failed scheduled plan changes
SELECT id, user_id, provider, livemode, provider_subscription_id, from_price_id, to_price_id, to_tier, to_cycle, effective_at, last_error, created_at
FROM public.subscription_scheduled_changes
WHERE status = 'failed'
ORDER BY effective_at ASC
LIMIT 50;

-- 2. Pending scheduled plan changes whose effective_at is already past
SELECT id, user_id, provider, livemode, provider_subscription_id, from_price_id, to_price_id, to_tier, to_cycle, effective_at, created_at
FROM public.subscription_scheduled_changes
WHERE status = 'pending'
  AND effective_at <= now()
ORDER BY effective_at ASC
LIMIT 50;
```

---

## 2. Lovable Deploy Prompts (Run Only After `#156`, `#157`, `#158`, `#160` Are Approved & Merged)

Replace `<EXPECTED_MERGE_SHA>` with the final `main` commit SHA confirmed by Antigravity after merging `#156`, `#157`, `#158`, and `#160` (and after the migration reconcile PR).

### 2.1 Deploy `manage-subscription`

> Sync with the latest `main` first and report the exact commit SHA; stop if it is older than `<EXPECTED_MERGE_SHA>`. Deploy the `manage-subscription` Edge Function from `supabase/functions/manage-subscription/index.ts` (handler at `supabase/functions/manage-subscription/handler.ts`) using its `supabase/config.toml` settings. Do NOT modify or print any secret values. Report the deployed commit SHA, function version / source SHA-256, and `verify_jwt` setting.

### 2.2 Deploy `get-billing-status`

> Sync with the latest `main` first and report the exact commit SHA; stop if it is older than `<EXPECTED_MERGE_SHA>`. Deploy the `get-billing-status` Edge Function from `supabase/functions/get-billing-status/index.ts` using its `supabase/config.toml` settings. Do NOT modify or print any secret values. Report the deployed commit SHA, function version / source SHA-256, and `verify_jwt` setting.

### 2.3 Deploy `payment-reconcile`

> Sync with the latest `main` first and report the exact commit SHA; stop if it is older than `<EXPECTED_MERGE_SHA>`. Deploy the `payment-reconcile` Edge Function from `supabase/functions/payment-reconcile/index.ts` (handler at `supabase/functions/payment-reconcile/handler.ts`) using its `[functions.payment-reconcile]` `verify_jwt = false` setting in `supabase/config.toml`. Do NOT modify or print any secret values. Report the deployed commit SHA, function version / source SHA-256, and `verify_jwt` setting.

### 2.4 Deploy `payment-webhook` (Shared Paddle Adapter / Client Change)

> Sync with the latest `main` first and report the exact commit SHA; stop if it is older than `<EXPECTED_MERGE_SHA>`. Deploy the `payment-webhook` Edge Function from `supabase/functions/payment-webhook/index.ts` (picking up the updated shared Paddle adapter/client in `supabase/functions/_shared/payments/paddle/`) using its `[functions.payment-webhook]` `verify_jwt = false` setting in `supabase/config.toml`. Do NOT modify or print any secret values. Report the deployed commit SHA, function version / source SHA-256, and `verify_jwt` setting.

### 2.5 Publish Frontend

> Sync with the latest `main` first and report the exact commit SHA; stop if it is older than `<EXPECTED_MERGE_SHA>`. Publish the synced `main` frontend build, confirm the `<meta name="build">` tag matches `<EXPECTED_MERGE_SHA>`, and verify `/account/billing`, `/pricing`, and `/checkout/paddle` load with no console or runtime errors.

---

## 3. Pre-Check for `sub_01m8ar48gd80087hmjvzktsh62` & Fallback (Run Before Runbook 1)

The owner's existing sandbox subscription `sub_01m8ar48gd80087hmjvzktsh62` (Pro Host monthly) has been `past_due` since `2026-11-26 09:06 UTC`. Paddle's automatic dunning retries may cancel it before this test session runs.

### Step 0 — Pre-Check Read-Only SQL (via Lovable `run_sql`)

```sql
SELECT id, user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status, current_period_end, canceled_at, updated_at
FROM public.billing_subscriptions
WHERE provider = 'paddle'
  AND livemode = false
  AND provider_subscription_id = 'sub_01m8ar48gd80087hmjvzktsh62';
```

- **If `status = 'past_due'`:** Use `<SUB_ID> = sub_01m8ar48gd80087hmjvzktsh62` and proceed directly to **Runbook 1**.
- **If `status = 'canceled'` (dunning already canceled it):** Run the **Fallback** below to create a fresh `past_due` Pro Host monthly subscription, then set `<SUB_ID>` to that new subscription ID:
  1. In the app (`/pricing`), buy a new **Pro Host Monthly** sandbox subscription using Paddle's **"succeed on checkout, decline on renewal"** test card: **`4000 0027 6000 3184`** (complete 3DS if prompted).
  2. Confirm `billing_subscriptions` shows the new `<NEW_SUB_ID>` with `status = 'active'` and `tier = 'pro_host'`.
  3. Force a renewal attempt 31 minutes from now using the sandbox renewal script:
     ```bash
     PADDLE_API_KEY_SANDBOX="<SANDBOX_KEY>" bun run scripts/monetization/paddleSandboxRenewal.ts \
       --sub "<NEW_SUB_ID>" \
       --offset-seconds 1860 \
       --yes
     ```
  4. Wait ~31 minutes for the renewal charge to decline (`transaction.payment_failed` with `origin: "subscription_recurring"` -> `200 ignored_unknown`, `subscription.past_due`, and `subscription.updated` -> `status = 'past_due'`), then confirm `billing_subscriptions.status = 'past_due'` with the pre-check SQL and proceed to **Runbook 1**.

---

## 4. Runbook 1 (FIRST) — Payment-Method Update Recovery from `past_due` (`P3-WP07`)

> **Goal:** Recover `<SUB_ID>` (Pro Host monthly) from `past_due` back to `active` so Runbook 2 can immediately test the scheduled downgrade on that **same** active Pro Host subscription.

### Step 1 — Baseline Read-Only SQL (`past_due` Confirmed)

```sql
SELECT id, user_id, provider_subscription_id, tier, billing_cycle, status, current_period_end, updated_at
FROM public.billing_subscriptions
WHERE provider = 'paddle' AND livemode = false AND provider_subscription_id = '<SUB_ID>';

SELECT id, type, tier, status, revoked_at, revoked_reason, updated_at
FROM public.entitlements
WHERE subscription_id = (
  SELECT id FROM public.billing_subscriptions
  WHERE provider = 'paddle' AND livemode = false AND provider_subscription_id = '<SUB_ID>'
);
```

**Expected:** `billing_subscriptions.status = 'past_due'`. Open `/account/billing` and confirm the localized `past_due` warning banner and **"Update Payment Method"** button are visible.

### Step 2 — Click "Update Payment Method" on `/account/billing`

1. Click **"Update Payment Method"** on `/account/billing`.
2. Observe whether the app opens the **Paddle.js overlay** (via `GET /subscriptions/{id}/update-payment-method-transaction` -> `transactionId`) or falls back to opening the **Paddle customer portal session URL** (`POST /customers/{id}/portal-sessions`).
   - **`[UNVERIFIED]`** Observe in Paddle Sandbox whether `GET /subscriptions/{id}/update-payment-method-transaction` returns a `txn_...` ID for a `past_due` subscription and whether `Paddle.Checkout.open({ transactionId })` renders the card-update overlay cleanly on `eatae.xyz`.
   - **`[UNVERIFIED]`** Observe whether submitting a succeeding sandbox card (`4242 4242 4242 4242`, future expiry, any CVC) immediately charges the overdue invoice or queues an asynchronous retry.

### Step 3 — Verify Recovery to `active` in Paddle Events, DB & UI

Run read-only SQL after saving the new card:

```sql
SELECT id, provider_event_id, status, received_at, processed_at, normalized->>'type' AS normalized_type
FROM public.payment_events
WHERE provider = 'paddle' AND livemode = false
ORDER BY received_at DESC
LIMIT 15;

SELECT id, provider_subscription_id, tier, billing_cycle, status, current_period_end, updated_at
FROM public.billing_subscriptions
WHERE provider = 'paddle' AND livemode = false AND provider_subscription_id = '<SUB_ID>';
```

**Expected:**

- Paddle delivers `transaction.completed` (`200 processed`) and `subscription.updated` (`status: "active"`, `200 processed`).
- `billing_subscriptions.status` returns to `'active'` (`tier = 'pro_host'`, `billing_cycle = 'monthly'`).
- Refreshing `/account/billing` clears the `past_due` banner and shows the active Pro Host subscription. Proceed directly to **Runbook 2** using the **same `<SUB_ID>`**.

### Rollback (Runbook 1)

- If the overlay or portal fallback fails, capture the browser console error + `Ref:` code from the toast and report to Antigravity; cancel `<SUB_ID>` in Paddle Sandbox Dashboard -> Subscriptions if abandoning the test.

---

## 5. Runbook 2 (SECOND) — Scheduled Downgrade on That Same Active Pro Host Subscription (`P3-WP06`)

> **Goal:** Using the now-`active` Pro Host monthly `<SUB_ID>` from Runbook 1 (now backed by the succeeding `4242...` card), verify end-to-end scheduled downgrade to **Home Chef Monthly**.

### Step 1 — Baseline Read-Only SQL (Before Scheduling)

```sql
SELECT id, user_id, provider, livemode, provider_subscription_id, provider_price_id, tier, billing_cycle, status, current_period_end, cancel_at_period_end, updated_at
FROM public.billing_subscriptions
WHERE provider = 'paddle' AND livemode = false AND provider_subscription_id = '<SUB_ID>';

SELECT id, provider_subscription_id, from_price_id, to_price_id, to_tier, to_cycle, effective_at, status, created_at, applied_at, last_error
FROM public.subscription_scheduled_changes
WHERE provider = 'paddle' AND livemode = false AND provider_subscription_id = '<SUB_ID>'
ORDER BY created_at DESC;
```

**Expected:** `billing_subscriptions.status = 'active'`, `tier = 'pro_host'`, `0` pending rows in `subscription_scheduled_changes`.

### Step 2 — Move `next_billed_at` 31 Minutes Ahead (So `effective_at` Lands Inside the 45-Minute Sandbox Window)

```bash
PADDLE_API_KEY_SANDBOX="<SANDBOX_KEY>" bun run scripts/monetization/paddleSandboxRenewal.ts \
  --sub "<SUB_ID>" \
  --offset-seconds 1860 \
  --yes
```

Wait ~10 seconds for `subscription.updated` (`200 processed`) to update `billing_subscriptions.current_period_end` to `now + 31 min`.

- **`[UNVERIFIED]`** Confirm in Paddle Notification Logs that `proration_billing_mode: "do_not_bill"` does NOT generate a negative-quantity credit transaction.

### Step 3 — Schedule Downgrade from the App (Pro Host Monthly -> Home Chef Monthly)

1. Open `/account/billing` (or `/pricing`) and request a downgrade to **Home Chef Monthly**.
2. Confirm the UI shows the scheduled-downgrade banner with the target plan, effective date (`now + 31m`), and **"Keep my current plan"** button.
3. Re-run the Step 1 read-only SQL.

**Expected:**

- `subscription_scheduled_changes` has **1 row** with `status = 'pending'`, `to_tier = 'home_chef'`, `to_cycle = 'monthly'`, `effective_at = billing_subscriptions.current_period_end`, `applied_at IS NULL`, `last_error IS NULL`.
- `billing_subscriptions` is **unchanged** (`tier` still `'pro_host'`); **0** Paddle `PATCH` calls were made at request time (also verifies U3(c) inside-window queueing).

### Step 4 — Invoke `payment-reconcile` with a 45-Minute Window

```bash
curl -sS -X POST "https://yityvtolpcpbmxqnddan.supabase.co/functions/v1/payment-reconcile" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <PAYMENT_RECONCILE_SECRET>" \
  -d '{"limit":10,"scheduledChangeWindowMinutes":45}'
```

**Expected response:**

- HTTP `200` JSON with `"ok": true`, `"checkedScheduledChanges": 1`, `"appliedScheduledChanges": 1`, `"errors": 0`, `"version": "p3-wp06-v1"`.

### Step 5 — Verify Applied State, Paddle Events & Early Tier Flip Measurement

Run read-only SQL immediately after Step 4, and again ~35 minutes later (after `next_billed_at` passes):

```sql
SELECT id, provider_subscription_id, to_tier, to_cycle, effective_at, status, applied_at, last_error
FROM public.subscription_scheduled_changes
WHERE provider = 'paddle' AND livemode = false AND provider_subscription_id = '<SUB_ID>'
ORDER BY created_at DESC;

SELECT id, provider_event_id, status, received_at, processed_at, normalized->>'type' AS normalized_type
FROM public.payment_events
WHERE provider = 'paddle' AND livemode = false
ORDER BY received_at DESC
LIMIT 15;

SELECT id, provider_subscription_id, provider_price_id, tier, billing_cycle, status, current_period_end, updated_at
FROM public.billing_subscriptions
WHERE provider = 'paddle' AND livemode = false AND provider_subscription_id = '<SUB_ID>';
```

**Paddle events to watch & record:**

1. **Immediately after Step 4 `curl`:** `subscription.updated` (`200 processed`) carrying the new lower `provider_price_id` -> `billing_subscriptions.tier` flips to `'home_chef'`.
   - **Early tier flip measurement (U3(b)):** Record `next_billed_at - subscription.updated.received_at` (expected: ~25–31 minutes in sandbox; 0–120 minutes in production).
   - **`[UNVERIFIED]`** Confirm Paddle keeps `next_billed_at` unchanged when `PATCH /subscriptions/{id}` updates `items` with `proration_billing_mode: "do_not_bill"`.
2. **~31 minutes later at `next_billed_at`:** `transaction.completed` (`origin: "subscription_recurring"`, `200 processed`) billed at the **new lower price** (`$9.99 + tax` for Home Chef Monthly) + `subscription.updated` (`200 processed`) advancing `current_period_end` by 1 month.
   - **`[UNVERIFIED]`** Confirm `transaction.completed` has `quantity: 1` for the new lower price and zero proration credit lines.

### Rollback (Runbook 2)

- **Before Step 4 (`status = 'pending'`):** Click **"Keep my current plan"** on `/account/billing` (calls `manage-subscription` `action: "cancel_scheduled_change"` -> sets row `status = 'canceled'`, `0` Paddle API calls).
- **After Step 4 (`status = 'applied'`):** In Paddle Sandbox Dashboard -> Subscriptions -> `<SUB_ID>`, change the plan back or cancel the test subscription immediately.
