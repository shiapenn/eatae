-- Deny anonymous SELECT access to profiles table
CREATE POLICY "Deny anonymous access to profiles" 
ON public.profiles 
FOR SELECT 
TO anon 
USING (false);

-- Deny anonymous SELECT access to feedback table
CREATE POLICY "Deny anonymous access to feedback" 
ON public.feedback 
FOR SELECT 
TO anon 
USING (false);