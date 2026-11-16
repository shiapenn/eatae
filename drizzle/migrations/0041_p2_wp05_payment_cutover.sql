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

CREATE OR REPLACE FUNCTION public.menu_lifecycle_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.status = 'saved' AND NEW.status = 'deleted' THEN
    NEW.deleted_at := now();
    NEW.is_shared := false;
    NEW.purge_at := now() + CASE
      WHEN EXISTS (
        SELECT 1 FROM public.payments p
        WHERE p.menu_id = NEW.id AND p.kind = 'menu_pass' AND p.status = 'paid'
      ) OR EXISTS (
        SELECT 1 FROM public.entitlements e
        WHERE e.menu_id = NEW.id AND e.type = 'menu_pass' AND e.status = 'active'
      )
      THEN interval '30 days'
      ELSE interval '7 days'
    END;
  END IF;
  IF OLD.status = 'deleted' AND NEW.status = 'saved' THEN
    IF current_setting('eatae.restoring', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'restore_requires_rpc' USING ERRCODE = '42501';
    END IF;
    NEW.deleted_at := NULL;
    NEW.purge_at := NULL;
    NEW.is_shared := false;
  END IF;
  IF NEW.status = 'deleted' THEN
    NEW.is_shared := false;
    IF NEW.menu_name IS DISTINCT FROM OLD.menu_name THEN
      RAISE EXCEPTION 'deleted_menu_cannot_be_renamed' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.restore_saved_menu(p_menu uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  m public.saved_menus;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO m FROM public.saved_menus WHERE id = p_menu AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'menu_not_found' USING ERRCODE = '42501';
  END IF;
  IF m.status = 'saved' THEN
    RETURN jsonb_build_object('state', 'already_saved');
  END IF;
  IF NOT (
    EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.menu_id = m.id AND p.user_id = auth.uid() AND p.kind = 'menu_pass' AND p.status = 'paid'
    ) OR EXISTS (
      SELECT 1 FROM public.entitlements e
      WHERE e.menu_id = m.id AND e.user_id = auth.uid() AND e.type = 'menu_pass' AND e.status = 'active'
    )
  ) THEN
    RAISE EXCEPTION 'restore_not_paid' USING ERRCODE = '42501';
  END IF;
  IF (m.purge_at > now()) IS NOT TRUE THEN
    RAISE EXCEPTION 'restore_expired' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('eatae.restoring', 'on', true);
  UPDATE public.saved_menus SET status = 'saved' WHERE id = m.id AND user_id = auth.uid();
  PERFORM set_config('eatae.restoring', 'off', true);
  RETURN jsonb_build_object('state', 'restored', 'id', m.id);
END $function$;

REVOKE ALL ON FUNCTION public.restore_saved_menu(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_saved_menu(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.purge_deleted_menus()
RETURNS TABLE(purged_count bigint, ids uuid[])
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  WITH purged AS (
    DELETE FROM public.saved_menus m
    WHERE m.status = 'deleted'
      AND m.purge_at <= now()
      AND NOT EXISTS (
        SELECT 1 FROM public.payments p
        WHERE p.menu_id = m.id
          AND p.kind = 'menu_pass'
          AND p.status = 'pending'
          AND p.created_at >= now() - interval '48 hours'
      )
    RETURNING m.id
  )
  SELECT count(*), COALESCE(array_agg(id), '{}'::uuid[]) FROM purged;
$function$;

REVOKE ALL ON FUNCTION public.purge_deleted_menus() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_deleted_menus() TO service_role, postgres;

CREATE OR REPLACE FUNCTION public.update_setting(
  p_key text,
  p_new_value jsonb,
  p_expected_version integer,
  p_reason text,
  p_override_subscribers boolean DEFAULT false,
  p_rollback_from bigint DEFAULT NULL
)
RETURNS public.app_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s public.app_settings;
  other_key text;
  other_value jsonb;
  subscriber_count integer;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'change_reason_required';
  END IF;
  PERFORM pg_advisory_xact_lock(7061001);
  SELECT * INTO s FROM public.app_settings WHERE key = p_key FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown_setting';
  END IF;
  IF s.version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'setting_version_conflict' USING ERRCODE = 'PT409';
  END IF;
  IF COALESCE((s.constraints->>'read_only')::boolean, false) THEN
    RAISE EXCEPTION 'guided_or_readonly_setting';
  END IF;
  IF p_rollback_from IS NOT NULL THEN
    IF s.audit_only THEN
      RAISE EXCEPTION 'audit_only_no_rollback';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.app_settings_history
      WHERE id = p_rollback_from AND key = p_key AND old_value = p_new_value
    ) THEN
      RAISE EXCEPTION 'invalid_rollback';
    END IF;
  END IF;
  PERFORM public.validate_setting_value(s.value_type, p_new_value, s.constraints);
  IF p_key IN ('offers.menu_pass.enabled', 'offers.subscription.enabled') AND p_new_value = 'false'::jsonb THEN
    other_key := CASE
      WHEN p_key = 'offers.menu_pass.enabled' THEN 'offers.subscription.enabled'
      ELSE 'offers.menu_pass.enabled'
    END;
    SELECT value INTO other_value FROM public.app_settings WHERE key = other_key;
    IF other_value IS DISTINCT FROM 'true'::jsonb THEN
      RAISE EXCEPTION 'at_least_one_offer_required';
    END IF;
    IF p_key = 'offers.subscription.enabled' THEN
      SELECT count(*)::integer INTO subscriber_count
      FROM public.entitlements e
      WHERE e.type = 'subscription'
        AND e.status = 'active'
        AND (e.ends_at IS NULL OR e.ends_at > now())
        AND COALESCE(e.tier, 'free') <> 'free';
      IF subscriber_count > 0 AND NOT COALESCE(p_override_subscribers, false) THEN
        RAISE EXCEPTION 'active_subscribers_require_override: %', subscriber_count;
      END IF;
    END IF;
  END IF;
  PERFORM set_config('eatae.change_reason', p_reason, true);
  PERFORM set_config('eatae.rollback_from', COALESCE(p_rollback_from::text, ''), true);
  UPDATE public.app_settings
  SET value = p_new_value,
      version = version + 1,
      updated_by = auth.uid(),
      updated_at = now()
  WHERE key = p_key
  RETURNING * INTO s;
  IF p_key = 'options.free_max_preferences' THEN
    PERFORM public.publish_option_policy(p_reason);
  END IF;
  RETURN s;
END $$;

REVOKE ALL ON FUNCTION public.update_setting(text, jsonb, integer, text, boolean, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_setting(text, jsonb, integer, text, boolean, bigint) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.log_pdf_export(
  p_user uuid,
  p_menu uuid,
  p_menu_pass boolean,
  p_export_key text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subscription text;
BEGIN
  IF p_user IS NULL OR p_menu IS NULL OR p_menu_pass IS NULL OR p_export_key IS NULL THEN
    RAISE EXCEPTION 'invalid_export_log' USING ERRCODE = '22023';
  END IF;
  SELECT bs.provider_subscription_id
  INTO v_subscription
  FROM public.billing_subscriptions bs
  WHERE bs.user_id = p_user
    AND bs.tier IN ('home_chef', 'pro_host')
    AND bs.status IN ('active', 'trialing', 'past_due')
  ORDER BY COALESCE(bs.first_paid_at, bs.created_at) DESC
  LIMIT 1;

  INSERT INTO public.pdf_export_log (user_id, menu_id, menu_pass_at_export, subscription_id, export_key)
  VALUES (p_user, p_menu, p_menu_pass, v_subscription, p_export_key)
  ON CONFLICT (export_key) DO NOTHING;
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION public.log_pdf_export(uuid, uuid, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_pdf_export(uuid, uuid, boolean, text) TO service_role;

COMMENT ON TABLE public.menu_purchases IS 'DEPRECATED (P2-WP05): replaced by public.payments and public.entitlements.';
COMMENT ON TABLE public.subscriptions IS 'DEPRECATED (P2-WP05): replaced by public.billing_subscriptions and public.entitlements.';
COMMENT ON TABLE public.subscription_starts IS 'DEPRECATED (P2-WP05): replaced by public.billing_subscriptions (first_paid_at, first_cycle_end).';
COMMENT ON TABLE public.subscription_refunds IS 'DEPRECATED (P2-WP05): replaced by public.payments refund columns and public.entitlements.';
