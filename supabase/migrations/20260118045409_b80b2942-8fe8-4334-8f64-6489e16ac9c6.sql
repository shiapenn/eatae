-- Add UPDATE policy for payment_contexts table
CREATE POLICY "Users can update their own payment contexts"
ON public.payment_contexts
FOR UPDATE
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);