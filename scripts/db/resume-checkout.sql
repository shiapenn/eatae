-- ============================================================================
-- Eatae Idempotent Checkout Resume Script (WP7f / Pre-Switch Gate)
-- ============================================================================
-- Re-enables ONLY Paddle rows in `public.payment_routes` while keeping Stripe
-- disabled. Verifies Stripe remains disabled and `resolve_checkout_route()`
-- resolves Paddle again (live on production DBs, or gracefully notices sandbox
-- resolution if executed against a sandbox-seeded DB).
--
-- Usage:
--   psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/resume-checkout.sql
--
-- To close new checkouts again:
--   psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/pause-checkout.sql
-- ============================================================================

BEGIN;

UPDATE public.payment_routes
   SET enabled = true,
       updated_at = now()
 WHERE provider = 'paddle'
   AND enabled = false;

DO $$
DECLARE
  v_enabled_paddle integer;
  v_enabled_stripe integer;
  v_live_prices integer;
  v_sandbox_prices integer;
  v_rec record;
BEGIN
  SELECT count(*)
    INTO v_enabled_paddle
    FROM public.payment_routes
   WHERE provider = 'paddle'
     AND enabled = true;

  SELECT count(*)
    INTO v_enabled_stripe
    FROM public.payment_routes
   WHERE provider = 'stripe'
     AND enabled = true;

  IF v_enabled_paddle < 1 THEN
    RAISE EXCEPTION 'RESUME CHECKOUT VERIFICATION FAILED: expected at least 1 enabled paddle route, got %',
      v_enabled_paddle;
  END IF;

  IF v_enabled_stripe <> 0 THEN
    RAISE EXCEPTION 'RESUME CHECKOUT VERIFICATION FAILED: stripe route MUST remain disabled (found % enabled)',
      v_enabled_stripe;
  END IF;

  SELECT count(*)
    INTO v_live_prices
    FROM public.catalog_prices
   WHERE provider = 'paddle'
     AND livemode = true
     AND active = true;

  SELECT count(*)
    INTO v_sandbox_prices
    FROM public.catalog_prices
   WHERE provider = 'paddle'
     AND livemode = false
     AND active = true;

  IF v_live_prices > 0 THEN
    SELECT *
      INTO v_rec
      FROM public.resolve_checkout_route(
        p_user_id => gen_random_uuid(),
        p_kind => 'menu_pass',
        p_cycle => 'one_time',
        p_region => 'any',
        p_currency => 'USD',
        p_livemode => true
      );

    IF v_rec.provider <> 'paddle' OR v_rec.provider_price_id NOT LIKE 'pri_%' THEN
      RAISE EXCEPTION 'RESUME CHECKOUT VERIFICATION FAILED: unexpected live route (provider=%, price_id=%)',
        v_rec.provider, v_rec.provider_price_id;
    END IF;

    RAISE NOTICE 'PASS: live checkout resumed (paddle enabled=%, stripe enabled=0); resolve_checkout_route(..., p_livemode => true) resolved provider=%, price_id=%, amount_cents=%',
      v_enabled_paddle, v_rec.provider, v_rec.provider_price_id, v_rec.amount_cents;
  ELSIF v_sandbox_prices > 0 THEN
    SELECT *
      INTO v_rec
      FROM public.resolve_checkout_route(
        p_user_id => gen_random_uuid(),
        p_kind => 'menu_pass',
        p_cycle => 'one_time',
        p_region => 'any',
        p_currency => 'USD',
        p_livemode => false
      );

    IF v_rec.provider <> 'paddle' OR v_rec.provider_price_id NOT LIKE 'pri_%' THEN
      RAISE EXCEPTION 'RESUME CHECKOUT VERIFICATION FAILED: unexpected sandbox route (provider=%, price_id=%)',
        v_rec.provider, v_rec.provider_price_id;
    END IF;

    RAISE NOTICE 'PASS (sandbox DB): checkout resumed (paddle enabled=%, stripe enabled=0); no active live catalog_prices found, verified resolve_checkout_route(..., p_livemode => false) resolved provider=%, price_id=%, amount_cents=%',
      v_enabled_paddle, v_rec.provider, v_rec.provider_price_id, v_rec.amount_cents;
  ELSE
    RAISE EXCEPTION 'RESUME CHECKOUT VERIFICATION FAILED: no active Paddle catalog_prices found (live=0, sandbox=0)';
  END IF;
END $$;

COMMIT;
