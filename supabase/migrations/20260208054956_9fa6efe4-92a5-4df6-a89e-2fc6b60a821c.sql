-- Fix menu_feedback RLS policies
-- Issue: All policies are RESTRICTIVE (requires at least one PERMISSIVE to work)
-- Solution: Make INSERT, UPDATE, DELETE policies PERMISSIVE

-- Drop existing mutation policies
DROP POLICY IF EXISTS "Users can insert their own feedback" ON public.menu_feedback;
DROP POLICY IF EXISTS "Users can update their own feedback" ON public.menu_feedback;
DROP POLICY IF EXISTS "Users can delete their own feedback" ON public.menu_feedback;

-- Recreate as PERMISSIVE policies (default behavior when not specifying AS RESTRICTIVE)
CREATE POLICY "Users can insert their own feedback"
ON public.menu_feedback
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own feedback"
ON public.menu_feedback
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own feedback"
ON public.menu_feedback
FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- Also fix SELECT policies to be PERMISSIVE
DROP POLICY IF EXISTS "Users can view their own feedback" ON public.menu_feedback;
DROP POLICY IF EXISTS "Admin can view all feedback" ON public.menu_feedback;

CREATE POLICY "Users can view their own feedback"
ON public.menu_feedback
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Admin can view all feedback"
ON public.menu_feedback
FOR SELECT
TO authenticated
USING ((auth.jwt() ->> 'email') = 'info@eatae.xyz');