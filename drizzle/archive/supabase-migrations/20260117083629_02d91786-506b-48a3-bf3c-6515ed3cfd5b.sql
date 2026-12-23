-- Add explicit UPDATE deny policy for usage_counters table
-- This ensures users cannot directly update their usage counters
-- All counter updates must go through SECURITY DEFINER functions (increment_weekly_menus, etc.)

CREATE POLICY "Deny all updates on usage counters" 
ON public.usage_counters 
FOR UPDATE 
USING (false);