CREATE TABLE IF NOT EXISTS public.rate_limit_windows (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key          text NOT NULL,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (key, window_start)
);

ALTER TABLE public.rate_limit_windows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only" ON public.rate_limit_windows;
CREATE POLICY "Service role only"
  ON public.rate_limit_windows
  AS PERMISSIVE
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

CREATE INDEX IF NOT EXISTS idx_rate_limit_windows_key_window
  ON public.rate_limit_windows (key, window_start);

CREATE INDEX IF NOT EXISTS idx_rate_limit_windows_window_start
  ON public.rate_limit_windows (window_start);

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key            text,
  p_window_seconds integer,
  p_max_count      integer
)
RETURNS TABLE(allowed boolean, current_count integer, window_start timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_window_start timestamptz;
  v_count        integer;
BEGIN
  v_window_start := to_timestamp(
    (EXTRACT(EPOCH FROM now())::bigint / p_window_seconds) * p_window_seconds
  );

  INSERT INTO public.rate_limit_windows (key, window_start, count)
  VALUES (p_key, v_window_start, 1)
  ON CONFLICT (key, window_start)
  DO UPDATE SET count = public.rate_limit_windows.count + 1
  RETURNING public.rate_limit_windows.count INTO v_count;

  RETURN QUERY SELECT (v_count <= p_max_count), v_count, v_window_start;
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_rate_limit_windows()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.rate_limit_windows
  WHERE window_start < now() - interval '1 day';
$$;