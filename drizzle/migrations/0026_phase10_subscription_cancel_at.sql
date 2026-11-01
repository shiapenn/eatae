-- Stripe can schedule a cancellation either at period end (cancel_at_period_end) or at a
-- specific time (cancel_at). Store the date so backend and UI share one cancellation state.
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS cancel_at timestamptz;
COMMENT ON COLUMN public.subscriptions.cancel_at IS 'Stripe cancel_at: scheduled cancellation time (null when none). Written by check-subscription, resume-subscription and the webhook.';