-- Payment Context table for preserving user context during payment flow
CREATE TABLE public.payment_contexts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  menu_id uuid REFERENCES public.saved_menus(id) ON DELETE SET NULL,
  intended_action text NOT NULL CHECK (intended_action IN ('view_recipe', 'save_menu', 'export_pdf', 'upgrade')),
  tier_selection text CHECK (tier_selection IN ('home_chef', 'pro_host')),
  billing_cycle text CHECK (billing_cycle IN ('monthly', 'annual')),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  expires_at timestamp with time zone NOT NULL DEFAULT (now() + interval '1 hour')
);

-- Enable RLS
ALTER TABLE public.payment_contexts ENABLE ROW LEVEL SECURITY;

-- RLS policies for payment_contexts
CREATE POLICY "Users can view their own payment contexts"
ON public.payment_contexts
FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own payment contexts"
ON public.payment_contexts
FOR INSERT
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own payment contexts"
ON public.payment_contexts
FOR DELETE
USING (auth.uid() = user_id);

-- Index for fast lookups
CREATE INDEX idx_payment_contexts_user_id ON public.payment_contexts(user_id);
CREATE INDEX idx_payment_contexts_expires_at ON public.payment_contexts(expires_at);

-- Add grace_period_end to subscriptions for failed payment handling
ALTER TABLE public.subscriptions 
ADD COLUMN IF NOT EXISTS grace_period_end timestamp with time zone,
ADD COLUMN IF NOT EXISTS last_payment_error text,
ADD COLUMN IF NOT EXISTS payment_retry_count integer DEFAULT 0;

-- Function to clean up expired payment contexts
CREATE OR REPLACE FUNCTION public.cleanup_expired_payment_contexts()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.payment_contexts WHERE expires_at < now();
$$;