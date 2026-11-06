-- P1-WP04: Payment foundation seed data (providers, routes, initial catalog).
-- Idempotent: safe to run multiple times without duplicates or errors.
-- Applied via Lovable run_sql tool on hosted database, and in CI database-safeguards.

-- 1. Payment Providers (both initially disabled; sandbox mode)
-- Required by foreign keys from payment_routes and catalog_prices.
INSERT INTO public.payment_providers (provider, display_name, mode, enabled, retired, capabilities)
VALUES
  ('paddle', 'Paddle Billing', 'sandbox', false, false, ARRAY['checkout', 'webhook', 'subscription']),
  ('stripe', 'Stripe', 'sandbox', false, false, ARRAY['checkout', 'webhook', 'subscription'])
ON CONFLICT (provider) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  mode = EXCLUDED.mode,
  capabilities = EXCLUDED.capabilities,
  updated_at = now();

-- 2. Payment Routes (priority-ordered default routing for USD)
INSERT INTO public.payment_routes (priority, kind, region, currency, provider, enabled)
SELECT 10, 'any', 'any', 'USD', 'paddle', true
WHERE NOT EXISTS (
  SELECT 1 FROM public.payment_routes WHERE priority = 10 AND provider = 'paddle'
);

INSERT INTO public.payment_routes (priority, kind, region, currency, provider, enabled)
SELECT 20, 'any', 'any', 'USD', 'stripe', true
WHERE NOT EXISTS (
  SELECT 1 FROM public.payment_routes WHERE priority = 20 AND provider = 'stripe'
);

-- 3. Catalog Prices: 5 Paddle Sandbox Rows (livemode=false, currency USD)
-- Menu Pass cycle is 'one_time' per catalog_prices_cycle_check constraint.
-- Real Stripe catalog rows are synced separately via sync-catalog.
INSERT INTO public.catalog_prices (
  product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, provider_product_id, active
)
VALUES
  (
    'menu_pass',
    'one_time',
    'paddle',
    false,
    'USD',
    499,
    'pri_01m6jmyx4dzt8jm95ddzf49ete',
    'pro_01m6jj4090tzjcb8f367qyrxzg',
    true
  ),
  (
    'subscription.home_chef',
    'monthly',
    'paddle',
    false,
    'USD',
    999,
    'pri_01m6jn1q648sj4h0r3shh82ywz',
    'pro_01m6jmvmbrdjwpdwf9vc1nzye1',
    true
  ),
  (
    'subscription.home_chef',
    'annual',
    'paddle',
    false,
    'USD',
    9900,
    'pri_01m6jn43je4f4tdzgxwcyrq6rd',
    'pro_01m6jmvmbrdjwpdwf9vc1nzye1',
    true
  ),
  (
    'subscription.pro_host',
    'monthly',
    'paddle',
    false,
    'USD',
    1999,
    'pri_01m6jn6rfrr23dv49zhf8nhvb0',
    'pro_01m6jmwrzqca9ex0qdwz5b1wx6',
    true
  ),
  (
    'subscription.pro_host',
    'annual',
    'paddle',
    false,
    'USD',
    19900,
    'pri_01m6jn84ajzmm2ags5vsrzve52',
    'pro_01m6jmwrzqca9ex0qdwz5b1wx6',
    true
  )
ON CONFLICT (provider, livemode, provider_price_id) DO UPDATE SET
  product_key = EXCLUDED.product_key,
  cycle = EXCLUDED.cycle,
  currency = EXCLUDED.currency,
  amount_cents = EXCLUDED.amount_cents,
  provider_product_id = EXCLUDED.provider_product_id,
  active = EXCLUDED.active,
  updated_at = now();
