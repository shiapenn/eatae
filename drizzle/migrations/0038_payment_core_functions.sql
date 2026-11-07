-- P1-WP03A: Core transactional functions (resolve_checkout_route, apply_payment_event).
-- Additive DDL only; zero data statements.
-- SECURITY DEFINER, fixed search_path = public, pg_temp, least-privilege grants.

-- 1. resolve_checkout_route
-- Finds the matching route rule, checks provider is enabled and not retired,
-- matches against catalog_prices for the given kind/cycle/currency, and returns the chosen provider and catalog price.
DROP FUNCTION IF EXISTS public.resolve_checkout_route(uuid, text, text, text, boolean);

CREATE OR REPLACE FUNCTION public.resolve_checkout_route(
  p_user_id uuid,
  p_kind text,
  p_cycle text DEFAULT NULL,
  p_region text DEFAULT 'any',
  p_currency text DEFAULT 'USD',
  p_livemode boolean DEFAULT false
)
RETURNS TABLE (
  provider text,
  product_key text,
  cycle text,
  amount_cents integer,
  currency text,
  provider_price_id text,
  provider_product_id text,
  presentation_type text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_route record;
  v_catalog record;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id_required' USING ERRCODE = '42501';
  END IF;

  IF p_kind NOT IN ('menu_pass', 'subscription.home_chef', 'subscription.pro_host') THEN
    RAISE EXCEPTION 'invalid_checkout_kind: %', p_kind USING ERRCODE = '22023';
  END IF;

  IF p_kind = 'menu_pass' THEN
    p_cycle := COALESCE(p_cycle, 'one_time');
    IF p_cycle <> 'one_time' THEN
      RAISE EXCEPTION 'invalid_cycle_for_menu_pass: %', p_cycle USING ERRCODE = '22023';
    END IF;
  ELSE
    IF p_cycle IS NULL OR p_cycle NOT IN ('monthly', 'annual') THEN
      RAISE EXCEPTION 'cycle_required' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Select highest priority enabled route where provider is enabled and not retired
  SELECT r.provider, r.kind, r.region, r.currency
    INTO v_route
    FROM public.payment_routes r
    JOIN public.payment_providers p ON p.provider = r.provider
   WHERE r.enabled = true
     AND p.enabled = true
     AND p.retired = false
     AND (r.kind = 'any' OR r.kind = CASE WHEN p_kind = 'menu_pass' THEN 'menu_pass' ELSE 'subscription' END)
     AND (r.region = 'any' OR lower(r.region) = lower(p_region))
     AND (r.currency = 'any' OR upper(r.currency) = upper(p_currency))
   ORDER BY r.priority ASC
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'no_payment_route_available' USING ERRCODE = 'P0002';
  END IF;

  -- Match active catalog price for this provider, product_key, cycle, livemode and currency
  SELECT c.provider, c.product_key, c.cycle, c.amount_cents, c.currency, c.provider_price_id, c.provider_product_id
    INTO v_catalog
    FROM public.catalog_prices c
   WHERE c.provider = v_route.provider
     AND c.product_key = p_kind
     AND c.cycle = p_cycle
     AND c.livemode = p_livemode
     AND upper(c.currency) = upper(p_currency)
     AND c.active = true
   ORDER BY c.created_at DESC
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'no_active_catalog_price: % / % / %', v_route.provider, p_kind, p_cycle USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY SELECT
    v_catalog.provider,
    v_catalog.product_key,
    v_catalog.cycle,
    v_catalog.amount_cents,
    v_catalog.currency,
    v_catalog.provider_price_id,
    v_catalog.provider_product_id,
    CASE WHEN v_catalog.provider = 'paddle' THEN 'overlay' ELSE 'redirect' END;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_checkout_route(uuid, text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_checkout_route(uuid, text, text, text, text, boolean) TO service_role;

-- 2. apply_payment_event
-- Applies a stored normalized payment event in one transaction under an advisory lock.
CREATE OR REPLACE FUNCTION public.apply_payment_event(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_evt public.payment_events%ROWTYPE;
  v_norm jsonb;
  v_type text;
  v_user_id uuid;
  v_provider text;
  v_livemode boolean;
  v_provider_event_id text;
  v_payment jsonb;
  v_sub jsonb;
  v_provider_session_id text;
  v_provider_payment_ref text;
  v_provider_sub_id text;
  v_provider_customer_id text;
  v_menu_id uuid;
  v_amount_cents integer;
  v_currency text;
  v_tax_cents integer;
  v_refunded_amount_cents integer;
  v_refund_id text;
  v_reason text;
  v_receipt_url text;
  v_lock_key bigint;
  v_followups jsonb := '[]'::jsonb;
  v_ent_id uuid;
  v_sub_user_id uuid;
  v_sub_tier text;
  v_sub_cycle text;
  v_sub_status text;
  v_sub_period_start timestamptz;
  v_sub_period_end timestamptz;
  v_sub_cancel_at_end boolean;
  v_sub_canceled_at timestamptz;
  v_existing_payment public.payments%ROWTYPE;
BEGIN
  -- Lock event row for update
  SELECT * INTO v_evt FROM public.payment_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_event_not_found: %', p_event_id USING ERRCODE = 'P0002';
  END IF;

  IF v_evt.status = 'processed' THEN
    RETURN jsonb_build_object('status', 'already_processed', 'event_id', p_event_id);
  END IF;

  v_norm := v_evt.normalized;
  v_type := v_norm->>'type';
  v_provider := v_evt.provider;
  v_livemode := v_evt.livemode;
  v_provider_event_id := v_evt.provider_event_id;
  v_user_id := (v_norm->>'userId')::uuid;

  v_payment := v_norm->'payment';
  v_sub := v_norm->'subscription';

  IF v_payment IS NOT NULL THEN
    v_provider_session_id := v_payment->>'providerSessionId';
    v_provider_payment_ref := v_payment->>'providerPaymentRef';
    v_provider_sub_id := v_payment->>'providerSubscriptionId';
    v_menu_id := (v_payment->>'menuId')::uuid;
    v_amount_cents := (v_payment->>'amountCents')::integer;
    v_currency := COALESCE(v_payment->>'currency', 'USD');
    v_tax_cents := COALESCE((v_payment->>'taxCents')::integer, 0);
    v_refunded_amount_cents := COALESCE((v_payment->>'refundedAmountCents')::integer, 0);
    v_refund_id := v_payment->>'refundId';
    v_reason := v_payment->>'reason';
    v_receipt_url := v_payment->>'receiptUrl';
  END IF;

  IF v_sub IS NOT NULL THEN
    v_provider_sub_id := COALESCE(v_provider_sub_id, v_sub->>'providerSubscriptionId');
    v_provider_customer_id := COALESCE(v_norm->>'providerCustomerId', v_sub->>'providerCustomerId');
    v_sub_status := v_sub->>'status';
    v_sub_period_start := (v_sub->>'currentPeriodStart')::timestamptz;
    v_sub_period_end := (v_sub->>'currentPeriodEnd')::timestamptz;
    v_sub_cancel_at_end := COALESCE((v_sub->>'cancelAtPeriodEnd')::boolean, false);
    v_sub_canceled_at := (v_sub->>'canceledAt')::timestamptz;
  END IF;

  IF v_provider_customer_id IS NULL AND v_norm ? 'providerCustomerId' THEN
    v_provider_customer_id := v_norm->>'providerCustomerId';
  END IF;

  -- Establish advisory lock key based on payment ref, session, or subscription id
  v_lock_key := ('x' || substr(md5(v_provider || ':' || COALESCE(v_provider_sub_id, v_provider_payment_ref, v_provider_session_id, v_provider_event_id)), 1, 15))::bit(64)::bigint;
  PERFORM pg_advisory_xact_lock(v_lock_key);

  -- Store customer mapping if customer and user are present
  IF v_user_id IS NOT NULL AND v_provider_customer_id IS NOT NULL AND btrim(v_provider_customer_id) <> '' THEN
    INSERT INTO public.payment_customers (user_id, provider, livemode, provider_customer_id)
    VALUES (v_user_id, v_provider, v_livemode, v_provider_customer_id)
    ON CONFLICT (provider, livemode, provider_customer_id) DO NOTHING;
  END IF;

  -- Fallback user lookup if missing from event custom data
  IF v_user_id IS NULL AND v_provider_customer_id IS NOT NULL THEN
    SELECT user_id INTO v_user_id
      FROM public.payment_customers
     WHERE provider = v_provider AND livemode = v_livemode AND provider_customer_id = v_provider_customer_id;
  END IF;

  -- EVENT MATRIX APPLICATION
  CASE v_type
    WHEN 'checkout.completed' THEN
      -- Find existing payment row by session ID or payment ref
      SELECT * INTO v_existing_payment
        FROM public.payments
       WHERE provider = v_provider AND livemode = v_livemode
         AND ((v_provider_session_id IS NOT NULL AND provider_session_id = v_provider_session_id)
              OR (v_provider_payment_ref IS NOT NULL AND provider_payment_ref = v_provider_payment_ref))
       LIMIT 1
       FOR UPDATE;

      IF FOUND THEN
        v_user_id := COALESCE(v_user_id, v_existing_payment.user_id);
        v_menu_id := COALESCE(v_menu_id, v_existing_payment.menu_id);

        -- If already refunded or disputed, ignore checkout.completed
        IF v_existing_payment.status IN ('refunded', 'disputed') THEN
          v_evt.status := 'ignored';
        ELSE
          UPDATE public.payments
             SET status = 'paid',
                 amount_cents = COALESCE(v_amount_cents, amount_cents),
                 currency = COALESCE(v_currency, currency),
                 tax_cents = COALESCE(v_tax_cents, tax_cents),
                 receipt_url = COALESCE(v_receipt_url, receipt_url),
                 paid_at = COALESCE(paid_at, now()),
                 updated_at = now()
           WHERE id = v_existing_payment.id;

          -- Grant menu_pass entitlement if kind is menu_pass
          IF v_existing_payment.kind = 'menu_pass' AND v_menu_id IS NOT NULL THEN
            INSERT INTO public.entitlements (user_id, type, menu_id, status, source, payment_id)
            VALUES (v_user_id, 'menu_pass', v_menu_id, 'active', 'payment', v_existing_payment.id)
            ON CONFLICT (menu_id) WHERE type = 'menu_pass' AND status = 'active' AND menu_id IS NOT NULL
            DO UPDATE SET status = 'active', updated_at = now();
          END IF;
        END IF;
      ELSE
        -- Insert new payment row if not found (e.g. direct webhook before return)
        IF v_user_id IS NULL THEN
          RAISE EXCEPTION 'unknown_customer' USING ERRCODE = 'P0002';
        END IF;

        INSERT INTO public.payments (
          user_id, provider, livemode, kind, provider_session_id, provider_payment_ref,
          provider_subscription_id, menu_id, status, amount_cents, currency, tax_cents, receipt_url, paid_at
        ) VALUES (
          v_user_id, v_provider, v_livemode,
          CASE WHEN v_provider_sub_id IS NOT NULL THEN 'subscription' ELSE 'menu_pass' END,
          v_provider_session_id, v_provider_payment_ref, v_provider_sub_id, v_menu_id,
          'paid', COALESCE(v_amount_cents, 0), v_currency, v_tax_cents, v_receipt_url, now()
        ) RETURNING id INTO v_ent_id;

        IF v_menu_id IS NOT NULL THEN
          INSERT INTO public.entitlements (user_id, type, menu_id, status, source, payment_id)
          VALUES (v_user_id, 'menu_pass', v_menu_id, 'active', 'payment', v_ent_id)
          ON CONFLICT (menu_id) WHERE type = 'menu_pass' AND status = 'active' AND menu_id IS NOT NULL
          DO UPDATE SET status = 'active', updated_at = now();
        END IF;
      END IF;

    WHEN 'checkout.failed', 'checkout.expired' THEN
      UPDATE public.payments
         SET status = CASE WHEN v_type = 'checkout.expired' THEN 'expired' ELSE 'failed' END,
             updated_at = now()
       WHERE provider = v_provider AND livemode = v_livemode
         AND ((v_provider_session_id IS NOT NULL AND provider_session_id = v_provider_session_id)
              OR (v_provider_payment_ref IS NOT NULL AND provider_payment_ref = v_provider_payment_ref))
         AND status = 'pending';

    WHEN 'payment.succeeded' THEN
      -- Renewal charge or recurring invoice payment
      IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'unknown_customer' USING ERRCODE = 'P0002';
      END IF;

      IF v_amount_cents IS NOT NULL THEN
        INSERT INTO public.payments (
          user_id, provider, livemode, kind, provider_session_id, provider_payment_ref,
          provider_subscription_id, menu_id, status, amount_cents, currency, tax_cents, receipt_url, paid_at
        ) VALUES (
          v_user_id, v_provider, v_livemode,
          CASE WHEN v_provider_sub_id IS NOT NULL THEN 'subscription' ELSE 'menu_pass' END,
          v_provider_session_id, v_provider_payment_ref, v_provider_sub_id, v_menu_id,
          'paid', v_amount_cents, v_currency, v_tax_cents, v_receipt_url, now()
        )
        ON CONFLICT (provider, livemode, provider_payment_ref) WHERE provider_payment_ref IS NOT NULL
        DO UPDATE SET status = 'paid', updated_at = now();
      END IF;

    WHEN 'subscription.created', 'subscription.updated' THEN
      -- Resolve tier and cycle from catalog_prices using provider_price_id
      IF v_sub IS NOT NULL AND v_sub ? 'providerPriceId' THEN
        SELECT CASE
                 WHEN product_key = 'subscription.home_chef' THEN 'home_chef'
                 WHEN product_key = 'subscription.pro_host' THEN 'pro_host'
                 ELSE NULL
               END, cycle
          INTO v_sub_tier, v_sub_cycle
          FROM public.catalog_prices
         WHERE provider = v_provider
           AND livemode = v_livemode
           AND provider_price_id = v_sub->>'providerPriceId'
         LIMIT 1;
      END IF;

      v_sub_tier := COALESCE(v_sub_tier, 'home_chef');
      v_sub_cycle := COALESCE(v_sub_cycle, 'monthly');
      v_sub_status := COALESCE(v_sub_status, 'active');

      -- Upsert billing_subscriptions
      INSERT INTO public.billing_subscriptions (
        user_id, provider, livemode, provider_subscription_id, provider_customer_id, provider_price_id,
        tier, billing_cycle, status, current_period_start, current_period_end, cancel_at_period_end,
        canceled_at, first_paid_at, first_cycle_end
      ) VALUES (
        v_user_id, v_provider, v_livemode, v_provider_sub_id, v_provider_customer_id, v_sub->>'providerPriceId',
        v_sub_tier, v_sub_cycle, v_sub_status, v_sub_period_start, v_sub_period_end, v_sub_cancel_at_end,
        v_sub_canceled_at,
        CASE WHEN v_sub_status IN ('active', 'trialing') THEN COALESCE(v_sub_period_start, now()) ELSE NULL END,
        CASE WHEN v_sub_status IN ('active', 'trialing') THEN COALESCE(v_sub_period_end, now() + interval '30 days') ELSE NULL END
      )
      ON CONFLICT (provider, livemode, provider_subscription_id)
      DO UPDATE SET
        user_id = COALESCE(billing_subscriptions.user_id, EXCLUDED.user_id),
        tier = EXCLUDED.tier,
        billing_cycle = EXCLUDED.billing_cycle,
        status = EXCLUDED.status,
        current_period_start = EXCLUDED.current_period_start,
        current_period_end = EXCLUDED.current_period_end,
        cancel_at_period_end = EXCLUDED.cancel_at_period_end,
        canceled_at = EXCLUDED.canceled_at,
        updated_at = now()
      RETURNING id, user_id, status INTO v_ent_id, v_user_id, v_sub_status;

      IF v_user_id IS NULL AND v_sub_status IN ('active', 'trialing', 'past_due') THEN
        RAISE EXCEPTION 'unknown_customer' USING ERRCODE = 'P0002';
      END IF;

      -- Update or grant subscription entitlement
      IF v_user_id IS NOT NULL THEN
        IF v_sub_status IN ('active', 'trialing', 'past_due') THEN
          INSERT INTO public.entitlements (user_id, type, tier, status, source, subscription_id, starts_at, ends_at)
          VALUES (v_user_id, 'subscription', v_sub_tier, 'active', 'subscription', v_ent_id, COALESCE(v_sub_period_start, now()), v_sub_period_end)
          ON CONFLICT (user_id) WHERE type = 'subscription' AND status = 'active'
          DO UPDATE SET
            tier = EXCLUDED.tier,
            ends_at = EXCLUDED.ends_at,
            updated_at = now();
        ELSE
          UPDATE public.entitlements
             SET status = 'ended', updated_at = now()
           WHERE user_id = v_user_id AND type = 'subscription' AND status = 'active';
        END IF;
      END IF;

    WHEN 'subscription.canceled' THEN
      UPDATE public.billing_subscriptions
         SET status = 'canceled',
             cancel_at_period_end = false,
             canceled_at = COALESCE(v_sub_canceled_at, now()),
             updated_at = now()
       WHERE provider = v_provider AND livemode = v_livemode AND provider_subscription_id = v_provider_sub_id
       RETURNING user_id INTO v_sub_user_id;

      v_user_id := COALESCE(v_user_id, v_sub_user_id);

      IF v_user_id IS NOT NULL THEN
        UPDATE public.entitlements
           SET status = 'ended', updated_at = now()
         WHERE user_id = v_user_id AND type = 'subscription' AND status = 'active';
      END IF;

    WHEN 'payment.refunded' THEN
      -- Find payment row by ref or session
      SELECT * INTO v_existing_payment
        FROM public.payments
       WHERE provider = v_provider AND livemode = v_livemode
         AND ((v_provider_payment_ref IS NOT NULL AND provider_payment_ref = v_provider_payment_ref)
              OR (v_provider_session_id IS NOT NULL AND provider_session_id = v_provider_session_id))
       LIMIT 1
       FOR UPDATE;

      IF FOUND THEN
        v_user_id := v_existing_payment.user_id;
        v_menu_id := v_existing_payment.menu_id;
        v_provider_sub_id := COALESCE(v_provider_sub_id, v_existing_payment.provider_subscription_id);

        UPDATE public.payments
           SET status = 'refunded',
               refunded_amount_cents = COALESCE(v_amount_cents, amount_cents),
               refund_id = COALESCE(v_refund_id, refund_id),
               refund_reason = COALESCE(v_reason, refund_reason),
               refunded_at = now(),
               updated_at = now()
         WHERE id = v_existing_payment.id;
      ELSE
        -- Tombstone row if refund arrives before checkout
        IF v_user_id IS NOT NULL THEN
          INSERT INTO public.payments (
            user_id, provider, livemode, kind, provider_session_id, provider_payment_ref,
            provider_subscription_id, menu_id, status, amount_cents, currency, refunded_amount_cents,
            refund_id, refund_reason, refunded_at
          ) VALUES (
            v_user_id, v_provider, v_livemode,
            CASE WHEN v_provider_sub_id IS NOT NULL THEN 'subscription' ELSE 'menu_pass' END,
            v_provider_session_id, v_provider_payment_ref, v_provider_sub_id, v_menu_id,
            'refunded', COALESCE(v_amount_cents, 0), v_currency, COALESCE(v_amount_cents, 0),
            v_refund_id, v_reason, now()
          );
        END IF;
      END IF;

      -- Revoke entitlements
      IF v_menu_id IS NOT NULL AND v_user_id IS NOT NULL THEN
        UPDATE public.entitlements
           SET status = 'revoked', revoked_reason = 'refund', revoked_at = now(), updated_at = now()
         WHERE user_id = v_user_id AND menu_id = v_menu_id AND type = 'menu_pass';
      END IF;

      IF v_provider_sub_id IS NOT NULL THEN
        UPDATE public.billing_subscriptions
           SET status = 'canceled', canceled_at = now(), updated_at = now()
         WHERE provider = v_provider AND livemode = v_livemode AND provider_subscription_id = v_provider_sub_id
         RETURNING id, user_id INTO v_ent_id, v_sub_user_id;

        v_user_id := COALESCE(v_user_id, v_sub_user_id);

        IF v_user_id IS NOT NULL AND v_ent_id IS NOT NULL THEN
          UPDATE public.entitlements
             SET status = 'revoked', revoked_reason = 'refund', revoked_at = now(), updated_at = now()
           WHERE user_id = v_user_id AND type = 'subscription' AND subscription_id = v_ent_id;
        END IF;

        -- Record provider follow-up to cancel at provider
        v_followups := jsonb_build_array(jsonb_build_object(
          'action', 'cancel_subscription',
          'provider', v_provider,
          'provider_subscription_id', v_provider_sub_id
        ));
      END IF;

    WHEN 'payment.disputed' THEN
      SELECT * INTO v_existing_payment
        FROM public.payments
       WHERE provider = v_provider AND livemode = v_livemode
         AND ((v_provider_payment_ref IS NOT NULL AND provider_payment_ref = v_provider_payment_ref)
              OR (v_provider_session_id IS NOT NULL AND provider_session_id = v_provider_session_id))
       LIMIT 1
       FOR UPDATE;

      IF FOUND THEN
        v_user_id := v_existing_payment.user_id;
        v_menu_id := v_existing_payment.menu_id;
        v_provider_sub_id := COALESCE(v_provider_sub_id, v_existing_payment.provider_subscription_id);

        UPDATE public.payments
           SET status = 'disputed', updated_at = now()
         WHERE id = v_existing_payment.id;
      END IF;

      IF v_menu_id IS NOT NULL AND v_user_id IS NOT NULL THEN
        UPDATE public.entitlements
           SET status = 'revoked', revoked_reason = 'dispute', revoked_at = now(), updated_at = now()
         WHERE user_id = v_user_id AND menu_id = v_menu_id AND type = 'menu_pass';
      END IF;

      IF v_provider_sub_id IS NOT NULL THEN
        UPDATE public.billing_subscriptions
           SET status = 'canceled', canceled_at = now(), updated_at = now()
         WHERE provider = v_provider AND livemode = v_livemode AND provider_subscription_id = v_provider_sub_id
         RETURNING id, user_id INTO v_ent_id, v_sub_user_id;

        v_user_id := COALESCE(v_user_id, v_sub_user_id);

        IF v_user_id IS NOT NULL AND v_ent_id IS NOT NULL THEN
          UPDATE public.entitlements
             SET status = 'revoked', revoked_reason = 'dispute', revoked_at = now(), updated_at = now()
           WHERE user_id = v_user_id AND type = 'subscription' AND subscription_id = v_ent_id;
        END IF;
      END IF;

    WHEN 'payment.dispute_resolved' THEN
      -- Record only; no automatic restore
      UPDATE public.payments
         SET updated_at = now()
       WHERE provider = v_provider AND livemode = v_livemode
         AND ((v_provider_payment_ref IS NOT NULL AND provider_payment_ref = v_provider_payment_ref)
              OR (v_provider_session_id IS NOT NULL AND provider_session_id = v_provider_session_id));

    WHEN 'unknown' THEN
      v_evt.status := 'ignored';

    ELSE
      v_evt.status := 'ignored';
  END CASE;

  -- Mark event as processed (or ignored) and record followups
  IF v_evt.status IS DISTINCT FROM 'ignored' THEN
    v_evt.status := 'processed';
  END IF;

  UPDATE public.payment_events
     SET status = v_evt.status,
         followups = v_followups,
         processed_at = now(),
         updated_at = now()
   WHERE id = p_event_id;

  -- Emit server event into public.menu_events for analytics
  IF v_type IN ('checkout.completed', 'payment.succeeded', 'subscription.created') THEN
    PERFORM public.emit_menu_event('purchase_completed', v_user_id, v_menu_id, jsonb_build_object(
      'purchase_id', COALESCE(v_provider_payment_ref, v_provider_session_id, v_provider_event_id),
      'amount_cents', v_amount_cents,
      'currency', v_currency
    ), 'p1-wp03a');
  ELSIF v_type = 'payment.refunded' THEN
    PERFORM public.emit_menu_event('refund_issued', v_user_id, v_menu_id, jsonb_build_object(
      'purchase_id', COALESCE(v_provider_payment_ref, v_provider_session_id, v_provider_event_id),
      'amount_cents', v_amount_cents,
      'currency', v_currency
    ), 'p1-wp03a');
  ELSIF v_type = 'subscription.canceled' THEN
    PERFORM public.emit_menu_event('subscription_canceled', v_user_id, NULL, jsonb_build_object(
      'reason_code', 'canceled'
    ), 'p1-wp03a');
  END IF;

  RETURN jsonb_build_object(
    'status', v_evt.status,
    'event_id', p_event_id,
    'type', v_type,
    'followups', v_followups
  );
EXCEPTION
  WHEN OTHERS THEN
    IF SQLERRM LIKE 'payment_event_not_found%' THEN
      RAISE;
    END IF;

    UPDATE public.payment_events
       SET status = 'failed',
           last_error = SQLERRM,
           attempts = attempts + 1,
           updated_at = now()
     WHERE id = p_event_id;

    RETURN jsonb_build_object(
      'status', 'failed',
      'error', SQLERRM,
      'event_id', p_event_id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_payment_event(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_payment_event(uuid) TO service_role;
