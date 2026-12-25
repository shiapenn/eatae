-- ============================================================================
-- Eatae Idempotent Checkout Pause Script (WP7f / Pre-Switch Gate)
-- ============================================================================
-- Disables all enabled rows in `public.payment_routes` so ALL new checkouts
-- fail closed (`resolve_checkout_route()` raises SQLSTATE P0002 /
-- `no_payment_route_available`).
--
-- What stays untouched (intentionally):
--   - `public.payment_providers`
--   - `public.catalog_prices`
--   - Edge Function secret `ENABLED_PAYMENT_ROUTES`
-- This ensures existing webhooks, refunds (including the M4 live refund),
-- `get-billing-status`, and `manage-subscription` continue working cleanly
-- while no new checkout can be created.
--
-- Usage:
--   psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/pause-checkout.sql
--
-- To re-open Paddle checkout later:
--   psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/resume-checkout.sql
-- ============================================================================

BEGIN;

UPDATE public.payment_routes
   SET enabled = false,
       updated_at = now()
 WHERE enabled = true;

DO $$
DECLARE
  v_enabled_routes integer;
  v_failed_closed boolean := false;
  v_sqlstate text;
  v_message text;
BEGIN
  SELECT count(*)
    INTO v_enabled_routes
    FROM public.payment_routes
   WHERE enabled = true;

  IF v_enabled_routes <> 0 THEN
    RAISE EXCEPTION 'PAUSE CHECKOUT VERIFICATION FAILED: expected 0 enabled payment_routes, got %',
      v_enabled_routes;
  END IF;

  BEGIN
    PERFORM *
      FROM public.resolve_checkout_route(
        gen_random_uuid(),
        'menu_pass',
        'one_time',
        'any',
        'USD',
        true
      );
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS
      v_sqlstate = RETURNED_SQLSTATE,
      v_message = MESSAGE_TEXT;

    IF v_sqlstate = 'P0002' AND v_message = 'no_payment_route_available' THEN
      v_failed_closed := true;
    ELSE
      RAISE EXCEPTION 'PAUSE CHECKOUT VERIFICATION FAILED: expected SQLSTATE P0002 (no_payment_route_available), got % (%)',
        v_sqlstate, v_message;
    END IF;
  END;

  IF NOT v_failed_closed THEN
    RAISE EXCEPTION 'PAUSE CHECKOUT VERIFICATION FAILED: resolve_checkout_route(..., p_livemode => true) unexpectedly succeeded while checkout is paused';
  END IF;

  RAISE NOTICE 'PASS: checkout paused (enabled payment_routes = 0); resolve_checkout_route(..., p_livemode => true) failed closed with SQLSTATE P0002 (no_payment_route_available). Existing webhooks, refunds, get-billing-status, and manage-subscription remain active.';
END $$;

COMMIT;
