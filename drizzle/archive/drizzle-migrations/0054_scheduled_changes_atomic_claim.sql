-- F1f: Atomic claim & lease columns on public.subscription_scheduled_changes
-- Closes executor vs user cancel/replace/upgrade races while keeping currently deployed code working.

ALTER TABLE public.subscription_scheduled_changes
  ADD COLUMN IF NOT EXISTS claimed_at timestamptz,
  ADD COLUMN IF NOT EXISTS claim_token uuid,
  ADD COLUMN IF NOT EXISTS claim_owner text CHECK (claim_owner IS NULL OR claim_owner IN ('executor', 'user_action')),
  ADD COLUMN IF NOT EXISTS claim_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS claim_previous_status text CHECK (claim_previous_status IS NULL OR claim_previous_status IN ('pending', 'failed')),
  ADD COLUMN IF NOT EXISTS claim_sentinel boolean NOT NULL DEFAULT false;

-- Fail loudly if the expected old status check constraint is absent (no IF EXISTS),
-- because a differently named constraint would silently keep rejecting status = 'processing'.
ALTER TABLE public.subscription_scheduled_changes
  DROP CONSTRAINT subscription_scheduled_changes_status_check;

ALTER TABLE public.subscription_scheduled_changes
  ADD CONSTRAINT subscription_scheduled_changes_status_check
  CHECK (status IN ('pending', 'processing', 'applied', 'canceled', 'failed'));

DROP INDEX IF EXISTS public.idx_subscription_scheduled_changes_one_pending;

CREATE UNIQUE INDEX IF NOT EXISTS idx_subscription_scheduled_changes_one_active
  ON public.subscription_scheduled_changes (provider, livemode, provider_subscription_id)
  WHERE status IN ('pending', 'processing');

DROP INDEX IF EXISTS public.idx_subscription_scheduled_changes_due;

CREATE INDEX IF NOT EXISTS idx_subscription_scheduled_changes_due
  ON public.subscription_scheduled_changes (livemode, status, effective_at)
  WHERE status IN ('pending', 'processing', 'failed');
