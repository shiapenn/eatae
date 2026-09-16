-- 1. Server-side enforcement of the saved-menu cap + counter maintenance
CREATE OR REPLACE FUNCTION public.enforce_saved_menu_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tier  subscription_tier;
  v_limit integer;
  v_count integer;
BEGIN
  IF NEW.user_id IS NULL OR NEW.status <> 'saved' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'saved' AND OLD.user_id = NEW.user_id THEN
    RETURN NEW;
  END IF;

  SELECT s.tier INTO v_tier
  FROM public.subscriptions s
  WHERE s.user_id = NEW.user_id
    AND s.status IN ('active', 'trialing', 'past_due');

  IF v_tier IS NULL THEN
    v_tier := 'free';
  END IF;

  SELECT t.saved_menu_limit INTO v_limit FROM public.get_tier_limits(v_tier) t;

  SELECT count(*) INTO v_count
  FROM public.saved_menus m
  WHERE m.user_id = NEW.user_id
    AND m.status = 'saved'
    AND m.id <> NEW.id;

  IF v_limit IS NOT NULL AND v_limit >= 0 AND v_count >= v_limit THEN
    RAISE EXCEPTION 'Saved menu limit reached for your plan (% of %)', v_count, v_limit
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_saved_menu_limit_trg ON public.saved_menus;
CREATE TRIGGER enforce_saved_menu_limit_trg
BEFORE INSERT OR UPDATE ON public.saved_menus
FOR EACH ROW EXECUTE FUNCTION public.enforce_saved_menu_limit();

-- Keep usage_counters.total_saved_menus in sync with reality
CREATE OR REPLACE FUNCTION public.sync_saved_menu_counter()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user uuid;
BEGIN
  FOREACH v_user IN ARRAY ARRAY[
    CASE WHEN TG_OP <> 'INSERT' THEN OLD.user_id END,
    CASE WHEN TG_OP <> 'DELETE' THEN NEW.user_id END
  ]
  LOOP
    IF v_user IS NULL THEN
      CONTINUE;
    END IF;

    INSERT INTO public.usage_counters (user_id) VALUES (v_user)
    ON CONFLICT (user_id) DO NOTHING;

    UPDATE public.usage_counters uc
    SET total_saved_menus = (
          SELECT count(*) FROM public.saved_menus m
          WHERE m.user_id = v_user AND m.status = 'saved'
        ),
        updated_at = now()
    WHERE uc.user_id = v_user;
  END LOOP;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS sync_saved_menu_counter_trg ON public.saved_menus;
CREATE TRIGGER sync_saved_menu_counter_trg
AFTER INSERT OR UPDATE OR DELETE ON public.saved_menus
FOR EACH ROW EXECUTE FUNCTION public.sync_saved_menu_counter();

-- 2. Shrink the SECURITY DEFINER execute surface
DROP FUNCTION IF EXISTS public.increment_saved_menus();
DROP FUNCTION IF EXISTS public.decrement_saved_menus();
DROP FUNCTION IF EXISTS public.increment_weekly_menus();
DROP FUNCTION IF EXISTS public.increment_weekly_pdfs();

REVOKE ALL ON FUNCTION public.ensure_usage_counters_exist() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reset_weekly_counters_if_needed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_saved_menu_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_saved_menu_counter() FROM PUBLIC, anon, authenticated;
