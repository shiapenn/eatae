-- Refund eligibility (Refund Policy sections 1, 4, 6 and 9).
-- Durable PDF export log, set-once subscription start per Stripe subscription, and
-- Menu Pass purchase context. Counting starts at release: no backfill, and every
-- statement is safe on empty and non-empty tables.

-- 1. PDF export log: one row per successful export. No foreign key to menus or billing
--    tables, so rows survive menu purge and export-file expiry. Personal data: deleted
--    with the account through delete_refund_records_for (called by delete-account).
CREATE TABLE IF NOT EXISTS public.pdf_export_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  menu_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  menu_pass_at_export boolean NOT NULL,
  subscription_id text,
  export_key text NOT NULL,
  CONSTRAINT pdf_export_log_export_key_key UNIQUE (export_key),
  CONSTRAINT pdf_export_log_export_key_length CHECK (char_length(export_key) BETWEEN 8 AND 200)
);
REVOKE ALL ON public.pdf_export_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.pdf_export_log TO service_role;
ALTER TABLE public.pdf_export_log ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS pdf_export_log_user_created_idx ON public.pdf_export_log (user_id, created_at);
CREATE INDEX IF NOT EXISTS pdf_export_log_user_menu_created_idx ON public.pdf_export_log (user_id, menu_id, created_at);
COMMENT ON TABLE public.pdf_export_log IS 'One row per successful PDF export for refund eligibility. Server-only writes; deleted with the account.';

-- 2. Subscription start per Stripe subscription ID. Set once; never overwritten by
--    upgrade, downgrade, interval change or reactivation (same subscription ID).
CREATE TABLE IF NOT EXISTS public.subscription_starts (
  stripe_subscription_id text PRIMARY KEY,
  user_id uuid NOT NULL,
  first_paid_at timestamptz NOT NULL,
  first_cycle_end timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscription_starts_cycle_order CHECK (first_cycle_end >= first_paid_at)
);
REVOKE ALL ON public.subscription_starts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.subscription_starts TO service_role;
ALTER TABLE public.subscription_starts ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS subscription_starts_user_paid_idx ON public.subscription_starts (user_id, first_paid_at DESC);
COMMENT ON TABLE public.subscription_starts IS 'First successful payment (UTC) and first renewal date per Stripe subscription. Immutable once written.';

CREATE OR REPLACE FUNCTION public.reject_subscription_start_change()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'subscription_start_immutable' USING ERRCODE = '55000';
END $$;
DROP TRIGGER IF EXISTS subscription_starts_immutable ON public.subscription_starts;
CREATE TRIGGER subscription_starts_immutable BEFORE UPDATE ON public.subscription_starts
  FOR EACH ROW EXECUTE FUNCTION public.reject_subscription_start_change();
REVOKE ALL ON FUNCTION public.reject_subscription_start_change() FROM PUBLIC, anon, authenticated;

-- 3. Menu Pass purchase context, stamped once when the purchase first becomes paid.
ALTER TABLE public.menu_purchases
  ADD COLUMN IF NOT EXISTS purchased_at timestamptz,
  ADD COLUMN IF NOT EXISTS had_active_subscription_at_purchase boolean;
COMMENT ON COLUMN public.menu_purchases.purchased_at IS 'When the purchase first became paid (set once).';
COMMENT ON COLUMN public.menu_purchases.had_active_subscription_at_purchase IS 'Active paid subscription at purchase time (set once); decides the Menu Pass refund rule.';

CREATE OR REPLACE FUNCTION public.stamp_menu_pass_purchase_context()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.purchased_at IS NOT NULL THEN
    NEW.purchased_at := OLD.purchased_at;
    NEW.had_active_subscription_at_purchase := OLD.had_active_subscription_at_purchase;
    RETURN NEW;
  END IF;
  IF NEW.status = 'paid' AND NEW.purchased_at IS NULL THEN
    NEW.purchased_at := now();
    NEW.had_active_subscription_at_purchase := EXISTS (
      SELECT 1 FROM public.subscriptions s
       WHERE s.user_id = NEW.user_id
         AND s.tier IN ('home_chef', 'pro_host')
         AND s.status = 'active'
         AND (s.current_period_end IS NULL OR s.current_period_end > now()));
  ELSIF NEW.purchased_at IS NOT NULL AND NEW.had_active_subscription_at_purchase IS NULL THEN
    NEW.had_active_subscription_at_purchase := false;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS menu_pass_purchase_context ON public.menu_purchases;
