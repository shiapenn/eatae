-- P1-WP01 File 2: Neutral payment schema tables, indexes, constraints, RLS, and legacy table deprecation comments.
-- Additive DDL only; zero data statements.
-- Sandbox and live share one database and use distinct provider IDs, so livemode boolean NOT NULL is stored on
-- catalog_prices, payment_customers, billing_subscriptions, payments, and payment_events, and included in unique keys.

-- 1. payment_routes
CREATE TABLE IF NOT EXISTS public.payment_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  priority integer NOT NULL,
  kind text NOT NULL DEFAULT 'any',
  region text NOT NULL DEFAULT 'any',
  currency text NOT NULL DEFAULT 'USD',
  provider text NOT NULL REFERENCES public.payment_providers(provider),
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_routes_kind_check CHECK (kind IN ('menu_pass', 'subscription', 'any')),
  CONSTRAINT payment_routes_region_check CHECK (length(trim(region)) > 0),
  CONSTRAINT payment_routes_currency_check CHECK (currency ~ '^[A-Z]{3}$')
);

CREATE INDEX IF NOT EXISTS payment_routes_lookup_idx
  ON public.payment_routes (enabled, priority ASC, kind, region, currency);

REVOKE ALL ON public.payment_routes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_routes TO service_role;
ALTER TABLE public.payment_routes ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.payment_routes IS 'Priority-ordered routing rules mapping (kind, region, currency) to an enabled payment provider.';

-- 2. catalog_prices
CREATE TABLE IF NOT EXISTS public.catalog_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_key text NOT NULL,
  cycle text NOT NULL,
  provider text NOT NULL REFERENCES public.payment_providers(provider),
  livemode boolean NOT NULL DEFAULT false,
  currency text NOT NULL DEFAULT 'USD',
  amount_cents integer NOT NULL,
  provider_price_id text NOT NULL,
  provider_product_id text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT catalog_prices_product_key_check CHECK (
    product_key IN ('menu_pass', 'subscription.home_chef', 'subscription.pro_host')
  ),
  CONSTRAINT catalog_prices_cycle_check CHECK (
    (product_key = 'menu_pass' AND cycle = 'one_time')
    OR (product_key IN ('subscription.home_chef', 'subscription.pro_host') AND cycle IN ('monthly', 'annual'))
  ),
  CONSTRAINT catalog_prices_currency_check CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT catalog_prices_amount_cents_check CHECK (amount_cents > 0),
  CONSTRAINT catalog_prices_provider_price_id_check CHECK (length(trim(provider_price_id)) > 0),
  CONSTRAINT catalog_prices_provider_price_unique UNIQUE (provider, livemode, provider_price_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS catalog_prices_one_active_per_slot_idx
  ON public.catalog_prices (product_key, cycle, provider, livemode, currency)
  WHERE active = true;

REVOKE ALL ON public.catalog_prices FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.catalog_prices TO service_role;
ALTER TABLE public.catalog_prices ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.catalog_prices IS 'Provider-neutral price catalog mapping internal product_key and cycle to opaque provider_price_id, livemode, and integer amount_cents.';

-- 3. payment_customers
CREATE TABLE IF NOT EXISTS public.payment_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  provider text NOT NULL REFERENCES public.payment_providers(provider),
  livemode boolean NOT NULL DEFAULT false,
  provider_customer_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_customers_provider_customer_id_check CHECK (length(trim(provider_customer_id)) > 0),
  CONSTRAINT payment_customers_provider_customer_unique UNIQUE (provider, livemode, provider_customer_id),
  CONSTRAINT payment_customers_user_provider_unique UNIQUE (user_id, provider, livemode)
);

CREATE INDEX IF NOT EXISTS payment_customers_user_idx ON public.payment_customers (user_id);

REVOKE ALL ON public.payment_customers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.payment_customers TO authenticated;
GRANT ALL ON public.payment_customers TO service_role;
ALTER TABLE public.payment_customers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners read their payment customers"
  ON public.payment_customers
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

COMMENT ON TABLE public.payment_customers IS 'User-to-provider customer ID mapping per (provider, livemode); never matches by email.';

