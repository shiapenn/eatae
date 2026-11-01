-- Subscription refund records: one row per refunded Stripe charge (upserted by charge id, so a
-- replayed charge.refunded event never duplicates). A row means paid access for that Stripe
-- subscription has ended for good; server-only writes, owners read their own rows.
CREATE TABLE IF NOT EXISTS public.subscription_refunds (
  charge_id text PRIMARY KEY,
  user_id uuid NOT NULL,
  stripe_subscription_id text NOT NULL,
  stripe_customer_id text,
  invoice_id text,
  refund_id text,
  tier text,
  billing_cycle text,
  amount_paid_cents integer NOT NULL DEFAULT 0,
  amount_refunded_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  paid_at timestamptz,
  refunded_at timestamptz NOT NULL DEFAULT now(),
  receipt_url text,
  stripe_cancel_status text NOT NULL DEFAULT 'pending',
  stripe_cancel_error text,
  stripe_canceled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscription_refunds_cancel_status_check CHECK (stripe_cancel_status IN ('pending', 'canceled', 'failed')),
  CONSTRAINT subscription_refunds_amounts_check CHECK (amount_paid_cents >= 0 AND amount_refunded_cents >= 0)
);
REVOKE ALL ON public.subscription_refunds FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.subscription_refunds TO authenticated;
GRANT ALL ON public.subscription_refunds TO service_role;
ALTER TABLE public.subscription_refunds ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read their subscription refunds" ON public.subscription_refunds
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS subscription_refunds_user_idx ON public.subscription_refunds (user_id, refunded_at DESC);
CREATE INDEX IF NOT EXISTS subscription_refunds_subscription_idx ON public.subscription_refunds (stripe_subscription_id);
COMMENT ON TABLE public.subscription_refunds IS 'Refunded subscription charges. Any row ends paid access for its Stripe subscription; written by stripe-webhook/check-subscription only.';

-- Menu Pass refunds: cumulative refunded amount (cents) from Stripe charge.amount_refunded.
ALTER TABLE public.menu_purchases ADD COLUMN IF NOT EXISTS refunded_amount_cents integer;
COMMENT ON COLUMN public.menu_purchases.refunded_amount_cents IS 'Cumulative refunded amount in cents (Stripe charge.amount_refunded); null when not refunded.';