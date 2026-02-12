
-- Drop and recreate get_shared_menu to also return draft menus to their owners
DROP FUNCTION IF EXISTS public.get_shared_menu(uuid);

CREATE FUNCTION public.get_shared_menu(p_menu_id uuid)
RETURNS TABLE (
  id uuid,
  menu_data jsonb,
  input_data jsonb,
  status text,
  carte_blanche_phrase text,
  carte_blanche_symbol text,
  location text,
  dining_date date,
  diners integer,
  budget numeric,
  currency text,
  menu_name text,
  created_at timestamptz,
  updated_at timestamptz,
  is_owner boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    sm.id,
    sm.menu_data,
    sm.input_data,
    sm.status::text,
    sm.carte_blanche_phrase,
    sm.carte_blanche_symbol,
    sm.location,
    sm.dining_date,
    sm.diners,
    sm.budget,
    sm.currency,
    sm.menu_name,
    sm.created_at,
    sm.updated_at,
    (auth.uid() IS NOT NULL AND sm.user_id = auth.uid()) AS is_owner
  FROM public.saved_menus sm
  WHERE sm.id = p_menu_id
    AND (
      sm.status = 'saved'
      OR (sm.status = 'draft' AND sm.user_id IS NOT NULL AND sm.user_id = auth.uid())
    )
  LIMIT 1;
$$;
