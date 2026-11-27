-- P3-WP06: Scheduled subscription plan changes (Paddle downgrades executed near renewal)
-- Service-only table with partial unique index enforcing at most one pending change per subscription.

CREATE TABLE IF NOT EXISTS public.subscription_scheduled_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('stripe', 'paddle')),
  livemode boolean NOT NULL,
  provider_subscription_id text NOT NULL,
  from_price_id text NOT NULL,
  to_price_id text NOT NULL,
  to_tier text NOT NULL CHECK (to_tier IN ('home_chef', 'pro_host')),
  to_cycle text NOT NULL CHECK (to_cycle IN ('monthly', 'annual')),
  effective_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied', 'canceled', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz,
  last_error text
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_subscription_scheduled_changes_one_pending
  ON public.subscription_scheduled_changes (provider, livemode, provider_subscription_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_subscription_scheduled_changes_due
  ON public.subscription_scheduled_changes (livemode, status, effective_at)
  WHERE status IN ('pending', 'failed');

ALTER TABLE public.subscription_scheduled_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_scheduled_changes FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.subscription_scheduled_changes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscription_scheduled_changes TO service_role;

COMMENT ON TABLE public.subscription_scheduled_changes IS
  'Service-only queue of scheduled subscription plan changes (P3-WP06 Paddle downgrades). Enforces at most one pending change per subscription via partial unique index.';
