-- phase10-v1: future-only payment expiry and deleted-menu retention; no backfill or schedule.
CREATE OR REPLACE FUNCTION public.expire_stale_pending_purchases()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE affected integer;
BEGIN
 WITH stale AS (
  SELECT id FROM public.menu_purchases
  WHERE status='pending' AND created_at<now()-interval '48 hours'
  ORDER BY created_at,id LIMIT 1000 FOR UPDATE SKIP LOCKED
 ), expired AS (
  UPDATE public.menu_purchases p SET status='failed',updated_at=now()
  FROM stale WHERE p.id=stale.id AND p.status='pending' RETURNING p.id
 ) SELECT count(*)::integer INTO affected FROM expired;
 RETURN affected;
END $function$;
REVOKE ALL ON FUNCTION public.expire_stale_pending_purchases() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_pending_purchases() TO service_role,postgres;
COMMENT ON FUNCTION public.expire_stale_pending_purchases() IS 'phase10-v1: service-only batches of at most 1000 pending purchases older than 48 hours; expiry does not prevent verified late payment fulfillment; intentionally not scheduled.';

CREATE OR REPLACE FUNCTION public.shorten_deleted_menu_retention()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.status IN ('refunded','disputed') AND NEW.status IS DISTINCT FROM OLD.status AND NEW.menu_id IS NOT NULL THEN
  UPDATE public.saved_menus m
  SET purge_at=LEAST(m.purge_at,m.deleted_at+interval '7 days')
  WHERE m.id=NEW.menu_id AND m.status='deleted' AND m.deleted_at IS NOT NULL
   AND m.purge_at>m.deleted_at+interval '7 days'
   AND NOT EXISTS(SELECT 1 FROM public.menu_purchases p WHERE p.menu_id=m.id AND p.status='paid');
 END IF;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.shorten_deleted_menu_retention() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.shorten_deleted_menu_retention() TO service_role,postgres;
CREATE TRIGGER purchase_refund_retention AFTER UPDATE OF status ON public.menu_purchases
FOR EACH ROW EXECUTE FUNCTION public.shorten_deleted_menu_retention();
COMMENT ON FUNCTION public.shorten_deleted_menu_retention() IS 'phase10-v1: refund/dispute shortens only already-deleted menus to their original seven-day unpaid retention deadline, never extends an earlier deadline, and preserves another paid purchase.';