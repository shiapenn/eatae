-- Update public.apply_payment_event from 0053_apply_payment_provider_price_id.sql:
-- 1) Guard payment.succeeded ON CONFLICT DO UPDATE so it never overwrites a payment whose status is
--    refunded, partially_refunded, or disputed.
-- 2) Enforce catalog price integrity on subscription.created / subscription.updated:
--    - Non-blank providerPriceId not found in catalog_prices (or not a subscription plan) raises unknown_catalog_price:<price_id>.
--    - Blank/null providerPriceId when no billing_subscriptions row exists raises unknown_catalog_price:missing.
--    - Blank/null providerPriceId when a billing_subscriptions row already exists keeps the COALESCE placeholders
--      so ON CONFLICT DO UPDATE preserves existing (provider_price_id, tier, billing_cycle) atomically.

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
  v_refund_delta integer;
  v_total_refunded integer;
  v_refund_id text;
  v_reason text;
  v_receipt_url text;
  v_lock_key bigint;
  v_followups jsonb := '[]'::jsonb;
  v_ent_id uuid;
  v_tombstone_payment_id uuid;
  v_sub_user_id uuid;
  v_sub_tier text;
  v_sub_cycle text;
  v_sub_status text;
  v_sub_period_start timestamptz;
  v_sub_period_end timestamptz;
  v_sub_cancel_at_end boolean;
  v_sub_cancel_at timestamptz;
  v_sub_canceled_at timestamptz;
  v_sub_price_id text;
  v_sub_row_exists boolean := false;
  v_evt_occurred_at timestamptz;
  v_existing_payment public.payments%ROWTYPE;
  v_conflict_status text;
