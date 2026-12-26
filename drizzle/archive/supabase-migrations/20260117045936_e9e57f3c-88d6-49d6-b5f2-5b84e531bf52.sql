-- Add explicit DENY DELETE policy for usage_counters table
-- This prevents any user from deleting their usage counters, maintaining subscription enforcement
CREATE POLICY "Deny all deletes on usage counters"
ON public.usage_counters
FOR DELETE
USING (false);