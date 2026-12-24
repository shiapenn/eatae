-- ============================================================================
-- Pre-Cutover DB & Cron Remediation (WP7c / M1)
-- ============================================================================
-- 1. Restores explicit 60-second HTTP timeout (`timeout_milliseconds := 60000`)
--    on `public.cron_invoke_edge_function(...)` (pg_net defaults to 5000ms),
--    preserving all WP4 security properties (SECURITY DEFINER, empty search_path,
--    strict target/auth allowlist, Vault secrets, apikey header, postgres-only).
-- 2. Tightens INSERT and UPDATE RLS policies on `public.payment_contexts` and
--    `public.menu_feedback` so that whenever `menu_id IS NOT NULL`, the caller
--    must own that `public.saved_menus` row (`m.user_id = auth.uid()`).
--    Subscription/general `payment_contexts` with `menu_id IS NULL` remain
--    permitted for the authenticated owner.
-- ============================================================================

SET check_function_bodies = false;

-- ----------------------------------------------------------------------------
-- 1. Restore 60s timeout on public.cron_invoke_edge_function
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cron_invoke_edge_function(
  p_function_slug text,
  p_body jsonb DEFAULT '{}'::jsonb,
  p_auth_mode text DEFAULT 'none'
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_project_url text;
  v_publishable_key text;
  v_secret text;
  v_cleanup_code text;
  v_headers jsonb;
  v_request_id bigint;
BEGIN
  -- Enforce strict allowlist of (function_slug, auth_mode) pairs to prevent SSRF or auth mix-ups.
  IF NOT (
    (p_function_slug = 'purge-menu-exports' AND p_auth_mode = 'cleanup_code') OR
    (p_function_slug = 'payment-reconcile' AND p_auth_mode = 'payment_reconcile_secret') OR
    (p_function_slug = 'cleanup-draft-menus' AND p_auth_mode = 'cron_secret') OR
    (p_function_slug = 'reset-weekly-counters' AND p_auth_mode = 'cron_secret')
  ) THEN
    RAISE EXCEPTION 'Unsupported cron Edge Function target or auth mode: %, %', p_function_slug, p_auth_mode;
  END IF;

  SELECT pg_catalog.btrim(decrypted_secret)
  INTO v_project_url
  FROM vault.decrypted_secrets
  WHERE name = 'cron_project_url'
  ORDER BY updated_at DESC
  LIMIT 1;

  v_project_url := pg_catalog.rtrim(COALESCE(v_project_url, ''), '/');
  IF v_project_url = '' OR v_project_url !~ '^https://[A-Za-z0-9._-]+(:[0-9]+)?$' THEN
    RAISE EXCEPTION 'Vault secret cron_project_url is missing or invalid (must be an https:// origin)';
  END IF;

  SELECT pg_catalog.btrim(decrypted_secret)
  INTO v_publishable_key
  FROM vault.decrypted_secrets
  WHERE name = 'cron_publishable_key'
  ORDER BY updated_at DESC
  LIMIT 1;

  IF COALESCE(v_publishable_key, '') = '' THEN
    RAISE EXCEPTION 'Vault secret cron_publishable_key is missing or empty';
  END IF;

  -- R8: always send the API key on `apikey`, never as a Bearer JWT.
  v_headers := pg_catalog.jsonb_build_object(
    'Content-Type', 'application/json',
    'apikey', v_publishable_key
  );

  IF p_auth_mode = 'cleanup_code' THEN
    v_cleanup_code := public.issue_export_cleanup_code();
    v_headers := v_headers || pg_catalog.jsonb_build_object('x-cleanup-code', v_cleanup_code);
  ELSIF p_auth_mode = 'cron_secret' THEN
    SELECT pg_catalog.btrim(decrypted_secret)
    INTO v_secret
    FROM vault.decrypted_secrets
    WHERE name = 'cron_secret'
    ORDER BY updated_at DESC
    LIMIT 1;

    IF COALESCE(v_secret, '') = '' THEN
      RAISE EXCEPTION 'Vault secret cron_secret is missing or empty';
    END IF;

    v_headers := v_headers || pg_catalog.jsonb_build_object('x-cron-secret', v_secret);
  ELSIF p_auth_mode = 'payment_reconcile_secret' THEN
    SELECT pg_catalog.btrim(decrypted_secret)
    INTO v_secret
    FROM vault.decrypted_secrets
    WHERE name = 'payment_reconcile_secret'
    ORDER BY updated_at DESC
    LIMIT 1;

    IF COALESCE(v_secret, '') = '' THEN
      RAISE EXCEPTION 'Vault secret payment_reconcile_secret is missing or empty';
    END IF;

    v_headers := v_headers || pg_catalog.jsonb_build_object('Authorization', 'Bearer ' || v_secret);
  END IF;

  SELECT net.http_post(
    url := v_project_url || '/functions/v1/' || p_function_slug,
    body := COALESCE(p_body, '{}'::jsonb),
    headers := v_headers,
    timeout_milliseconds := 60000
  )
  INTO v_request_id;

  RETURN v_request_id;
END;
$$;

COMMENT ON FUNCTION public.cron_invoke_edge_function(text, jsonb, text) IS
  'WP4/WP7c (R2/R3/R8/M1): postgres/pg_cron-only helper that reads target URL and credentials from Supabase Vault and invokes allowlisted Edge Functions via net.http_post with a 60s timeout using the apikey header.';

REVOKE ALL ON FUNCTION public.cron_invoke_edge_function(text, jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Tighten INSERT / UPDATE RLS on public.payment_contexts
--    (menu_id is nullable for subscription contexts; when non-null it must
--    belong to auth.uid()).
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can create their own payment contexts" ON public.payment_contexts;
CREATE POLICY "Users can create their own payment contexts"
  ON public.payment_contexts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (
      menu_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.saved_menus m
        WHERE m.id = menu_id
          AND m.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can update their own payment contexts" ON public.payment_contexts;
CREATE POLICY "Users can update their own payment contexts"
  ON public.payment_contexts
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (
      menu_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.saved_menus m
        WHERE m.id = menu_id
          AND m.user_id = auth.uid()
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 3. Tighten INSERT / UPDATE RLS on public.menu_feedback
--    (menu_id is NOT NULL; caller must own the referenced saved_menus row).
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can insert their own feedback" ON public.menu_feedback;
CREATE POLICY "Users can insert their own feedback"
  ON public.menu_feedback
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (
      menu_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.saved_menus m
        WHERE m.id = menu_id
          AND m.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can update their own feedback" ON public.menu_feedback;
CREATE POLICY "Users can update their own feedback"
  ON public.menu_feedback
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (
      menu_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.saved_menus m
        WHERE m.id = menu_id
          AND m.user_id = auth.uid()
      )
    )
  );