BEGIN
  -- Lock event row for update
  SELECT * INTO v_evt FROM public.payment_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_event_not_found: %', p_event_id USING ERRCODE = 'P0002';
  END IF;

  IF v_evt.status IN ('processed', 'ignored') THEN
    RETURN jsonb_build_object(
      'status', CASE WHEN v_evt.status = 'processed' THEN 'already_processed' ELSE 'already_ignored' END,
      'event_id', p_event_id
    );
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
    v_sub_cancel_at := CASE
      WHEN NULLIF(v_sub->>'cancelAt', '') IS NOT NULL THEN (v_sub->>'cancelAt')::timestamptz
      WHEN (v_evt.raw->'data'->'object'->>'cancel_at') ~ '^[0-9]+$' THEN to_timestamp((v_evt.raw->'data'->'object'->>'cancel_at')::bigint)
      ELSE NULL
    END;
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
       ORDER BY (provider_session_id = v_provider_session_id) DESC NULLS LAST
       LIMIT 1
       FOR UPDATE;

      IF FOUND THEN
        v_user_id := COALESCE(v_user_id, v_existing_payment.user_id);
        v_menu_id := COALESCE(v_menu_id, v_existing_payment.menu_id);

        -- If already refunded or disputed, ignore checkout.completed
        IF v_existing_payment.status IN ('refunded', 'disputed') THEN
          v_evt.status := 'ignored';
        ELSE
          v_conflict_status := NULL;
          IF v_provider_payment_ref IS NOT NULL THEN
            SELECT status INTO v_conflict_status
              FROM public.payments
             WHERE provider = v_provider
               AND livemode = v_livemode
               AND provider_payment_ref = v_provider_payment_ref
               AND id <> v_existing_payment.id
             LIMIT 1;
          END IF;

          IF v_conflict_status IN ('refunded', 'disputed', 'partially_refunded') THEN
            v_evt.status := 'ignored';
          ELSE
            UPDATE public.payments
               SET status = 'paid',
                   provider_payment_ref = CASE
                     WHEN provider_payment_ref IS NOT NULL THEN provider_payment_ref
                     WHEN v_provider_payment_ref IS NOT NULL AND v_conflict_status IS NULL THEN v_provider_payment_ref
                     ELSE NULL
                   END,
                   provider_subscription_id = COALESCE(provider_subscription_id, v_provider_sub_id),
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
        DO UPDATE SET status = 'paid', updated_at = now()
        WHERE public.payments.status NOT IN ('refunded', 'partially_refunded', 'disputed');
      END IF;

    WHEN 'subscription.created', 'subscription.updated' THEN
      v_evt_occurred_at := CASE
        WHEN NULLIF(btrim(v_norm->>'occurredAt'), '') IS NOT NULL THEN (v_norm->>'occurredAt')::timestamptz
        ELSE NULL
      END;

      SELECT true, bs.user_id
        INTO v_sub_row_exists, v_sub_user_id
        FROM public.billing_subscriptions bs
       WHERE bs.provider = v_provider
         AND bs.livemode = v_livemode
         AND bs.provider_subscription_id = v_provider_sub_id
       LIMIT 1;
      v_sub_row_exists := COALESCE(v_sub_row_exists, false);

      IF v_sub_row_exists
         AND v_evt_occurred_at IS NOT NULL
         AND v_provider_sub_id IS NOT NULL
         AND EXISTS (
           SELECT 1
             FROM public.payment_events pe
            WHERE pe.provider = v_provider
              AND pe.livemode = v_livemode
              AND pe.status = 'processed'
              AND pe.id <> p_event_id
              AND pe.normalized->>'type' IN ('subscription.created', 'subscription.updated', 'subscription.canceled')
              AND COALESCE(
                    pe.normalized->'subscription'->>'providerSubscriptionId',
                    pe.normalized->'payment'->>'providerSubscriptionId'
                  ) = v_provider_sub_id
              AND NULLIF(btrim(pe.normalized->>'occurredAt'), '') IS NOT NULL
              AND (pe.normalized->>'occurredAt')::timestamptz > v_evt_occurred_at
         ) THEN
        v_user_id := COALESCE(v_user_id, v_sub_user_id);
        v_evt.status := 'ignored';
      ELSE
        v_sub_price_id := CASE
          WHEN v_sub IS NOT NULL THEN NULLIF(btrim(v_sub->>'providerPriceId'), '')
          ELSE NULL
        END;

        -- Resolve tier and cycle from catalog_prices using provider_price_id
        v_sub_tier := NULL;
        v_sub_cycle := NULL;
        IF v_sub_price_id IS NOT NULL THEN
          SELECT CASE
                   WHEN product_key = 'subscription.home_chef' THEN 'home_chef'
                   WHEN product_key = 'subscription.pro_host' THEN 'pro_host'
                   ELSE NULL
                 END, cycle
            INTO v_sub_tier, v_sub_cycle
            FROM public.catalog_prices
           WHERE provider = v_provider
             AND livemode = v_livemode
             AND provider_price_id = v_sub_price_id
           LIMIT 1;

          IF v_sub_tier IS NULL OR v_sub_cycle IS NULL THEN
            RAISE EXCEPTION 'unknown_catalog_price:%', v_sub_price_id USING ERRCODE = 'P0002';
          END IF;
        ELSIF NOT v_sub_row_exists THEN
          RAISE EXCEPTION 'unknown_catalog_price:missing' USING ERRCODE = 'P0002';
        END IF;

        v_sub_tier := COALESCE(v_sub_tier, 'home_chef');
        v_sub_cycle := COALESCE(v_sub_cycle, 'monthly');
        v_sub_status := COALESCE(v_sub_status, 'active');

        -- Upsert billing_subscriptions
        INSERT INTO public.billing_subscriptions (
          user_id, provider, livemode, provider_subscription_id, provider_customer_id, provider_price_id,
          tier, billing_cycle, status, current_period_start, current_period_end, cancel_at_period_end,
          cancel_at, canceled_at, first_paid_at, first_cycle_end
        ) VALUES (
          v_user_id, v_provider, v_livemode, v_provider_sub_id, v_provider_customer_id, v_sub_price_id,
          v_sub_tier, v_sub_cycle, v_sub_status, v_sub_period_start, v_sub_period_end, v_sub_cancel_at_end,
          v_sub_cancel_at, v_sub_canceled_at,
          CASE WHEN v_sub_status IN ('active', 'trialing') THEN COALESCE(v_sub_period_start, now()) ELSE NULL END,
          CASE WHEN v_sub_status IN ('active', 'trialing') THEN COALESCE(v_sub_period_end, now() + interval '30 days') ELSE NULL END
        )
        ON CONFLICT (provider, livemode, provider_subscription_id)
        DO UPDATE SET
          user_id = COALESCE(billing_subscriptions.user_id, EXCLUDED.user_id),
          provider_price_id = COALESCE(EXCLUDED.provider_price_id, billing_subscriptions.provider_price_id),
          tier = CASE
            WHEN EXCLUDED.provider_price_id IS NOT NULL THEN EXCLUDED.tier
            ELSE billing_subscriptions.tier
          END,
          billing_cycle = CASE
            WHEN EXCLUDED.provider_price_id IS NOT NULL THEN EXCLUDED.billing_cycle
            ELSE billing_subscriptions.billing_cycle
          END,
          status = EXCLUDED.status,
          current_period_start = COALESCE(EXCLUDED.current_period_start, billing_subscriptions.current_period_start),
          current_period_end = COALESCE(EXCLUDED.current_period_end, billing_subscriptions.current_period_end),
          cancel_at_period_end = EXCLUDED.cancel_at_period_end,
          cancel_at = EXCLUDED.cancel_at,
          canceled_at = EXCLUDED.canceled_at,
          updated_at = now()
        RETURNING id, user_id, status, tier INTO v_ent_id, v_user_id, v_sub_status, v_sub_tier;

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
      END IF;

    WHEN 'subscription.canceled' THEN
      UPDATE public.billing_subscriptions
         SET status = 'canceled',
             cancel_at_period_end = false,
             cancel_at = NULL,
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

      v_refund_delta := COALESCE(NULLIF(v_refunded_amount_cents, 0), v_amount_cents, 0);

      IF FOUND THEN
        v_user_id := v_existing_payment.user_id;
        v_menu_id := v_existing_payment.menu_id;
        v_provider_sub_id := COALESCE(v_provider_sub_id, v_existing_payment.provider_subscription_id);

        IF v_provider = 'paddle' AND v_refund_id IS NOT NULL AND btrim(v_refund_id) <> '' AND v_refund_delta > 0 THEN
          -- Paddle refunds are incremental per-adjustment; deduplicate by (provider, livemode, refund_id) and sum.
          INSERT INTO public.payment_refunds (
            payment_id, provider, livemode, refund_id, amount_cents, currency, reason, occurred_at
          ) VALUES (
            v_existing_payment.id, v_provider, v_livemode, v_refund_id, v_refund_delta,
            v_currency, v_reason, COALESCE(NULLIF(v_norm->>'occurredAt', '')::timestamptz, now())
          )
          ON CONFLICT (provider, livemode, refund_id) DO NOTHING;

          SELECT LEAST(v_existing_payment.amount_cents, COALESCE(SUM(amount_cents), 0))
            INTO v_total_refunded
            FROM public.payment_refunds
           WHERE payment_id = v_existing_payment.id;

          UPDATE public.payments
             SET status = 'refunded',
                 refunded_amount_cents = GREATEST(refunded_amount_cents, v_total_refunded),
                 refund_id = COALESCE(v_refund_id, refund_id),
                 refund_reason = COALESCE(v_reason, refund_reason),
                 refunded_at = COALESCE(refunded_at, now()),
                 updated_at = now()
           WHERE id = v_existing_payment.id;
        ELSE
          -- Cumulative refund providers (Stripe charge.refunded) or legacy events without refund_id.
          UPDATE public.payments
             SET status = 'refunded',
                 refunded_amount_cents = GREATEST(
                   refunded_amount_cents,
                   LEAST(amount_cents, COALESCE(NULLIF(v_refund_delta, 0), amount_cents))
                 ),
                 refund_id = COALESCE(v_refund_id, refund_id),
                 refund_reason = COALESCE(v_reason, refund_reason),
                 refunded_at = COALESCE(refunded_at, now()),
                 updated_at = now()
           WHERE id = v_existing_payment.id;
        END IF;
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
            'refunded', COALESCE(v_amount_cents, 0), v_currency, COALESCE(NULLIF(v_refund_delta, 0), COALESCE(v_amount_cents, 0)),
            v_refund_id, v_reason, now()
          ) RETURNING id INTO v_tombstone_payment_id;

          IF v_provider = 'paddle' AND v_refund_id IS NOT NULL AND btrim(v_refund_id) <> '' AND v_refund_delta > 0 THEN
            INSERT INTO public.payment_refunds (
              payment_id, provider, livemode, refund_id, amount_cents, currency, reason, occurred_at
            ) VALUES (
              v_tombstone_payment_id, v_provider, v_livemode, v_refund_id, v_refund_delta,
              v_currency, v_reason, COALESCE(NULLIF(v_norm->>'occurredAt', '')::timestamptz, now())
            )
            ON CONFLICT (provider, livemode, refund_id) DO NOTHING;
          END IF;
        END IF;
      END IF;

      -- Revoke entitlements (v1 decision: any payment.refunded revokes access)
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
