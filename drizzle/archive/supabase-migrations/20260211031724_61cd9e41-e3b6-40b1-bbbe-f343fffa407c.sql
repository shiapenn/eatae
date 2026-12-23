-- Update get_tier_limits to match v1.2 usage limits
CREATE OR REPLACE FUNCTION public.get_tier_limits(p_tier subscription_tier)
 RETURNS TABLE(weekly_menu_limit integer, weekly_pdf_limit integer, saved_menu_limit integer, can_view_full_recipes boolean, pdf_watermarked boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT
    CASE p_tier
      WHEN 'free' THEN 5
      WHEN 'home_chef' THEN 20
      WHEN 'pro_host' THEN 50
    END as weekly_menu_limit,
    CASE p_tier
      WHEN 'free' THEN 2
      WHEN 'home_chef' THEN 10
      WHEN 'pro_host' THEN 20
    END as weekly_pdf_limit,
    CASE p_tier
      WHEN 'free' THEN 10
      WHEN 'home_chef' THEN 40
      WHEN 'pro_host' THEN 100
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
$function$;