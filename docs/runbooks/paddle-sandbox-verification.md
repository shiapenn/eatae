# P3 Paddle Sandbox First-Purchase Runbook

- **Status:** ready (awaiting Lovable deploy of `create-checkout` and frontend publish)
- **Scope:** End-to-end verification of the first real Paddle **sandbox** Menu Pass purchase and Subscription purchase using the allowlisted test buyer account.
- **Schema verification:** Every column referenced in the read-only SQL queries below is verified directly against `drizzle/migrations/0036_payment_neutral_tables.sql` (migrations `0037`–`0048` contain zero `ALTER TABLE` column additions or renames).

## 1. Prerequisites (Owner + Lovable)

1. **Edge functions deployed on Lovable:**
   - `payment-webhook` (deployed, includes `P3-WP01c` + `P3-WP01d`)
   - `sync-catalog` (deployed, includes `P3-WP02a2` + `P3-WP02b`)
   - `create-checkout` (must be deployed from `main` >= `ad5182f8`)
2. **Frontend published on `https://eatae.xyz`:**
   - Must include `P3-WP03` (`6f666d4e`, `/checkout/paddle` route + `src/config/paddle.ts`) and `P3-WP02a3` (`47da2ed2`).
3. **Lovable secrets verified:**
   - `PADDLE_API_KEY_SANDBOX` set (trimmed, valid sandbox key)
   - `PADDLE_WEBHOOK_SECRET_SANDBOX` set (matches Paddle sandbox webhook destination)
   - `ENABLED_PAYMENT_ROUTES` includes `paddle:sandbox` (alongside `stripe:sandbox`)
   - `PAYMENT_SANDBOX_USER_IDS` includes the test buyer's `auth.users.id` UUID
   - `PAYMENT_LIVEMODE` is `false` (or unset)
4. **Paddle sandbox dashboard:**
   - Default payment link set to `https://eatae.xyz/checkout/paddle`
   - Approved domain includes `eatae.xyz`
   - Webhook destination points to the hosted `payment-webhook` endpoint (`provider=paddle&env=sandbox`)

## 2. Pre-Purchase Read-Only SQL Checks

Replace `<TEST_BUYER_UUID>` with the allowlisted test buyer's UUID.

### 2.1 Verify active Paddle sandbox catalog prices

```sql
SELECT
  product_key,
  cycle,
  provider,
  livemode,
  currency,
  amount_cents,
  provider_price_id,
  provider_product_id,
  active,
  updated_at
FROM public.catalog_prices
WHERE provider = 'paddle'
  AND livemode = false
  AND active = true
ORDER BY product_key, cycle, currency;
```

Expected: 5 active rows (`menu_pass/one_time`, `subscription.home_chef/{monthly,annual}`, `subscription.pro_host/{monthly,annual}`), all `livemode = false`, `provider_price_id` starting with `pri_`.

### 2.2 Verify test buyer starts clean (no existing Paddle customer or active subscription)

```sql
SELECT id, user_id, provider, livemode, provider_customer_id, created_at
FROM public.payment_customers
WHERE user_id = '<TEST_BUYER_UUID>'
  AND provider = 'paddle'
  AND livemode = false;

SELECT id, user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status, current_period_end
FROM public.billing_subscriptions
WHERE user_id = '<TEST_BUYER_UUID>'
ORDER BY created_at DESC;
```

## 3. Execution Steps (Test Buyer Browser Session)

### 3.1 First Purchase — Menu Pass

1. Sign in to `https://eatae.xyz` as the allowlisted test buyer.
2. Generate or open a saved menu owned by the test buyer that does not yet have a Menu Pass.
3. Click Unlock / Buy Menu Pass.
4. Confirm the browser redirects to `https://eatae.xyz/checkout/paddle?_ptxn=txn_...` and the Paddle sandbox overlay opens (auto-open via `checkout.loaded` or 1500 ms fallback).
5. Complete payment using Paddle sandbox test card (`4242 4242 4242 4242`, any future expiry, any 3-digit CVC).
6. Confirm redirect to `/checkout/return?session_id=txn_...`, polling resolves to paid, and full recipes / PDF export unlock for that menu.

