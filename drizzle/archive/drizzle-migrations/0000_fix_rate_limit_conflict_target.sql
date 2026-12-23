CREATE OR REPLACE FUNCTION public.check_rate_limit(p_key text, p_window_seconds integer, p_max_count integer)
RETURNS TABLE(allowed boolean, current_count integer, window_start timestamp with time zone)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_window_start timestamptz;
  v_count integer;
BEGIN
  v_window_start := to_timestamp(
    (EXTRACT(EPOCH FROM now())::bigint / p_window_seconds) * p_window_seconds
  );

  INSERT INTO public.rate_limit_windows AS rl (key, window_start, count)
  VALUES (p_key, v_window_start, 1)
  ON CONFLICT ON CONSTRAINT rate_limit_windows_key_window_start_key
  DO UPDATE SET count = rl.count + 1
  RETURNING rl.count INTO v_count;

  RETURN QUERY SELECT (v_count <= p_max_count), v_count, v_window_start;
END;
$function$;

REVOKE ALL ON FUNCTION public.check_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) TO service_role;