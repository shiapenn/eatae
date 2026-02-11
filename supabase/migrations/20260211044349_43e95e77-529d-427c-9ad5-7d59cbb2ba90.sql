
-- FIX 1: Restrict public menu viewing to saved-status only
DROP POLICY IF EXISTS "Anyone can view shared menus" ON public.saved_menus;
CREATE POLICY "Anyone can view saved shared menus"
ON public.saved_menus FOR SELECT
USING (status = 'saved'::menu_status);

-- FIX 2: Remove conflicting deny-all policy on feedback, add admin access
DROP POLICY IF EXISTS "Deny anonymous access to feedback" ON public.feedback;
CREATE POLICY "Admin can view all feedback"
ON public.feedback FOR SELECT
USING ((auth.jwt() ->> 'email'::text) = 'info@eatae.xyz'::text);
