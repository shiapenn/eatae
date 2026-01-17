-- Create SECURITY DEFINER functions for safe usage counter increments
-- These prevent users from arbitrarily setting counter values

-- Function to increment weekly menu count (atomic increment, prevents manipulation)
CREATE OR REPLACE FUNCTION public.increment_weekly_menus()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.usage_counters 
  SET weekly_menus = weekly_menus + 1,
      updated_at = now()
  WHERE user_id = auth.uid();
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usage counter not found for user';
  END IF;
END;
$$;

-- Function to increment weekly PDF count
CREATE OR REPLACE FUNCTION public.increment_weekly_pdfs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.usage_counters 
  SET weekly_pdfs = weekly_pdfs + 1,
      updated_at = now()
  WHERE user_id = auth.uid();
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usage counter not found for user';
  END IF;
END;
$$;

-- Function to increment total saved menus count
CREATE OR REPLACE FUNCTION public.increment_saved_menus()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.usage_counters 
  SET total_saved_menus = total_saved_menus + 1,
      updated_at = now()
  WHERE user_id = auth.uid();
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usage counter not found for user';
  END IF;
END;
$$;

-- Function to decrement saved menus count (for when a menu is deleted)
CREATE OR REPLACE FUNCTION public.decrement_saved_menus()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.usage_counters 
  SET total_saved_menus = GREATEST(total_saved_menus - 1, 0),
      updated_at = now()
  WHERE user_id = auth.uid();
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usage counter not found for user';
  END IF;
END;
$$;

-- Function to reset weekly counters (for week transitions) - only resets if week has changed
CREATE OR REPLACE FUNCTION public.reset_weekly_counters_if_needed()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  current_week date;
BEGIN
  current_week := date_trunc('week', (now() AT TIME ZONE 'UTC'))::date;
  
  UPDATE public.usage_counters 
  SET weekly_menus = 0,
      weekly_pdfs = 0,
      week_start_date = current_week,
      updated_at = now()
  WHERE user_id = auth.uid() 
    AND week_start_date != current_week;
END;
$$;

-- Drop the existing UPDATE policy that allows arbitrary updates
DROP POLICY IF EXISTS "Users can update their own usage" ON public.usage_counters;

-- Add CHECK constraints to prevent negative values
ALTER TABLE public.usage_counters 
ADD CONSTRAINT usage_counters_weekly_menus_non_negative CHECK (weekly_menus >= 0);

ALTER TABLE public.usage_counters 
ADD CONSTRAINT usage_counters_weekly_pdfs_non_negative CHECK (weekly_pdfs >= 0);

ALTER TABLE public.usage_counters 
ADD CONSTRAINT usage_counters_total_saved_non_negative CHECK (total_saved_menus >= 0);

-- Grant execute permissions on the functions to authenticated users
GRANT EXECUTE ON FUNCTION public.increment_weekly_menus() TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_weekly_pdfs() TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_saved_menus() TO authenticated;
GRANT EXECUTE ON FUNCTION public.decrement_saved_menus() TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_weekly_counters_if_needed() TO authenticated;