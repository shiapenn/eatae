-- P1-WP02: Port safety triggers to the neutral payment tables.
-- Additive DDL only; zero data statements.
-- Ported safeguards:
--   1. Set-once subscription start (first_paid_at, first_cycle_end) on billing_subscriptions
--   2. Refunded/disputed subscription regrant guard on billing_subscriptions
--   3. Cumulative refund-facts preservation & Menu Pass purchase context on payments
--   4. Payment ledger retention (no hard delete of paid/partially_refunded/refunded/disputed rows) + deleted-menu retention shortening on payments
--   5. Revoked-entitlement guard (rows revoked for refund/dispute/chargeback cannot reactivate) on entitlements

-- 1. Set-once subscription start on billing_subscriptions
CREATE OR REPLACE FUNCTION public.preserve_billing_subscription_start()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.first_paid_at IS NOT NULL AND NEW.first_paid_at IS DISTINCT FROM OLD.first_paid_at THEN
      RAISE EXCEPTION 'subscription_start_immutable' USING ERRCODE = '55000';
    END IF;
    IF OLD.first_cycle_end IS NOT NULL AND NEW.first_cycle_end IS DISTINCT FROM OLD.first_cycle_end THEN
      RAISE EXCEPTION 'subscription_start_immutable' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF NEW.first_paid_at IS NOT NULL AND NEW.first_cycle_end IS NOT NULL AND NEW.first_cycle_end < NEW.first_paid_at THEN
    RAISE EXCEPTION 'invalid_subscription_cycle_window' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.preserve_billing_subscription_start() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preserve_billing_subscription_start() TO service_role;

DROP TRIGGER IF EXISTS billing_subscriptions_start_immutable ON public.billing_subscriptions;
CREATE TRIGGER billing_subscriptions_start_immutable
  BEFORE INSERT OR UPDATE ON public.billing_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.preserve_billing_subscription_start();

-- 2. Refunded/disputed subscription regrant guard on billing_subscriptions
CREATE OR REPLACE FUNCTION public.prevent_refunded_billing_subscription_regrant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.provider_subscription_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.payments p
     WHERE p.provider = NEW.provider
       AND p.livemode = NEW.livemode
       AND p.provider_subscription_id = NEW.provider_subscription_id
       AND (p.status IN ('partially_refunded', 'refunded', 'disputed') OR p.refunded_amount_cents > 0)
  ) THEN
    NEW.status := 'canceled';
    NEW.cancel_at_period_end := false;
    NEW.cancel_at := NULL;
    NEW.current_period_end := NULL;
    NEW.canceled_at := COALESCE(NEW.canceled_at, now());
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.prevent_refunded_billing_subscription_regrant() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_refunded_billing_subscription_regrant() TO service_role;

DROP TRIGGER IF EXISTS prevent_refunded_billing_subscription_regrant ON public.billing_subscriptions;
CREATE TRIGGER prevent_refunded_billing_subscription_regrant
  BEFORE INSERT OR UPDATE ON public.billing_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_refunded_billing_subscription_regrant();

-- 3. Cumulative refund-facts preservation and set-once Menu Pass purchase context on payments
CREATE OR REPLACE FUNCTION public.preserve_payment_refund_and_context_facts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Preserve set-once paid_at and Menu Pass subscription context
    IF OLD.paid_at IS NOT NULL THEN
      NEW.paid_at := OLD.paid_at;
    END IF;
    IF OLD.had_active_subscription_at_purchase IS NOT NULL THEN
      NEW.had_active_subscription_at_purchase := OLD.had_active_subscription_at_purchase;
    END IF;
    -- Preserve monotonic cumulative refunded_amount_cents and latest refunded_at
    NEW.refunded_amount_cents := GREATEST(COALESCE(OLD.refunded_amount_cents, 0), COALESCE(NEW.refunded_amount_cents, 0));
    NEW.refunded_at := GREATEST(OLD.refunded_at, NEW.refunded_at);
    IF OLD.refund_id IS NOT NULL AND NEW.refund_id IS NULL THEN
      NEW.refund_id := OLD.refund_id;
    END IF;
    IF OLD.refund_reason IS NOT NULL AND NEW.refund_reason IS NULL THEN
      NEW.refund_reason := OLD.refund_reason;
    END IF;
  END IF;

  -- Stamp paid_at and Menu Pass subscription context when first becoming paid
  IF NEW.status = 'paid' AND NEW.paid_at IS NULL THEN
    NEW.paid_at := now();
  END IF;
  IF NEW.kind = 'menu_pass' AND NEW.status = 'paid' AND NEW.had_active_subscription_at_purchase IS NULL THEN
    NEW.had_active_subscription_at_purchase := EXISTS (
      SELECT 1 FROM public.entitlements e
       WHERE e.user_id = NEW.user_id
         AND e.type = 'subscription'
         AND e.status = 'active'
         AND e.tier IN ('home_chef', 'pro_host')
         AND (e.ends_at IS NULL OR e.ends_at > now())
    );
  END IF;

  IF NEW.refunded_amount_cents IS NOT NULL AND (
    NEW.refunded_amount_cents < 0 OR NEW.refunded_amount_cents > NEW.amount_cents
  ) THEN
    RAISE EXCEPTION 'invalid_refunded_amount' USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.preserve_payment_refund_and_context_facts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preserve_payment_refund_and_context_facts() TO service_role;

