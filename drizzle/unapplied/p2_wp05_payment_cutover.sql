-- P2-WP05: Cutover migration (staged in drizzle/unapplied/ until the single maintenance window).
-- Switches database readers (get_effective_limits, consume_usage_quota_for, refund_eligibility_for)
-- to the neutral payment tables (entitlements, billing_subscriptions, payments), neutralizes
-- expire_stale_pending_purchases() as a safe no-op, and marks legacy tables deprecated.
-- Zero data statements: cron.schedule / cron.unschedule run separately via Lovable run_sql.

CREATE OR REPLACE FUNCTION public.get_effective_limits()
RETURNS TABLE(
  weekly_menu_limit integer,
  weekly_pdf_limit integer,
  saved_menu_limit integer,
  can_view_full_recipes boolean,
  pdf_watermarked boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tier public.subscription_tier;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT e.tier::public.subscription_tier
  INTO v_tier
  FROM public.entitlements e
  WHERE e.user_id = auth.uid()
    AND e.type = 'subscription'
    AND e.status = 'active'
    AND (e.ends_at IS NULL OR e.ends_at > now())
  ORDER BY e.updated_at DESC
  LIMIT 1;

  RETURN QUERY SELECT * FROM public.get_tier_limits(COALESCE(v_tier, 'free'));
END $$;

REVOKE ALL ON FUNCTION public.get_effective_limits() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_effective_limits() TO authenticated;

CREATE OR REPLACE FUNCTION public.consume_usage_quota_for(p_kind text, p_user uuid)
RETURNS TABLE(allowed boolean, used integer, quota integer, tier text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tier public.subscription_tier;
  v_week date;
  v_limit integer;
  v_used integer;
  v_enabled boolean;
BEGIN
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_kind NOT IN ('menu', 'pdf') THEN
    RAISE EXCEPTION 'Invalid quota kind';
  END IF;

  SELECT (value#>>'{}')::boolean INTO v_enabled
  FROM public.app_settings
  WHERE key = 'offers.subscription.enabled';
  IF v_enabled IS NULL THEN
    RAISE EXCEPTION 'quota_settings_unavailable';
  END IF;

  SELECT e.tier::public.subscription_tier
  INTO v_tier
  FROM public.entitlements e
  WHERE e.user_id = p_user
    AND e.type = 'subscription'
    AND e.status = 'active'
    AND (e.ends_at IS NULL OR e.ends_at > now())
  ORDER BY e.updated_at DESC
  LIMIT 1;

  IF NOT v_enabled OR v_tier IS NULL THEN
    v_tier := 'free';
  END IF;

  SELECT CASE WHEN p_kind = 'menu' THEN t.weekly_menu_limit ELSE t.weekly_pdf_limit END
  INTO v_limit
  FROM public.get_tier_limits(v_tier) t;

  v_week := date_trunc('week', now() AT TIME ZONE 'UTC')::date;
  INSERT INTO public.usage_counters(user_id) VALUES (p_user) ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.usage_counters uc
  SET weekly_menus = 0,
      weekly_pdfs = 0,
      week_start_date = v_week,
      updated_at = now()
  WHERE uc.user_id = p_user
    AND uc.week_start_date IS DISTINCT FROM v_week;

  UPDATE public.usage_counters uc
  SET weekly_menus = uc.weekly_menus + CASE WHEN p_kind = 'menu' THEN 1 ELSE 0 END,
      weekly_pdfs = uc.weekly_pdfs + CASE WHEN p_kind = 'pdf' THEN 1 ELSE 0 END,
      updated_at = now()
  WHERE uc.user_id = p_user
    AND CASE WHEN p_kind = 'menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END < v_limit
  RETURNING CASE WHEN p_kind = 'menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END INTO v_used;

  IF v_used IS NULL THEN
    SELECT CASE WHEN p_kind = 'menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END
    INTO v_used
    FROM public.usage_counters uc
    WHERE uc.user_id = p_user;
    RETURN QUERY SELECT false, COALESCE(v_used, 0), v_limit, v_tier::text;
  ELSE
    RETURN QUERY SELECT true, v_used, v_limit, v_tier::text;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.consume_usage_quota_for(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_usage_quota_for(text, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.refund_eligibility_for(p_user uuid, p_as_of timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s public.billing_subscriptions%ROWTYPE;
  v_subscription jsonb := NULL;
  v_exports integer;
  v_in_first boolean;
  v_reason text;
  v_passes jsonb;
BEGIN
  IF p_user IS NULL OR p_as_of IS NULL THEN
    RAISE EXCEPTION 'invalid_refund_lookup' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO s
  FROM public.billing_subscriptions
  WHERE user_id = p_user
    AND first_paid_at IS NOT NULL
    AND first_paid_at <= p_as_of
  ORDER BY first_paid_at DESC
  LIMIT 1;

  IF FOUND THEN
    SELECT count(*)::integer INTO v_exports
    FROM public.pdf_export_log l
    WHERE l.user_id = p_user
      AND NOT l.menu_pass_at_export
      AND l.created_at >= s.first_paid_at
      AND l.created_at <= p_as_of
      AND (s.first_cycle_end IS NULL OR l.created_at < s.first_cycle_end);

    v_in_first := s.first_cycle_end IS NULL OR p_as_of < s.first_cycle_end;
    v_reason := CASE
      WHEN NOT v_in_first THEN 'renewal'
      WHEN p_as_of > s.first_paid_at + interval '30 days' THEN 'outside_30_days'
      WHEN v_exports > 0 THEN 'exports_used'
      ELSE 'eligible'
    END;

    v_subscription := jsonb_build_object(
      'subscriptionId', s.provider_subscription_id,
      'startedAt', s.first_paid_at,
      'firstCycleEnd', s.first_cycle_end,
      'daysSinceStart', floor(extract(epoch FROM p_as_of - s.first_paid_at) / 86400)::integer,
      'inFirstCycle', v_in_first,
      'exportsCounted', v_exports,
      'eligible', v_reason = 'eligible',
      'reason', v_reason
    );
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'purchaseId', q.id,
           'menuId', q.menu_id,
           'menuTitle', q.menu_title_snapshot,
           'status', q.status,
           'purchasedAt', q.purchased_at,
           'daysSincePurchase', floor(extract(epoch FROM p_as_of - q.purchased_at) / 86400)::integer,
           'boughtDuringSubscription', q.during,
           'exportedSincePurchase', q.exported,
           'eligible', q.reason = 'eligible',
           'reason', q.reason) ORDER BY q.purchased_at DESC), '[]'::jsonb)
    INTO v_passes
    FROM (
      SELECT r.*, CASE
          WHEN r.status <> 'paid' THEN r.status
          WHEN p_as_of > r.purchased_at + interval '30 days' THEN 'outside_30_days'
          WHEN r.during THEN 'eligible'
          WHEN r.exported IS NULL THEN 'menu_record_unavailable'
          WHEN r.exported THEN 'exported_since_purchase'
          ELSE 'eligible' END AS reason
      FROM (
        SELECT p.id, p.menu_id, p.menu_title_snapshot, p.status,
               COALESCE(p.paid_at, p.created_at) AS purchased_at,
               COALESCE(p.had_active_subscription_at_purchase, false) AS during,
               CASE WHEN p.menu_id IS NULL THEN NULL ELSE EXISTS (
                 SELECT 1 FROM public.pdf_export_log l
                 WHERE l.user_id = p_user
                   AND l.menu_id = p.menu_id
                   AND l.created_at >= COALESCE(p.paid_at, p.created_at)
                   AND l.created_at <= p_as_of) END AS exported
        FROM public.payments p
        WHERE p.user_id = p_user
          AND p.kind = 'menu_pass'
          AND p.status IN ('paid', 'refunded', 'disputed')
          AND COALESCE(p.paid_at, p.created_at) <= p_as_of
      ) r
    ) q;

  RETURN jsonb_build_object('asOf', p_as_of, 'subscription', v_subscription, 'menuPasses', v_passes);
END $$;

REVOKE ALL ON FUNCTION public.refund_eligibility_for(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_eligibility_for(uuid, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.expire_stale_pending_purchases()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RETURN 0;
END $function$;

REVOKE ALL ON FUNCTION public.expire_stale_pending_purchases() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_pending_purchases() TO service_role, postgres;
COMMENT ON FUNCTION public.expire_stale_pending_purchases() IS 'DEPRECATED (P2-WP05): neutralized no-op; replaced by public.expire_stale_pending_payments().';

COMMENT ON TABLE public.menu_purchases IS 'DEPRECATED (P2-WP05): replaced by public.payments and public.entitlements.';
COMMENT ON TABLE public.subscriptions IS 'DEPRECATED (P2-WP05): replaced by public.billing_subscriptions and public.entitlements.';
COMMENT ON TABLE public.subscription_starts IS 'DEPRECATED (P2-WP05): replaced by public.billing_subscriptions (first_paid_at, first_cycle_end).';
COMMENT ON TABLE public.subscription_refunds IS 'DEPRECATED (P2-WP05): replaced by public.payments refund columns and public.entitlements.';
