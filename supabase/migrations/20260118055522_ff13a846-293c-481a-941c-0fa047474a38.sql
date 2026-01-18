-- Fix 1: Add DELETE DENY policy to profiles table (users shouldn't delete profiles - managed by system)
CREATE POLICY "Deny delete on profiles" 
ON public.profiles 
FOR DELETE 
USING (false);

-- Fix 2: Add DELETE DENY policy to subscriptions table (managed by Stripe webhooks, not user-deletable)
CREATE POLICY "Deny delete on subscriptions" 
ON public.subscriptions 
FOR DELETE 
USING (false);

-- Fix 3: Add UPDATE and DELETE DENY policies to waitlist_signups table
CREATE POLICY "Deny update on waitlist signups" 
ON public.waitlist_signups 
FOR UPDATE 
USING (false);

CREATE POLICY "Deny delete on waitlist signups" 
ON public.waitlist_signups 
FOR DELETE 
USING (false);