DROP TRIGGER IF EXISTS preserve_payment_refund_and_context_facts ON public.payments;
CREATE TRIGGER preserve_payment_refund_and_context_facts
  BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.preserve_payment_refund_and_context_facts();

-- 4a. Payment ledger retention (forbid hard DELETE of paid, partially_refunded, refunded, or disputed rows)
CREATE OR REPLACE FUNCTION public.prevent_paid_or_refunded_payment_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status IN ('paid', 'partially_refunded', 'refunded', 'disputed') OR COALESCE(OLD.refunded_amount_cents, 0) > 0 THEN
    RAISE EXCEPTION 'payment_ledger_row_retained' USING ERRCODE = '55000';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.prevent_paid_or_refunded_payment_delete() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_paid_or_refunded_payment_delete() TO service_role;

DROP TRIGGER IF EXISTS prevent_paid_or_refunded_payment_delete ON public.payments;
CREATE TRIGGER prevent_paid_or_refunded_payment_delete
  BEFORE DELETE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_paid_or_refunded_payment_delete();

-- 4b. Shorten deleted-menu retention deadline when a Menu Pass payment is refunded or disputed
CREATE OR REPLACE FUNCTION public.shorten_deleted_menu_retention_on_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.kind = 'menu_pass'
     AND NEW.status IN ('refunded', 'disputed')
     AND NEW.status IS DISTINCT FROM OLD.status
     AND NEW.menu_id IS NOT NULL THEN
    UPDATE public.saved_menus m
       SET purge_at = LEAST(m.purge_at, m.deleted_at + interval '7 days')
     WHERE m.id = NEW.menu_id
       AND m.status = 'deleted'
       AND m.deleted_at IS NOT NULL
       AND m.purge_at > m.deleted_at + interval '7 days'
       AND NOT EXISTS (
         SELECT 1 FROM public.payments p
          WHERE p.menu_id = m.id
            AND p.kind = 'menu_pass'
            AND p.status = 'paid'
       );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.shorten_deleted_menu_retention_on_payment() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.shorten_deleted_menu_retention_on_payment() TO service_role;

DROP TRIGGER IF EXISTS payment_refund_menu_retention ON public.payments;
CREATE TRIGGER payment_refund_menu_retention
  AFTER UPDATE OF status ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.shorten_deleted_menu_retention_on_payment();

-- 5. Revoked-entitlement guard (rows revoked for refund, dispute, or chargeback can never return to active)
CREATE OR REPLACE FUNCTION public.guard_revoked_entitlement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'revoked' THEN
    IF NEW.revoked_at IS NULL THEN
      NEW.revoked_at := OLD.revoked_at;
    END IF;
    IF NEW.revoked_reason IS NULL THEN
      NEW.revoked_reason := OLD.revoked_reason;
    END IF;
    IF COALESCE(OLD.revoked_reason, '') IN ('refund', 'refunded', 'dispute', 'disputed', 'chargeback')
       AND NEW.status = 'active' THEN
      RAISE EXCEPTION 'revoked_entitlement_cannot_reactivate' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF NEW.status = 'revoked' AND NEW.revoked_at IS NULL THEN
    NEW.revoked_at := now();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_revoked_entitlement() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_revoked_entitlement() TO service_role;

DROP TRIGGER IF EXISTS guard_revoked_entitlement ON public.entitlements;
CREATE TRIGGER guard_revoked_entitlement
  BEFORE INSERT OR UPDATE ON public.entitlements
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_revoked_entitlement();
