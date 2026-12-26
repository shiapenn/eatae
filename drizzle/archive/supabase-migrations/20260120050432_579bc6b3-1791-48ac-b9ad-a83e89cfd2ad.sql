-- Fix usage_counters_modification_risk: Deny direct INSERT on usage_counters
-- Usage counters are created by the handle_new_user_tier trigger, so users should not be able to INSERT directly

-- First drop the existing INSERT policy
DROP POLICY IF EXISTS "Users can insert their own usage" ON public.usage_counters;

-- Create a deny INSERT policy to prevent any direct user inserts
-- Note: Using RESTRICTIVE keyword placement for WITH CHECK
CREATE POLICY "Deny all inserts on usage counters" 
ON public.usage_counters 
AS RESTRICTIVE
FOR INSERT 
WITH CHECK (false);