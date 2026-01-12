-- Update the waitlist_signups INSERT policy to be more restrictive
-- Instead of allowing anyone (true), verify the email format and prevent empty emails

DROP POLICY IF EXISTS "Anyone can sign up for waitlist" ON public.waitlist_signups;

CREATE POLICY "Anyone can sign up for waitlist with valid email"
ON public.waitlist_signups
FOR INSERT
TO anon, authenticated
WITH CHECK (
  email IS NOT NULL 
  AND length(email) > 0 
  AND email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
);