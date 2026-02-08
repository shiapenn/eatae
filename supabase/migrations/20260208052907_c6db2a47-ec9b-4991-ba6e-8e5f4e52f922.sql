-- Fix RLS policies for menu_feedback table
-- Issue: Current policies use RESTRICTIVE mode and query auth.users directly, causing permission errors

-- Step 1: Drop all existing SELECT policies on menu_feedback
DROP POLICY IF EXISTS "Admin can view all feedback" ON public.menu_feedback;
DROP POLICY IF EXISTS "Users can view their own feedback" ON public.menu_feedback;

-- Step 2: Create PERMISSIVE policies using JWT claims (not auth.users query)
-- Policy: Admin can view all feedback (using JWT email claim)
CREATE POLICY "Admin can view all feedback"
ON public.menu_feedback
FOR SELECT
TO authenticated
USING ((auth.jwt() ->> 'email') = 'info@eatae.xyz');

-- Policy: Users can view their own feedback
CREATE POLICY "Users can view their own feedback"
ON public.menu_feedback
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- Step 3: Fix saved_menus admin policy as well (same issue)
DROP POLICY IF EXISTS "Admin can view all menus" ON public.saved_menus;

CREATE POLICY "Admin can view all menus"
ON public.saved_menus
FOR SELECT
TO authenticated
USING ((auth.jwt() ->> 'email') = 'info@eatae.xyz');