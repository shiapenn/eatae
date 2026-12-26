-- P1-WP01 File 1 (Pipeline Probe): payment_providers table and RLS only.
-- Additive DDL only; zero data statements.

CREATE TABLE IF NOT EXISTS public.payment_providers (
  provider text PRIMARY KEY,
  display_name text NOT NULL,
  mode text NOT NULL DEFAULT 'sandbox',
  enabled boolean NOT NULL DEFAULT false,
  retired boolean NOT NULL DEFAULT false,
  capabilities text[] NOT NULL DEFAULT ARRAY[]::text[],
  public_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_providers_id_check CHECK (length(trim(provider)) > 0),
  CONSTRAINT payment_providers_mode_check CHECK (mode IN ('sandbox', 'live')),
  CONSTRAINT payment_providers_retired_disabled_check CHECK (NOT retired OR NOT enabled),
  CONSTRAINT payment_providers_capabilities_check CHECK (
    capabilities <@ ARRAY['checkout', 'webhook', 'subscription', 'refund', 'reconcile']::text[]
  ),
  CONSTRAINT payment_providers_public_config_object_check CHECK (jsonb_typeof(public_config) = 'object')
);

REVOKE ALL ON public.payment_providers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_providers TO service_role;
ALTER TABLE public.payment_providers ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.payment_providers IS 'Payment provider registry and lifecycle switches (disabled, enabled, retired) plus sandbox/live mode.';
