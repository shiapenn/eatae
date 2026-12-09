-- P4: Read-only admin feedback-quality analytics joining menu_feedback with
-- saved_menus and generation_requests.provenance.
--
-- Security & privacy:
--   - Admin-only SECURITY DEFINER RPC guarded by public.has_role('admin') (raises 42501).
--   - Executed with search_path = public; PUBLIC and anon are explicitly revoked.
--   - Uses ONLY provenance keys that exist today:
--       model, generator_version, settings_version, option_policy_version, latency_ms.
--   - NEVER selects or exposes raw user text (menu_feedback.other_text) or owner IDs
--     (menu_feedback.user_id, saved_menus.user_id, generation_requests.user_id).
--   - Read-only: never modifies prompts, settings, or policies.
--
-- Note on budget_tier:
--   saved_menus stores local-currency budget + currency + location, and generation_requests.provenance
--   does not persist a pre-computed budget_tier. Because budget tier classification requires
--   PPP + FX normalization (prompt-engineer.ts), this RPC exposes saved_menus.currency instead of
--   approximating a PPP/FX budget tier in SQL.

CREATE OR REPLACE FUNCTION public.admin_feedback_quality_summary(p_days int DEFAULT 90)
RETURNS TABLE (
  locale text,
  currency text,
  model text,
  generator_version text,
  settings_version text,
  option_policy_version text,
  total_feedback bigint,
  thumbs_up bigint,
  thumbs_down bigint,
  avg_latency_ms numeric,
  failure_reasons jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days int := LEAST(GREATEST(COALESCE(p_days, 90), 1), 3650);
  v_since timestamptz := now() - make_interval(days => v_days);
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH scoped AS (
    SELECT
      COALESCE(NULLIF(m.input_data->>'language', ''), NULLIF(m.generation_meta->>'language', ''), 'unknown') AS locale,
      COALESCE(NULLIF(m.currency, ''), 'unknown') AS currency,
      COALESCE(NULLIF(gr.provenance->>'model', ''), 'unknown') AS model,
      COALESCE(NULLIF(gr.provenance->>'generator_version', ''), 'unknown') AS generator_version,
      COALESCE(NULLIF(gr.provenance->>'settings_version', ''), 'unknown') AS settings_version,
      COALESCE(NULLIF(gr.provenance->>'option_policy_version', ''), 'unknown') AS option_policy_version,
      f.rating,
      NULLIF(btrim(f.reason), '') AS reason,
      CASE
        WHEN (gr.provenance->>'latency_ms') ~ '^[0-9]+(\.[0-9]+)?$'
          THEN (gr.provenance->>'latency_ms')::numeric
        ELSE NULL
      END AS latency_ms
    FROM public.menu_feedback f
    LEFT JOIN public.saved_menus m
      ON m.id = f.menu_id
    LEFT JOIN LATERAL (
      SELECT g.provenance
      FROM public.generation_requests g
      WHERE g.menu_id = f.menu_id
        AND g.status = 'succeeded'
      ORDER BY g.updated_at DESC
      LIMIT 1
    ) gr ON TRUE
    WHERE f.updated_at >= v_since
  ),
  agg AS (
    SELECT
      s.locale,
      s.currency,
      s.model,
      s.generator_version,
      s.settings_version,
      s.option_policy_version,
      COUNT(*)::bigint AS total_feedback,
      COUNT(*) FILTER (WHERE s.rating = 'up')::bigint AS thumbs_up,
      COUNT(*) FILTER (WHERE s.rating = 'down')::bigint AS thumbs_down,
      ROUND(AVG(s.latency_ms), 1) AS avg_latency_ms
    FROM scoped s
    GROUP BY
      s.locale,
      s.currency,
      s.model,
      s.generator_version,
      s.settings_version,
      s.option_policy_version
  ),
  reason_counts AS (
    SELECT
      s.locale,
      s.currency,
      s.model,
      s.generator_version,
      s.settings_version,
      s.option_policy_version,
      s.reason,
      COUNT(*)::bigint AS reason_count
    FROM scoped s
    WHERE s.rating = 'down'
      AND s.reason IS NOT NULL
    GROUP BY
      s.locale,
      s.currency,
      s.model,
      s.generator_version,
      s.settings_version,
      s.option_policy_version,
      s.reason
  ),
  reasons_by_bucket AS (
    SELECT
      rc.locale,
      rc.currency,
      rc.model,
      rc.generator_version,
      rc.settings_version,
      rc.option_policy_version,
      jsonb_object_agg(rc.reason, rc.reason_count ORDER BY rc.reason) AS failure_reasons
    FROM reason_counts rc
    GROUP BY
      rc.locale,
      rc.currency,
      rc.model,
      rc.generator_version,
      rc.settings_version,
      rc.option_policy_version
  )
  SELECT
    a.locale,
    a.currency,
    a.model,
    a.generator_version,
    a.settings_version,
    a.option_policy_version,
    a.total_feedback,
    a.thumbs_up,
    a.thumbs_down,
    a.avg_latency_ms,
    COALESCE(rb.failure_reasons, '{}'::jsonb) AS failure_reasons
  FROM agg a
  LEFT JOIN reasons_by_bucket rb
    ON rb.locale = a.locale
    AND rb.currency = a.currency
    AND rb.model = a.model
    AND rb.generator_version = a.generator_version
    AND rb.settings_version = a.settings_version
    AND rb.option_policy_version = a.option_policy_version
  ORDER BY
    a.total_feedback DESC,
    a.thumbs_down DESC,
    a.locale ASC,
    a.model ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_feedback_quality_summary(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_feedback_quality_summary(int) TO authenticated;

COMMENT ON FUNCTION public.admin_feedback_quality_summary(int) IS
  'Admin-only read-only aggregation of menu_feedback joined with generation_requests.provenance (no raw user text or owner IDs).';
