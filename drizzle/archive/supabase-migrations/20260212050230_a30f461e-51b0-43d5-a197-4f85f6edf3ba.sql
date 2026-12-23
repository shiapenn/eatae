
-- Remove the public SELECT policy that exposes user_id on saved_menus.
-- Sharing is already securely handled by the get_shared_menu RPC (SECURITY DEFINER)
-- which excludes user_id from its return type.
DROP POLICY "Anyone can view saved shared menus" ON public.saved_menus;
