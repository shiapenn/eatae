# P3-WP06 & P3-WP07 — Sandbox Verification Kit (U3 Design Notes & U4 Owner Runbook)

- **Scope:** End-to-end owner sandbox verification for scheduled Paddle downgrades (`P3-WP06`, PRs `#155`–`#159`) and in-app payment-method update from `past_due` (`P3-WP07`, PR `#160`).
- **Convention:** Every unverified Paddle Billing sandbox behavior for the owner to observe and report is marked **`[UNVERIFIED]`**.

---

## 1. Design Notes (`P3-WP06` — U3(a)–(e))

### Early Tier Flip Window (Up to 2 Hours Before Renewal — U3(b))

- `payment-reconcile-hourly` runs at minute `:17` of every hour with `DEFAULT_SCHEDULED_CHANGE_WINDOW_MINUTES = 120` (2 hours).
- When `subscription_scheduled_changes.effective_at <= now() + interval '120 minutes'`, `payment-reconcile` sends `PATCH /subscriptions/{id}` to Paddle with the lower `to_price_id` and `proration_billing_mode: "do_not_bill"`.
- Paddle immediately emits `subscription.updated` carrying the new lower price ID, which `payment-webhook` applies to `public.billing_subscriptions` (`tier`, `billing_cycle`, `provider_price_id`).
- **User-visible effect:** The user's displayed tier and weekly quota limits switch to the lower tier **0 to 120 minutes before** the scheduled renewal charge occurs (`next_billed_at`). No refund or proration credit is issued, and the next renewal invoice bills at the lower price.
- **Sandbox measurement required (Runbook 1, Step 5):** Record `applied_at`, `subscription.updated` `received_at`, and `next_billed_at` to confirm the exact delta in minutes and verify Paddle does not shift `next_billed_at`.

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

## 2. Runbook 1 — Scheduled Downgrade Test (`P3-WP06`)

### Prerequisites

- Migration `0051_subscription_scheduled_changes.sql` (or Lovable-numbered equivalent) applied on hosted Supabase.
- `#156`, `#157`, `#158`, and `#160` approved, merged, and deployed (`manage-subscription`, `get-billing-status`, `payment-reconcile`, `payment-webhook`, frontend).
- An active Paddle sandbox subscription on **Pro Host Monthly** (or **Pro Host Annual** / **Home Chef Annual**) using a succeeding test card (`4242 4242 4242 4242`). Note its `provider_subscription_id` (`<SUB_ID>`).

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

**Expected:** `billing_subscriptions.status = 'active'`, `0` pending rows in `subscription_scheduled_changes`.

### Step 2 — Schedule Downgrade from the App

1. Open `/account/billing` (or `/pricing`) and request a downgrade (e.g., **Pro Host Monthly -> Home Chef Monthly**, or **Annual -> Monthly**).
2. Confirm the UI shows the scheduled-downgrade notice with the target plan, effective date, and **"Keep my current plan"** button.
3. Run the read-only SQL from Step 1 again.

**Expected:**

- `subscription_scheduled_changes` has **1 row** with `status = 'pending'`, `to_tier = 'home_chef'`, `to_cycle = 'monthly'`, `effective_at = billing_subscriptions.current_period_end`, `applied_at IS NULL`, `last_error IS NULL`.
- `billing_subscriptions` is **unchanged** (`tier` still `'pro_host'`); **0** Paddle `PATCH` calls were made.

### Step 3 — Move `next_billed_at` 31 Minutes Ahead

```bash
PADDLE_API_KEY_SANDBOX="<SANDBOX_KEY>" bun run scripts/monetization/paddleSandboxRenewal.ts \
  --sub "<SUB_ID>" \
  --offset-seconds 1860 \
  --yes
```

**Expected:**

- Preflight `GET` prints current `status`, `next_billed_at`, `items_count`.
- `PATCH` returns HTTP `200` with `next_billed_at` ~31 minutes from now.
- Paddle delivers `subscription.updated` -> `payment-webhook` returns `200 processed` and updates `billing_subscriptions.current_period_end` to the new `next_billed_at`.
- **`[UNVERIFIED]`** Confirm in Paddle Notification Logs that `proration_billing_mode: "do_not_bill"` does NOT generate a negative-quantity credit transaction.

### Step 4 — Invoke `payment-reconcile` with a 45-Minute Window

Wait ~10 seconds after Step 3 so `billing_subscriptions.current_period_end` reflects the new `next_billed_at` (note: `subscription_scheduled_changes.effective_at` is still the original date far out, OR if testing the already-due path, verify whether `payment-reconcile` first sees `effective_at` vs `remote.currentPeriodEnd` — if `effective_at` is still far out, first run a one-off `UPDATE` in sandbox or schedule the downgrade _after_ Step 3 so `effective_at = now + 31m`!).

> **Recommended order for clean end-to-end sandbox timing:** Run Step 3 (`--offset-seconds 1860`) **first**, wait 10 seconds for `subscription.updated` to update `current_period_end`, **then** schedule the downgrade in Step 2 (so `effective_at = now + 31m`, which is immediately inside the 45-minute window and also tests U3(c)!), then run the `curl` below:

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

1. **Immediately after Step 4 `curl`:** `subscription.updated` (`200 processed`) carrying the new lower `provider_price_id` -> `billing_subscriptions.tier` flips to the lower tier (`home_chef`).
   - **Early tier flip measurement (U3(b)):** Record `next_billed_at - subscription.updated.received_at` (expected: ~25–31 minutes in sandbox; 0–120 minutes in production).
   - **`[UNVERIFIED]`** Confirm Paddle keeps `next_billed_at` unchanged when `PATCH /subscriptions/{id}` updates `items` with `proration_billing_mode: "do_not_bill"`.
2. **~31 minutes later at `next_billed_at`:** `transaction.completed` (`origin: "subscription_recurring"`, `200 processed`) billed at the **new lower price** (`$9.99 + tax` for Home Chef Monthly) + `subscription.updated` (`200 processed`) advancing `current_period_end` by 1 month.
   - **`[UNVERIFIED]`** Confirm `transaction.completed` has `quantity: 1` for the new lower price and zero proration credit lines.

### Rollback (Runbook 1)

- **Before Step 4 (`status = 'pending'`):** Click **"Keep my current plan"** on `/account/billing` (calls `manage-subscription` `action: "cancel_scheduled_change"` -> sets row `status = 'canceled'`, `0` Paddle API calls).
- **After Step 4 (`status = 'applied'`):** In Paddle Sandbox Dashboard -> Subscriptions -> `<SUB_ID>`, change the plan back or cancel the test subscription immediately.

---

## 3. Runbook 2 — Payment-Method Update Test from `past_due` (`P3-WP07`)

### Prerequisites

- `#160` approved, merged, and deployed (`manage-subscription`, `payment-webhook`, frontend).
- A Paddle sandbox subscription in `status = 'past_due'` (created using card `4000 0027 6000 3184` + 3DS, then triggering renewal via `paddleSandboxRenewal.ts --sub <SUB_ID> --offset-seconds 1860 --yes` so the recurring charge declines and Paddle emits `subscription.past_due` + `subscription.updated`).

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

### Step 3 — Verify Recovery in Paddle Events, DB & UI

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
- `billing_subscriptions.status` returns to `'active'`.
- Refreshing `/account/billing` clears the `past_due` banner and shows the active subscription.

### Rollback (Runbook 2)

- If the overlay or portal fallback fails, capture the browser console error + `Ref:` code from the toast and report to Antigravity; cancel `<SUB_ID>` in Paddle Sandbox Dashboard -> Subscriptions when finished testing.
