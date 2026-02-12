-- Remove the useless "Deny anonymous access to profiles" policy
-- A PERMISSIVE policy with USING(false) never grants access, which is the same as not existing
DROP POLICY "Deny anonymous access to profiles" ON public.profiles;