-- 4. billing_subscriptions
CREATE TABLE IF NOT EXISTS public.billing_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  provider text NOT NULL REFERENCES public.payment_providers(provider),
  livemode boolean NOT NULL DEFAULT false,
  provider_subscription_id text NOT NULL,
  provider_customer_id text,
  provider_price_id text,
  tier text NOT NULL,
  billing_cycle text NOT NULL,
  status text NOT NULL,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  cancel_at timestamptz,
  canceled_at timestamptz,
  first_paid_at timestamptz,
  first_cycle_end timestamptz,
  end_notice_dismissed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT billing_subscriptions_provider_sub_id_check CHECK (length(trim(provider_subscription_id)) > 0),
  CONSTRAINT billing_subscriptions_tier_check CHECK (tier IN ('home_chef', 'pro_host')),
  CONSTRAINT billing_subscriptions_cycle_check CHECK (billing_cycle IN ('monthly', 'annual')),
  CONSTRAINT billing_subscriptions_status_check CHECK (
    status IN ('active', 'trialing', 'past_due', 'paused', 'canceled', 'expired', 'ended')
  ),
  CONSTRAINT billing_subscriptions_provider_sub_unique UNIQUE (provider, livemode, provider_subscription_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS billing_subscriptions_one_live_per_user_idx
  ON public.billing_subscriptions (user_id)
  WHERE user_id IS NOT NULL AND status IN ('active', 'trialing', 'past_due');

CREATE INDEX IF NOT EXISTS billing_subscriptions_user_idx
  ON public.billing_subscriptions (user_id, updated_at DESC);

REVOKE ALL ON public.billing_subscriptions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.billing_subscriptions TO authenticated;
GRANT ALL ON public.billing_subscriptions TO service_role;
ALTER TABLE public.billing_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners read their billing subscriptions"
  ON public.billing_subscriptions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

COMMENT ON TABLE public.billing_subscriptions IS 'Provider-neutral subscription state and history; at most one live (active/trialing/past_due) row per user across all providers.';

-- 5. payments
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  provider text NOT NULL REFERENCES public.payment_providers(provider),
  livemode boolean NOT NULL DEFAULT false,
  kind text NOT NULL,
  provider_session_id text,
  provider_payment_ref text,
  provider_subscription_id text,
  menu_id uuid REFERENCES public.saved_menus(id) ON DELETE SET NULL,
  menu_title_snapshot text,
  status text NOT NULL DEFAULT 'pending',
  amount_cents integer NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  tax_cents integer NOT NULL DEFAULT 0,
  refunded_amount_cents integer NOT NULL DEFAULT 0,
  refund_id text,
  refund_reason text,
  receipt_url text,
  had_active_subscription_at_purchase boolean,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  refunded_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payments_kind_check CHECK (kind IN ('menu_pass', 'subscription')),
  CONSTRAINT payments_status_check CHECK (
    status IN ('pending', 'paid', 'partially_refunded', 'refunded', 'disputed', 'canceled', 'failed', 'expired')
  ),
  CONSTRAINT payments_currency_check CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT payments_amounts_nonnegative_check CHECK (
    amount_cents >= 0
    AND tax_cents >= 0
    AND refunded_amount_cents >= 0
    AND refunded_amount_cents <= amount_cents
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_session_unique_idx
  ON public.payments (provider, livemode, provider_session_id)
  WHERE provider_session_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_payment_ref_unique_idx
  ON public.payments (provider, livemode, provider_payment_ref)
  WHERE provider_payment_ref IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payments_one_paid_pass_per_menu_idx
  ON public.payments (menu_id)
  WHERE kind = 'menu_pass' AND status = 'paid' AND menu_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS payments_user_created_idx
  ON public.payments (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS payments_subscription_idx
  ON public.payments (provider, livemode, provider_subscription_id)
  WHERE provider_subscription_id IS NOT NULL;

REVOKE ALL ON public.payments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.payments TO authenticated;
GRANT ALL ON public.payments TO service_role;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners read their payments"
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

COMMENT ON TABLE public.payments IS 'Provider-neutral money ledger: one row per checkout attempt or recurring charge, scoped by (provider, livemode).';

-- 6. entitlements
CREATE TABLE IF NOT EXISTS public.entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  type text NOT NULL,
  menu_id uuid REFERENCES public.saved_menus(id) ON DELETE SET NULL,
  tier text,
  status text NOT NULL DEFAULT 'active',
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  revoked_at timestamptz,
  revoked_reason text,
  admin_actor uuid,
  admin_reason text,
  source text NOT NULL,
  payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  subscription_id uuid REFERENCES public.billing_subscriptions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT entitlements_type_check CHECK (type IN ('menu_pass', 'subscription')),
  CONSTRAINT entitlements_status_check CHECK (status IN ('active', 'ended', 'revoked')),
  CONSTRAINT entitlements_source_check CHECK (source IN ('payment', 'subscription', 'admin')),
  CONSTRAINT entitlements_tier_check CHECK (
    (type = 'menu_pass' AND tier IS NULL)
    OR (type = 'subscription' AND tier IN ('home_chef', 'pro_host'))
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS entitlements_one_active_pass_per_menu_idx
  ON public.entitlements (menu_id)
  WHERE type = 'menu_pass' AND status = 'active' AND menu_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS entitlements_one_active_subscription_per_user_idx
  ON public.entitlements (user_id)
  WHERE type = 'subscription' AND status = 'active';

CREATE INDEX IF NOT EXISTS entitlements_user_status_idx
  ON public.entitlements (user_id, type, status);

REVOKE ALL ON public.entitlements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.entitlements TO authenticated;
GRANT ALL ON public.entitlements TO service_role;
ALTER TABLE public.entitlements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners read their entitlements"
  ON public.entitlements
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

COMMENT ON TABLE public.entitlements IS 'Access entitlement records independent of payment provider (menu_pass and subscription).';

-- 7. payment_events
CREATE TABLE IF NOT EXISTS public.payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL REFERENCES public.payment_providers(provider),
  provider_event_id text NOT NULL,
  livemode boolean NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  raw jsonb,
  raw_purge_after timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
  normalized jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'received',
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  followups jsonb NOT NULL DEFAULT '[]'::jsonb,
  processed_at timestamptz,
  correlation_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_events_provider_event_id_check CHECK (length(trim(provider_event_id)) > 0),
  CONSTRAINT payment_events_status_check CHECK (
    status IN ('received', 'processed', 'ignored', 'failed', 'dead')
  ),
  CONSTRAINT payment_events_attempts_check CHECK (attempts >= 0),
  CONSTRAINT payment_events_followups_array_check CHECK (jsonb_typeof(followups) = 'array'),
  CONSTRAINT payment_events_provider_event_unique UNIQUE (provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS payment_events_status_received_idx
  ON public.payment_events (status, received_at ASC);

CREATE INDEX IF NOT EXISTS payment_events_raw_purge_idx
  ON public.payment_events (raw_purge_after ASC)
  WHERE raw IS NOT NULL;

REVOKE ALL ON public.payment_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_events TO service_role;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.payment_events IS 'Inbound provider webhook log with livemode guard, deduplication, retry state, follow-ups, and 90-day raw payload retention.';

-- 8. Deprecation comments on legacy payment tables (DL4 additive clean-slate)
COMMENT ON TABLE public.subscriptions IS 'DEPRECATED (payment-architecture DL4): superseded by public.billing_subscriptions and public.entitlements after Phase 2 cutover. Retained dormant for additive migration safety.';
COMMENT ON TABLE public.subscription_starts IS 'DEPRECATED (payment-architecture DL4): superseded by public.billing_subscriptions.first_paid_at / first_cycle_end after Phase 2 cutover. Retained dormant for additive migration safety.';
COMMENT ON TABLE public.subscription_refunds IS 'DEPRECATED (payment-architecture DL4): superseded by public.payments and public.entitlements after Phase 2 cutover. Retained dormant for additive migration safety.';
COMMENT ON TABLE public.menu_purchases IS 'DEPRECATED (payment-architecture DL4): superseded by public.payments and public.entitlements after Phase 2 cutover. Retained dormant for additive migration safety.';
