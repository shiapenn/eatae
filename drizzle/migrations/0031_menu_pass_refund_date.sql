ALTER TABLE public.menu_purchases ADD COLUMN IF NOT EXISTS refunded_at timestamptz;
COMMENT ON COLUMN public.menu_purchases.refunded_at IS 'Latest explicit refund timestamp from signed charge.refunded events; NULL for legacy records without a known timestamp. No historical backfill.';

CREATE OR REPLACE FUNCTION public.preserve_menu_pass_refund_facts()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.refunded_amount_cents := GREATEST(OLD.refunded_amount_cents, NEW.refunded_amount_cents);
    NEW.refunded_at := GREATEST(OLD.refunded_at, NEW.refunded_at);
  END IF;
  IF NEW.refunded_amount_cents IS NOT NULL AND
     (NEW.refunded_amount_cents < 0 OR NEW.refunded_amount_cents > NEW.amount_cents) THEN
    RAISE EXCEPTION 'invalid_refunded_amount' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.preserve_menu_pass_refund_facts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preserve_menu_pass_refund_facts() TO service_role;
CREATE TRIGGER preserve_menu_pass_refund_facts
BEFORE INSERT OR UPDATE OF refunded_amount_cents, refunded_at ON public.menu_purchases
FOR EACH ROW EXECUTE FUNCTION public.preserve_menu_pass_refund_facts();