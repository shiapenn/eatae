-- Add status column to saved_menus for draft/saved lifecycle
-- 'draft' = menu generated but not saved by user
-- 'saved' = menu explicitly saved by authenticated user

-- Create enum type for menu status
DO $$ BEGIN
  CREATE TYPE public.menu_status AS ENUM ('draft', 'saved');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Add status column with default 'draft'
ALTER TABLE public.saved_menus 
ADD COLUMN IF NOT EXISTS status public.menu_status NOT NULL DEFAULT 'draft';

-- Make user_id nullable for draft menus (guests can create drafts)
ALTER TABLE public.saved_menus 
ALTER COLUMN user_id DROP NOT NULL;

-- Add index for efficient queries by status
CREATE INDEX IF NOT EXISTS idx_saved_menus_status ON public.saved_menus(status);

-- Add index for cleanup queries (draft menus older than X hours)
CREATE INDEX IF NOT EXISTS idx_saved_menus_draft_cleanup 
ON public.saved_menus(status, created_at) 
WHERE status = 'draft';

-- Update RLS policies to allow public read access for viewing shared menus
-- Drop existing SELECT policy first
DROP POLICY IF EXISTS "Users can view their own saved menus" ON public.saved_menus;

-- Create new policy: Anyone can view any menu (for sharing)
CREATE POLICY "Anyone can view menus" 
ON public.saved_menus 
FOR SELECT 
USING (true);

-- Update INSERT policy to allow anonymous inserts for drafts
DROP POLICY IF EXISTS "Users can create their own saved menus" ON public.saved_menus;

CREATE POLICY "Anyone can create draft menus" 
ON public.saved_menus 
FOR INSERT 
WITH CHECK (
  -- Either anonymous draft (no user_id) or authenticated user's own menu
  (user_id IS NULL AND status = 'draft') OR (auth.uid() = user_id)
);

-- Update UPDATE policy to allow claiming drafts
DROP POLICY IF EXISTS "Users can update their own saved menus" ON public.saved_menus;

CREATE POLICY "Users can update their own or claim draft menus" 
ON public.saved_menus 
FOR UPDATE 
USING (
  -- User owns the menu OR it's an unclaimed draft
  auth.uid() = user_id OR (user_id IS NULL AND status = 'draft')
)
WITH CHECK (
  -- After update, must be owned by the user
  auth.uid() = user_id
);

-- Keep delete policy for owned menus only
DROP POLICY IF EXISTS "Users can delete their own saved menus" ON public.saved_menus;

CREATE POLICY "Users can delete their own menus" 
ON public.saved_menus 
FOR DELETE 
USING (auth.uid() = user_id);