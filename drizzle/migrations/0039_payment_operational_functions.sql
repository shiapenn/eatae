-- P1-WP03B: Operational and administrative database functions for the provider-neutral payment engine.
-- Functions:
--   1. public.ingest_payment_event: idempotent dedupe insert of incoming webhook payloads (service-only).
--   2. public.get_public_catalog: anon-readable catalog prices for enabled routes and providers (no internal IDs).
--   3. public.expire_stale_pending_payments: expires uncompleted pending checkout sessions older than 1 hour (service-only).
--   4. public.retry_failed_payment_events: resets failed webhook events for replay, marks dead after 10 attempts (service-only).
--   5. public.purge_payment_event_payloads: nulls raw payload after 90 days retention (DL6, service-only).
--   6. public.admin_grant_entitlement: admin-only entitlement grant, guarded by has_role('admin') (authenticated, service-only).
--   7. public.admin_revoke_entitlement: admin-only entitlement revocation, guarded by has_role('admin') (authenticated, service-only).
--   8. public.delete_payment_records_for: account deletion handler; anonymizes ledger references, blocks while paid time is active (service-only).

-- ============================================================================
-- 1. public.ingest_payment_event
-- ============================================================================
CREATE OR REPLACE FUNCTION public.ingest_payment_event(
  p_provider text,
  p_provider_event_id text,
  p_livemode boolean,
  p_raw jsonb,
  p_normalized jsonb DEFAULT NULL
)
RETURNS TABLE (
  event_id uuid,
  is_new boolean,
  event_status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event_id uuid;
  v_status text;
  v_inserted boolean := false;
BEGIN
  IF p_provider IS NULL OR btrim(p_provider) = '' THEN
    RAISE EXCEPTION 'provider_required' USING ERRCODE = '22023';
  END IF;

  IF p_provider_event_id IS NULL OR btrim(p_provider_event_id) = '' THEN
    RAISE EXCEPTION 'provider_event_id_required' USING ERRCODE = '22023';
  END IF;

  -- Dedupe insert with ON CONFLICT DO NOTHING
  INSERT INTO public.payment_events (
    provider,
    livemode,
    provider_event_id,
    status,
    raw,
    normalized,
    raw_purge_after
  ) VALUES (
    p_provider,
    COALESCE(p_livemode, false),
    p_provider_event_id,
    'received',
    p_raw,
    COALESCE(p_normalized, '{}'::jsonb),
    now() + interval '90 days'
  )
  ON CONFLICT (provider, provider_event_id) DO NOTHING
  RETURNING id, status INTO v_event_id, v_status;

  IF FOUND THEN
    v_inserted := true;
  ELSE
    -- Row already exists: fetch existing row
    SELECT id, status INTO v_event_id, v_status
      FROM public.payment_events
     WHERE provider = p_provider
       AND provider_event_id = p_provider_event_id;
    v_inserted := false;
  END IF;

  RETURN QUERY SELECT v_event_id, v_inserted, v_status;
END;
$$;

REVOKE ALL ON FUNCTION public.ingest_payment_event(text, text, boolean, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_payment_event(text, text, boolean, jsonb, jsonb) TO service_role;

COMMENT ON FUNCTION public.ingest_payment_event IS 'Idempotent ingestion of webhook event payloads; returns event row id, is_new boolean, and current status.';

-- ============================================================================
-- 2. public.get_public_catalog
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_public_catalog(
  p_currency text DEFAULT 'USD',
  p_livemode boolean DEFAULT false
)
RETURNS TABLE (
  product_key text,
  cycle text,
  amount_cents integer,
  currency text,
  presentation_type text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT DISTINCT ON (cp.product_key, cp.cycle)
    cp.product_key,
    cp.cycle,
    cp.amount_cents,
    cp.currency,
    CASE
      WHEN pr.provider = 'paddle' THEN 'overlay'
      ELSE 'stripe_hosted'
    END AS presentation_type
  FROM public.catalog_prices cp
  JOIN public.payment_routes pr
    ON (pr.currency = cp.currency OR pr.currency = 'any')
   AND (pr.kind = split_part(cp.product_key, '.', 1) OR pr.kind = 'any')
   AND pr.enabled = true
  JOIN public.payment_providers pp
    ON pp.provider = pr.provider
   AND pp.provider = cp.provider
   AND pp.enabled = true
   AND pp.retired = false
  WHERE cp.currency = COALESCE(p_currency, 'USD')
    AND cp.livemode = COALESCE(p_livemode, false)
    AND cp.active = true
  ORDER BY cp.product_key, cp.cycle, pr.priority ASC;
$$;

REVOKE ALL ON FUNCTION public.get_public_catalog(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_catalog(text, boolean) TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.get_public_catalog IS 'Anon-readable public price catalog for display; exposes zero internal IDs or provider-specific price tokens.';

-- ============================================================================
-- 3. public.expire_stale_pending_payments
-- ============================================================================
CREATE OR REPLACE FUNCTION public.expire_stale_pending_payments()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_expired_count integer := 0;
BEGIN
  WITH updated AS (
    UPDATE public.payments
       SET status = 'expired',
           updated_at = now()
     WHERE status = 'pending'
       AND created_at < (now() - interval '1 hour')
    RETURNING id
  )
  SELECT count(*) INTO v_expired_count FROM updated;

  RETURN v_expired_count;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_stale_pending_payments() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_pending_payments() TO service_role;

COMMENT ON FUNCTION public.expire_stale_pending_payments IS 'Sweeps and marks abandoned pending checkout sessions older than 1 hour as expired.';

-- ============================================================================
-- 4. public.retry_failed_payment_events
-- ============================================================================
CREATE OR REPLACE FUNCTION public.retry_failed_payment_events()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_retried_count integer := 0;
BEGIN
  -- 1. Mark events dead if they have reached or exceeded 10 attempts
  UPDATE public.payment_events
     SET status = 'dead',
         updated_at = now()
   WHERE status = 'failed'
     AND attempts >= 10;

  -- 2. Reset failed events below 10 attempts back to received for re-processing
  WITH retried AS (
    UPDATE public.payment_events
       SET status = 'received',
           updated_at = now()
     WHERE status = 'failed'
       AND attempts < 10
    RETURNING id
  )
  SELECT count(*) INTO v_retried_count FROM retried;

  RETURN v_retried_count;
END;
$$;

REVOKE ALL ON FUNCTION public.retry_failed_payment_events() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retry_failed_payment_events() TO service_role;

COMMENT ON FUNCTION public.retry_failed_payment_events IS 'Re-queues failed webhook events under 10 attempts; moves 10+ attempt failures to dead letter status.';

-- ============================================================================
-- 5. public.purge_payment_event_payloads (DL6 90-day retention)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.purge_payment_event_payloads()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_purged_count integer := 0;
BEGIN
  WITH purged AS (
    UPDATE public.payment_events
       SET raw = NULL
     WHERE raw IS NOT NULL
       AND raw_purge_after <= now()
    RETURNING id
  )
  SELECT count(*) INTO v_purged_count FROM purged;

  RETURN v_purged_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_payment_event_payloads() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_payment_event_payloads() TO service_role;

COMMENT ON FUNCTION public.purge_payment_event_payloads IS 'Enforces DL6 90-day raw payload retention by NULL-ing raw webhook payloads past raw_purge_after.';

-- ============================================================================
-- 6. public.admin_grant_entitlement
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_grant_entitlement(
  p_user_id uuid,
  p_type text,
  p_menu_id uuid DEFAULT NULL,
  p_tier text DEFAULT NULL,
  p_duration_days integer DEFAULT NULL,
  p_reason text DEFAULT 'admin_grant'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_entitlement_id uuid;
  v_starts_at timestamptz := now();
  v_ends_at timestamptz;
  v_existing_owner uuid;
BEGIN
  -- 1. Authorization: admin only
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id_required' USING ERRCODE = '22023';
  END IF;

  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'change_reason_required' USING ERRCODE = '22023';
  END IF;

  IF p_duration_days IS NOT NULL AND p_duration_days > 0 THEN
    v_ends_at := v_starts_at + (p_duration_days || ' days')::interval;
  END IF;

  -- 2. Dispatch based on entitlement type
  IF p_type = 'menu_pass' THEN
    IF p_menu_id IS NULL THEN
      RAISE EXCEPTION 'menu_id_required_for_menu_pass' USING ERRCODE = '22023';
    END IF;
    IF p_tier IS NOT NULL THEN
      RAISE EXCEPTION 'tier_not_allowed_for_menu_pass' USING ERRCODE = '22023';
    END IF;

    -- Ensure menu exists
    IF NOT EXISTS (SELECT 1 FROM public.saved_menus WHERE id = p_menu_id) THEN
      RAISE EXCEPTION 'menu_not_found' USING ERRCODE = '22023';
    END IF;

    -- Check if active menu_pass already exists on this menu for a different user
    SELECT user_id INTO v_existing_owner
      FROM public.entitlements
     WHERE menu_id = p_menu_id
       AND type = 'menu_pass'
       AND status = 'active';

    IF FOUND AND v_existing_owner <> p_user_id THEN
      RAISE EXCEPTION 'entitlement_already_active_for_different_user' USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.entitlements (
      user_id,
      type,
      menu_id,
      tier,
      status,
      source,
      admin_actor,
      admin_reason,
      starts_at,
      ends_at
    ) VALUES (
      p_user_id,
      'menu_pass',
      p_menu_id,
      NULL,
      'active',
      'admin',
      auth.uid(),
      p_reason,
      v_starts_at,
      v_ends_at
    )
    ON CONFLICT (menu_id) WHERE type = 'menu_pass' AND status = 'active' AND menu_id IS NOT NULL
    DO UPDATE SET
      user_id = EXCLUDED.user_id,
      status = 'active',
      admin_actor = EXCLUDED.admin_actor,
      admin_reason = EXCLUDED.admin_reason,
      ends_at = EXCLUDED.ends_at,
      revoked_at = NULL,
      revoked_reason = NULL,
      updated_at = now()
    RETURNING id INTO v_entitlement_id;

  ELSIF p_type = 'subscription' THEN
    IF p_tier IS NULL OR p_tier NOT IN ('home_chef', 'pro_host') THEN
      RAISE EXCEPTION 'invalid_subscription_tier' USING ERRCODE = '22023';
    END IF;
    IF p_menu_id IS NOT NULL THEN
      RAISE EXCEPTION 'menu_id_not_allowed_for_subscription' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.entitlements (
      user_id,
      type,
      tier,
      status,
      source,
      admin_actor,
      admin_reason,
      starts_at,
      ends_at
    ) VALUES (
      p_user_id,
      'subscription',
      p_tier,
      'active',
      'admin',
      auth.uid(),
      p_reason,
      v_starts_at,
      v_ends_at
    )
    ON CONFLICT (user_id) WHERE type = 'subscription' AND status = 'active'
    DO UPDATE SET
      tier = EXCLUDED.tier,
      admin_actor = EXCLUDED.admin_actor,
      admin_reason = EXCLUDED.admin_reason,
      ends_at = EXCLUDED.ends_at,
      revoked_at = NULL,
      revoked_reason = NULL,
      updated_at = now()
    RETURNING id INTO v_entitlement_id;

  ELSE
    RAISE EXCEPTION 'invalid_entitlement_type' USING ERRCODE = '22023';
  END IF;

  RETURN v_entitlement_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_grant_entitlement(uuid, text, uuid, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_grant_entitlement(uuid, text, uuid, text, integer, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.admin_grant_entitlement IS 'Admin-only manual entitlement grant for menu passes or subscriptions; strictly checks has_role(admin).';

-- ============================================================================
-- 7. public.admin_revoke_entitlement
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_revoke_entitlement(
  p_entitlement_id uuid,
  p_reason text DEFAULT 'admin_revoke'
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target_id uuid;
BEGIN
  -- 1. Authorization: admin only
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  IF p_entitlement_id IS NULL THEN
    RAISE EXCEPTION 'entitlement_id_required' USING ERRCODE = '22023';
  END IF;

  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'change_reason_required' USING ERRCODE = '22023';
  END IF;

  -- 2. Update status to revoked (trigger stamps revoked_at)
  UPDATE public.entitlements
     SET status = 'revoked',
         revoked_reason = p_reason,
         admin_actor = auth.uid(),
         updated_at = now()
   WHERE id = p_entitlement_id
     AND status = 'active'
  RETURNING id INTO v_target_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'active_entitlement_not_found' USING ERRCODE = 'P0002';
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_revoke_entitlement(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_revoke_entitlement(uuid, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.admin_revoke_entitlement IS 'Admin-only revocation of an active entitlement; strictly checks has_role(admin).';

-- ============================================================================
-- 8. public.delete_payment_records_for
-- ============================================================================
CREATE OR REPLACE FUNCTION public.delete_payment_records_for(
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id_required' USING ERRCODE = '22023';
  END IF;

  -- 1. Refuse deletion if active paid subscription time is live
  IF EXISTS (
    SELECT 1 FROM public.entitlements
     WHERE user_id = p_user_id
       AND type = 'subscription'
       AND status = 'active'
       AND (ends_at IS NULL OR ends_at > now())
  ) OR EXISTS (
    SELECT 1 FROM public.billing_subscriptions
     WHERE user_id = p_user_id
       AND status IN ('active', 'trialing')
       AND (current_period_end IS NULL OR current_period_end > now())
  ) THEN
    RAISE EXCEPTION 'active_paid_subscription_blocks_deletion' USING ERRCODE = 'P0001';
  END IF;

  -- 2. End any remaining active entitlements
  UPDATE public.entitlements
     SET status = 'ended',
         updated_at = now()
   WHERE user_id = p_user_id
     AND status = 'active';

  -- 3. Anonymize user reference on subscriptions; ledger payments are kept intact for accounting
  UPDATE public.billing_subscriptions
     SET user_id = NULL,
         updated_at = now()
   WHERE user_id = p_user_id;

  -- 4. Delete user provider customer mappings
  DELETE FROM public.payment_customers
   WHERE user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_payment_records_for(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_payment_records_for(uuid) TO service_role;

COMMENT ON FUNCTION public.delete_payment_records_for IS 'Account deletion payment handler; anonymizes subscription and ledger references, deletes customer mappings, and fails closed if active paid time is live.';
