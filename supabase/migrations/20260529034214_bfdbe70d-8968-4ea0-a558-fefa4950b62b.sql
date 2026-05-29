-- Add cooking_methods column to profiles for new categorized cooking methods state
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS cooking_methods jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.profiles.cooking_methods IS
  'User cooking-methods selection: {selected: string[], custom: string[], accordionExpanded: boolean}. Mirrors Step 2 Expansion taxonomy in src/data/cooking-methods.';

-- Backfill dietary_preferences envelope so legacy {allergens, restrictions} rows
-- get the new keys without losing data. Per-id routing into byCategory happens
-- in the client-side migration shim (usePreferences.ts).
UPDATE public.profiles
SET dietary_preferences = COALESCE(dietary_preferences, '{}'::jsonb)
  || jsonb_build_object(
       'byCategory', COALESCE(dietary_preferences->'byCategory', '{}'::jsonb),
       'custom',     COALESCE(dietary_preferences->'custom',     '{}'::jsonb),
       'allergens',  COALESCE(dietary_preferences->'allergens',  '[]'::jsonb),
       'restrictions', COALESCE(dietary_preferences->'restrictions', '[]'::jsonb),
       'accordionExpanded', COALESCE(dietary_preferences->'accordionExpanded', 'false'::jsonb)
     )
WHERE dietary_preferences IS NULL
   OR NOT (dietary_preferences ? 'byCategory')
   OR NOT (dietary_preferences ? 'custom');