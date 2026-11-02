-- Future-write safeguards only; no existing records are changed.
-- Serialize refund inserts against status upserts on the existing owner row.
CREATE OR REPLACE FUNCTION public.guard_subscription_refund_write()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM 1 FROM public.subscriptions WHERE user_id = NEW.user_id FOR UPDATE;
  ELSE
    IF NEW.user_id <> OLD.user_id OR NEW.stripe_subscription_id <> OLD.stripe_subscription_id OR NEW.charge_id <> OLD.charge_id THEN
      RAISE EXCEPTION 'refund_identity_immutable';
    END IF;
    IF NEW.amount_refunded_cents <= OLD.amount_refunded_cents THEN
      NEW.amount_refunded_cents := OLD.amount_refunded_cents;
      NEW.refund_id := OLD.refund_id;
      NEW.refunded_at := OLD.refunded_at;
      NEW.amount_paid_cents := OLD.amount_paid_cents;
      NEW.tier := COALESCE(OLD.tier, NEW.tier);
      NEW.billing_cycle := COALESCE(OLD.billing_cycle, NEW.billing_cycle);
      NEW.receipt_url := COALESCE(OLD.receipt_url, NEW.receipt_url);
    END IF;
    IF OLD.stripe_cancel_status = 'canceled' THEN
      NEW.stripe_cancel_status := 'canceled';
      NEW.stripe_cancel_error := NULL;
      NEW.stripe_canceled_at := OLD.stripe_canceled_at;
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_subscription_refund_write() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_subscription_refund_write() TO service_role;
CREATE TRIGGER guard_subscription_refund_write BEFORE INSERT OR UPDATE ON public.subscription_refunds FOR EACH ROW EXECUTE FUNCTION public.guard_subscription_refund_write();

CREATE OR REPLACE FUNCTION public.end_access_on_refund_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE public.subscriptions SET tier = 'free', status = 'canceled', billing_cycle = NULL,
    cancel_at_period_end = false, cancel_at = NULL, canceled_at = now(), current_period_end = NULL, updated_at = now()
  WHERE user_id = NEW.user_id AND stripe_subscription_id = NEW.stripe_subscription_id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.end_access_on_refund_insert() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.end_access_on_refund_insert() TO service_role;
CREATE TRIGGER end_access_on_refund_insert AFTER INSERT ON public.subscription_refunds FOR EACH ROW EXECUTE FUNCTION public.end_access_on_refund_insert();

CREATE OR REPLACE FUNCTION public.prevent_refunded_subscription_regrant()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.stripe_subscription_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.subscription_refunds WHERE stripe_subscription_id = NEW.stripe_subscription_id AND user_id = NEW.user_id
  ) THEN
    NEW.tier := 'free'; NEW.status := 'canceled'; NEW.billing_cycle := NULL;
    NEW.cancel_at_period_end := false; NEW.cancel_at := NULL; NEW.current_period_end := NULL;
    NEW.canceled_at := COALESCE(NEW.canceled_at, now());
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.prevent_refunded_subscription_regrant() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_refunded_subscription_regrant() TO service_role;
CREATE TRIGGER prevent_refunded_subscription_regrant BEFORE INSERT OR UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.prevent_refunded_subscription_regrant();