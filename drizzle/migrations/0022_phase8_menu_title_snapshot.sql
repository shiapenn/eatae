-- Phase 8: Menu title snapshot for deleted menu resilience and query performance indexes

-- 1. Add menu_title_snapshot column to public.menu_purchases
ALTER TABLE public.menu_purchases
  ADD COLUMN IF NOT EXISTS menu_title_snapshot text;

COMMENT ON COLUMN public.menu_purchases.menu_title_snapshot IS 'Snapshot of menu title at time of purchase fulfillment; preserved if menu is deleted.';

-- 2. Backfill title snapshot for existing rows from saved_menus
UPDATE public.menu_purchases mp
SET menu_title_snapshot = COALESCE(NULLIF(sm.carte_blanche_phrase, ''), sm.menu_name, 'Menu Pass')
FROM public.saved_menus sm
WHERE mp.menu_id = sm.id AND mp.menu_title_snapshot IS NULL;

-- 3. Query performance indexes for read paths
CREATE INDEX IF NOT EXISTS idx_menu_purchases_user_menu_status
  ON public.menu_purchases(user_id, menu_id, status);

CREATE INDEX IF NOT EXISTS idx_menu_purchases_user_status
  ON public.menu_purchases(user_id, status);

CREATE INDEX IF NOT EXISTS idx_saved_menus_user_id
  ON public.saved_menus(user_id);
