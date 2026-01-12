-- Fix function search path for get_tier_limits
CREATE OR REPLACE FUNCTION public.get_tier_limits(p_tier subscription_tier)
RETURNS TABLE(
  weekly_menu_limit INTEGER,
  weekly_pdf_limit INTEGER,
  saved_menu_limit INTEGER,
  can_view_full_recipes BOOLEAN,
  pdf_watermarked BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $$
  SELECT
    CASE p_tier
      WHEN 'free' THEN 8
      WHEN 'home_chef' THEN -1
      WHEN 'pro_host' THEN -1
    END as weekly_menu_limit,
    CASE p_tier
      WHEN 'free' THEN 1
      WHEN 'home_chef' THEN 9
      WHEN 'pro_host' THEN 30
    END as weekly_pdf_limit,
    CASE p_tier
      WHEN 'free' THEN 3
      WHEN 'home_chef' THEN 50
      WHEN 'pro_host' THEN -1
    END as saved_menu_limit,
    CASE p_tier
      WHEN 'free' THEN false
      WHEN 'home_chef' THEN true
      WHEN 'pro_host' THEN true
    END as can_view_full_recipes,
    CASE p_tier
      WHEN 'free' THEN true
      WHEN 'home_chef' THEN false
      WHEN 'pro_host' THEN false
    END as pdf_watermarked;
$$;