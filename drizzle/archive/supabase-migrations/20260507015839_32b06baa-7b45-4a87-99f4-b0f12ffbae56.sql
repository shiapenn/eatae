-- Remove client-side write access to subscriptions.
-- All writes are performed by edge functions using the service role
-- (check-subscription, delete-account) or by the handle_new_user_tier trigger.
DROP POLICY IF EXISTS "Users can insert their own subscription" ON public.subscriptions;
DROP POLICY IF EXISTS "Users can update their own subscription" ON public.subscriptions;

-- Block anonymous updates of draft menus. Authenticated users can still
-- claim an unclaimed draft (user_id IS NULL) by setting it to themselves,
-- which is enforced by the existing WITH CHECK (auth.uid() = user_id).
DROP POLICY IF EXISTS "Users can update their own or claim draft menus" ON public.saved_menus;

CREATE POLICY "Users can update their own or claim draft menus"
ON public.saved_menus
FOR UPDATE
TO authenticated
USING (
  auth.uid() = user_id
  OR (user_id IS NULL AND status = 'draft'::menu_status)
)
WITH CHECK (auth.uid() = user_id);