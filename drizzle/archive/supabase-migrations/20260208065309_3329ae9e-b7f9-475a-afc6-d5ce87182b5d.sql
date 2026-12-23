-- Add used_at column to payment_contexts to prevent replay attacks
-- A payment context can only be used once; used_at marks when it was consumed

ALTER TABLE public.payment_contexts
ADD COLUMN used_at timestamp with time zone DEFAULT NULL;

-- Add comment explaining the security purpose
COMMENT ON COLUMN public.payment_contexts.used_at IS 'Timestamp when this context was consumed. NULL means unused. Set atomically during retrieval to prevent replay attacks.';

-- Create index for efficient cleanup of used contexts
CREATE INDEX idx_payment_contexts_used_at ON public.payment_contexts(used_at) WHERE used_at IS NOT NULL;