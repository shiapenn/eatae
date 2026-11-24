-- P3-WP02a SQL safeguard suite: sync-catalog neutral schema upsert (product_key, cycle,
-- onConflict provider,livemode,provider_price_id) and active-row swap.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
GRANT USAGE ON SCHEMA t TO PUBLIC;
CREATE FUNCTION t.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END $$;
CREATE FUNCTION t.raises(statement text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'PASS: % (%)', label, SQLERRM; RETURN; END;
 RAISE EXCEPTION 'FAIL: % (no error)', label;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;

INSERT INTO public.payment_providers (provider, display_name, mode, enabled, retired, capabilities)
VALUES ('stripe', 'Stripe', 'sandbox', true, false, ARRAY['checkout', 'webhook', 'subscription'])
ON CONFLICT (provider) DO NOTHING;

-- 1. Upsert all 5 neutral (product_key, cycle) pairs for stripe livemode=false
INSERT INTO public.catalog_prices (
  product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, provider_product_id, active
) VALUES
  ('menu_pass', 'one_time', 'stripe', false, 'USD', 499, 'price_dbtest_mp_1', 'prod_dbtest_mp', true),
  ('subscription.home_chef', 'monthly', 'stripe', false, 'USD', 999, 'price_dbtest_hc_m_1', 'prod_dbtest_hc', true),
  ('subscription.home_chef', 'annual', 'stripe', false, 'USD', 9900, 'price_dbtest_hc_a_1', 'prod_dbtest_hc', true),
  ('subscription.pro_host', 'monthly', 'stripe', false, 'USD', 1999, 'price_dbtest_ph_m_1', 'prod_dbtest_ph', true),
  ('subscription.pro_host', 'annual', 'stripe', false, 'USD', 19900, 'price_dbtest_ph_a_1', 'prod_dbtest_ph', true)
ON CONFLICT (provider, livemode, provider_price_id) DO UPDATE SET
  product_key = EXCLUDED.product_key,
  cycle = EXCLUDED.cycle,
  currency = EXCLUDED.currency,
  amount_cents = EXCLUDED.amount_cents,
  provider_product_id = EXCLUDED.provider_product_id,
  active = EXCLUDED.active,
  updated_at = now();

SELECT t.ok(
  (SELECT count(*) FROM public.catalog_prices WHERE provider = 'stripe' AND livemode = false AND active = true) = 5,
  'sync-catalog upserts all 5 neutral (product_key, cycle) pairs for stripe sandbox'
);

-- 2. Re-upserting same (provider, livemode, provider_price_id) updates amount_cents idempotently
INSERT INTO public.catalog_prices (
  product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, provider_product_id, active
) VALUES
  ('subscription.home_chef', 'monthly', 'stripe', false, 'USD', 1099, 'price_dbtest_hc_m_1', 'prod_dbtest_hc', true)
ON CONFLICT (provider, livemode, provider_price_id) DO UPDATE SET
  amount_cents = EXCLUDED.amount_cents,
  active = EXCLUDED.active,
  updated_at = now();

SELECT t.ok(
  (SELECT amount_cents FROM public.catalog_prices WHERE provider = 'stripe' AND livemode = false AND provider_price_id = 'price_dbtest_hc_m_1') = 1099,
  'sync-catalog re-upsert updates amount_cents in place on (provider, livemode, provider_price_id)'
);

-- 3. Negative proof: inserting a second active price_id for the same tuple without deactivating first fails
SELECT t.raises(
  $$INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, active)
    VALUES ('subscription.home_chef', 'monthly', 'stripe', false, 'USD', 1199, 'price_dbtest_hc_m_2', true)$$,
  'catalog_prices rejects second active price_id without active-row swap'
);

-- 4. Active-row swap: deactivate prior active price_id then upsert new active price_id
UPDATE public.catalog_prices
   SET active = false, updated_at = now()
 WHERE provider = 'stripe'
   AND livemode = false
   AND product_key = 'subscription.home_chef'
   AND cycle = 'monthly'
   AND currency = 'USD'
   AND active = true
   AND provider_price_id <> 'price_dbtest_hc_m_2';

INSERT INTO public.catalog_prices (
  product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, provider_product_id, active
) VALUES
  ('subscription.home_chef', 'monthly', 'stripe', false, 'USD', 1199, 'price_dbtest_hc_m_2', 'prod_dbtest_hc', true)
ON CONFLICT (provider, livemode, provider_price_id) DO UPDATE SET
  amount_cents = EXCLUDED.amount_cents,
  active = EXCLUDED.active,
  updated_at = now();

SELECT t.ok(
  (SELECT count(*) FROM public.catalog_prices WHERE provider = 'stripe' AND livemode = false AND product_key = 'subscription.home_chef' AND cycle = 'monthly' AND active = true) = 1
  AND (SELECT provider_price_id FROM public.catalog_prices WHERE provider = 'stripe' AND livemode = false AND product_key = 'subscription.home_chef' AND cycle = 'monthly' AND active = true) = 'price_dbtest_hc_m_2'
  AND (SELECT active FROM public.catalog_prices WHERE provider = 'stripe' AND livemode = false AND provider_price_id = 'price_dbtest_hc_m_1') = false,
  'sync-catalog active-row swap deactivates old price_id and activates new price_id cleanly'
);

-- 5. PJ1a: provider_price_id collision check across different (product_key, cycle, currency)
SELECT t.ok(
  EXISTS (
    SELECT 1 FROM public.catalog_prices
     WHERE provider = 'stripe'
       AND livemode = false
       AND provider_price_id = 'price_dbtest_hc_m_2'
       AND (product_key <> 'subscription.pro_host' OR cycle <> 'monthly' OR currency <> 'USD')
  ),
  'sync-catalog pre-write lookup detects provider_price_id already owned by a different (product_key, cycle, currency)'
);

SELECT t.raises(
  $$INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, active)
    VALUES ('subscription.pro_host', 'monthly', 'stripe', false, 'USD', 1999, 'price_dbtest_hc_m_2', true)$$,
  'catalog_prices_provider_price_unique prevents reusing provider_price_id for another product_key'
);

SELECT t.ok(
  (SELECT product_key FROM public.catalog_prices WHERE provider = 'stripe' AND livemode = false AND provider_price_id = 'price_dbtest_hc_m_2') = 'subscription.home_chef',
  'original catalog_prices row remains untouched after rejected provider_price_id collision'
);

ROLLBACK;
