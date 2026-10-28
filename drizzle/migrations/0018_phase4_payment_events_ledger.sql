CREATE TABLE IF NOT EXISTS public.payment_events (
  provider_event_id text PRIMARY KEY,
  type text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

COMMENT ON TABLE public.payment_events IS 'Idempotent webhook event ledger; service-only access.';

GRANT ALL ON public.payment_events TO service_role;
REVOKE ALL ON public.payment_events FROM anon, authenticated;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
-- No client policies: table is service_role only.