### 3.2 Second Purchase — Subscription (Home Chef Monthly)

1. Navigate to `https://eatae.xyz/pricing` as the same allowlisted test buyer.
2. Start checkout for **Home Chef (Monthly)**.
3. Confirm redirect to `https://eatae.xyz/checkout/paddle?_ptxn=txn_...`, complete payment with Paddle sandbox test card, and confirm redirect to `/checkout/return?session_id=txn_...`.
4. Confirm `/account/billing` shows active Home Chef monthly subscription.

### 3.3 Negative Isolation Check (Non-Allowlisted User)

1. Sign in as a non-allowlisted user.
2. Start checkout for Menu Pass or Home Chef.
3. Confirm redirect goes to `checkout.stripe.com` (never Paddle).

## 4. Post-Purchase Read-Only SQL Verification

### 4.1 Customer mapping persisted at checkout time

```sql
SELECT id, user_id, provider, livemode, provider_customer_id, created_at, updated_at
FROM public.payment_customers
WHERE user_id = '<TEST_BUYER_UUID>'
  AND provider = 'paddle'
  AND livemode = false;
```

Expected: 1 row with `provider_customer_id` starting with `ctm_`.

### 4.2 Payments recorded and transitioned from `pending` to `paid`

```sql
SELECT
  id,
  user_id,
  provider,
  livemode,
  kind,
  provider_session_id,
  provider_payment_ref,
  provider_subscription_id,
  menu_id,
  status,
  amount_cents,
  currency,
  tax_cents,
  paid_at,
  created_at
FROM public.payments
WHERE user_id = '<TEST_BUYER_UUID>'
  AND provider = 'paddle'
  AND livemode = false
ORDER BY created_at DESC;
```

Expected: `status = 'paid'`, non-null `paid_at`, `provider_session_id = 'txn_...'`, `menu_id` populated for `kind = 'menu_pass'`.

### 4.3 Subscription active in `billing_subscriptions`

```sql
SELECT
  id,
  user_id,
  provider,
  livemode,
  provider_subscription_id,
  provider_customer_id,
  provider_price_id,
  tier,
  billing_cycle,
  status,
  current_period_start,
  current_period_end,
  cancel_at_period_end,
  first_paid_at
FROM public.billing_subscriptions
WHERE user_id = '<TEST_BUYER_UUID>'
  AND provider = 'paddle'
  AND livemode = false
ORDER BY created_at DESC;
```

Expected: 1 row with `status = 'active'`, `tier = 'home_chef'`, `billing_cycle = 'monthly'`.

### 4.4 Entitlements granted

```sql
SELECT
  id,
  user_id,
  type,
  menu_id,
  tier,
  status,
  starts_at,
  ends_at,
  source,
  payment_id,
  subscription_id,
  created_at
FROM public.entitlements
WHERE user_id = '<TEST_BUYER_UUID>'
ORDER BY created_at DESC;
```

Expected: 1 active `type = 'menu_pass'` row (`source = 'payment'`, non-null `menu_id`, `tier IS NULL`) and 1 active `type = 'subscription'` row (`source = 'subscription'`, `tier = 'home_chef'`, non-null `subscription_id`).

### 4.5 Webhook events processed cleanly (zero `failed` or `dead`)

```sql
SELECT
  id,
  provider,
  provider_event_id,
  livemode,
  status,
  attempts,
  last_error,
  received_at,
  processed_at,
  normalized->>'type' AS normalized_type
FROM public.payment_events
WHERE provider = 'paddle'
  AND livemode = false
ORDER BY received_at DESC
LIMIT 20;
```

Expected: `transaction.completed` and `subscription.created`/`subscription.activated` events show `status = 'processed'`, `last_error IS NULL`.