CREATE TRIGGER menu_pass_purchase_context BEFORE INSERT OR UPDATE ON public.menu_purchases
  FOR EACH ROW EXECUTE FUNCTION public.stamp_menu_pass_purchase_context();
REVOKE ALL ON FUNCTION public.stamp_menu_pass_purchase_context() FROM PUBLIC, anon, authenticated;

-- 4. Service-only writers.
CREATE OR REPLACE FUNCTION public.record_subscription_start(
  p_user uuid, p_subscription text, p_started_at timestamptz,
  p_period_start timestamptz, p_period_end timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cycle_end timestamptz;
BEGIN
  IF p_user IS NULL OR p_subscription IS NULL OR btrim(p_subscription) = '' OR p_started_at IS NULL THEN
    RETURN false;
  END IF;
  -- Observed in its first period: the first renewal is the current period end.
  -- Observed later (missed events): the first cycle ended no later than the current period start.
  IF p_period_start IS NOT NULL AND p_period_end IS NOT NULL AND p_period_end > p_started_at
     AND abs(extract(epoch FROM p_period_start - p_started_at)) <= 3600 THEN
    v_cycle_end := p_period_end;
  ELSE
    v_cycle_end := GREATEST(p_started_at, COALESCE(p_period_start, p_started_at));
  END IF;
  INSERT INTO public.subscription_starts (stripe_subscription_id, user_id, first_paid_at, first_cycle_end)
  VALUES (p_subscription, p_user, p_started_at, v_cycle_end)
  ON CONFLICT (stripe_subscription_id) DO NOTHING;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.record_subscription_start(uuid, text, timestamptz, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_subscription_start(uuid, text, timestamptz, timestamptz, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.log_pdf_export(
  p_user uuid, p_menu uuid, p_menu_pass boolean, p_export_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_subscription text;
BEGIN
  IF p_user IS NULL OR p_menu IS NULL OR p_menu_pass IS NULL OR p_export_key IS NULL THEN
    RAISE EXCEPTION 'invalid_export_log' USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(s.stripe_subscription_id, (
           SELECT ss.stripe_subscription_id FROM public.subscription_starts ss
            WHERE ss.user_id = p_user ORDER BY ss.first_paid_at DESC LIMIT 1))
    INTO v_subscription
    FROM public.subscriptions s
   WHERE s.user_id = p_user AND s.tier IN ('home_chef', 'pro_host')
     AND s.status IN ('active', 'trialing', 'past_due')
   LIMIT 1;
  INSERT INTO public.pdf_export_log (user_id, menu_id, menu_pass_at_export, subscription_id, export_key)
  VALUES (p_user, p_menu, p_menu_pass, v_subscription, p_export_key)
  ON CONFLICT (export_key) DO NOTHING;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.log_pdf_export(uuid, uuid, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_pdf_export(uuid, uuid, boolean, text) TO service_role;

-- Account deletion removes every export-log row (and the subscription start link).
-- Purchase records are untouched and stay retained.
CREATE OR REPLACE FUNCTION public.delete_refund_records_for(p_user uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count integer;
BEGIN
  IF p_user IS NULL THEN RAISE EXCEPTION 'invalid_user' USING ERRCODE = '22023'; END IF;
  DELETE FROM public.pdf_export_log WHERE user_id = p_user;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  DELETE FROM public.subscription_starts WHERE user_id = p_user;
  RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.delete_refund_records_for(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_refund_records_for(uuid) TO service_role;

-- 5. The one shared eligibility decision (app and support).
CREATE OR REPLACE FUNCTION public.refund_eligibility_for(p_user uuid, p_as_of timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s public.subscription_starts%ROWTYPE;
  v_subscription jsonb := NULL;
  v_exports integer;
  v_in_first boolean;
  v_reason text;
  v_passes jsonb;
BEGIN
  IF p_user IS NULL OR p_as_of IS NULL THEN
    RAISE EXCEPTION 'invalid_refund_lookup' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO s FROM public.subscription_starts
   WHERE user_id = p_user AND first_paid_at <= p_as_of
   ORDER BY first_paid_at DESC LIMIT 1;
  IF FOUND THEN
    SELECT count(*)::integer INTO v_exports FROM public.pdf_export_log l
     WHERE l.user_id = p_user AND NOT l.menu_pass_at_export
       AND l.created_at >= s.first_paid_at AND l.created_at <= p_as_of
       AND l.created_at < s.first_cycle_end;
    v_in_first := p_as_of < s.first_cycle_end;
    v_reason := CASE
      WHEN NOT v_in_first THEN 'renewal'
      WHEN p_as_of > s.first_paid_at + interval '30 days' THEN 'outside_30_days'
      WHEN v_exports > 0 THEN 'exports_used'
      ELSE 'eligible' END;
    v_subscription := jsonb_build_object(
      'subscriptionId', s.stripe_subscription_id,
      'startedAt', s.first_paid_at,
      'firstCycleEnd', s.first_cycle_end,
      'daysSinceStart', floor(extract(epoch FROM p_as_of - s.first_paid_at) / 86400)::integer,
      'inFirstCycle', v_in_first,
      'exportsCounted', v_exports,
      'eligible', v_reason = 'eligible',
      'reason', v_reason);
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
               COALESCE(p.purchased_at, p.created_at) AS purchased_at,
               COALESCE(p.had_active_subscription_at_purchase, false) AS during,
               CASE WHEN p.menu_id IS NULL THEN NULL ELSE EXISTS (
                 SELECT 1 FROM public.pdf_export_log l
                  WHERE l.user_id = p_user AND l.menu_id = p.menu_id
                    AND l.created_at >= COALESCE(p.purchased_at, p.created_at)
                    AND l.created_at <= p_as_of) END AS exported
          FROM public.menu_purchases p
         WHERE p.user_id = p_user AND p.status IN ('paid', 'refunded', 'disputed')
           AND COALESCE(p.purchased_at, p.created_at) <= p_as_of
      ) r
    ) q;

  RETURN jsonb_build_object('asOf', p_as_of, 'subscription', v_subscription, 'menuPasses', v_passes);
END $$;
REVOKE ALL ON FUNCTION public.refund_eligibility_for(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_eligibility_for(uuid, timestamptz) TO service_role;

-- Owner-only: the signed-in user's own result at request time.
CREATE OR REPLACE FUNCTION public.my_refund_eligibility()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  RETURN public.refund_eligibility_for(auth.uid(), now());
END $$;
REVOKE ALL ON FUNCTION public.my_refund_eligibility() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_refund_eligibility() TO authenticated, service_role;

-- Admin-only support lookup by email, optionally as of the date the refund email arrived.
CREATE OR REPLACE FUNCTION public.admin_refund_eligibility(p_email text, p_as_of timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid;
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_as_of timestamptz := COALESCE(p_as_of, now());
BEGIN
  IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501'; END IF;
  IF v_email = '' THEN RAISE EXCEPTION 'invalid_email' USING ERRCODE = '22023'; END IF;
  SELECT u.id INTO v_user FROM auth.users u WHERE lower(u.email) = v_email LIMIT 1;
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('accountDeleted', true, 'email', v_email, 'asOf', v_as_of,
      'message', 'no export records (account deleted)', 'subscription', NULL, 'menuPasses', '[]'::jsonb);
  END IF;
  RETURN jsonb_build_object('accountDeleted', false, 'email', v_email, 'userId', v_user)
         || public.refund_eligibility_for(v_user, v_as_of);
END $$;
REVOKE ALL ON FUNCTION public.admin_refund_eligibility(text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_refund_eligibility(text, timestamptz) TO authenticated, service_role;
