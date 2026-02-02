-- Create a secure function to ensure usage counters exist for the current user
CREATE OR REPLACE FUNCTION public.ensure_usage_counters_exist()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.usage_counters (user_id)
  VALUES (auth.uid())
  ON CONFLICT (user_id) DO NOTHING;
END;
$$;