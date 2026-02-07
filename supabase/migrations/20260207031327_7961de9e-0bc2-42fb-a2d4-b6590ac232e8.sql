-- Add RLS policy for admin email to read all saved_menus
CREATE POLICY "Admin can view all menus"
ON public.saved_menus
FOR SELECT
TO authenticated
USING (
  (SELECT email FROM auth.users WHERE id = auth.uid()) = 'info@whateat.xyz'
);