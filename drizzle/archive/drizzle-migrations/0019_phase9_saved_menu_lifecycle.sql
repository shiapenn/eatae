-- Logical migration 0023: backend soft-delete, paid restoration and unscheduled purge.
-- Does not apply legacy 0018 phase4 / 0019 phase5 / 0020 / 0021.
ALTER TABLE public.saved_menus ADD COLUMN deleted_at timestamptz, ADD COLUMN purge_at timestamptz;
ALTER TABLE public.saved_menus ADD CONSTRAINT saved_menus_lifecycle_timestamps CHECK (status='deleted' OR (deleted_at IS NULL AND purge_at IS NULL)) NOT VALID;
CREATE INDEX saved_menus_deleted_purge_at_idx ON public.saved_menus(purge_at) WHERE status='deleted';

CREATE OR REPLACE FUNCTION public.enforce_saved_menu_limit()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$ BEGIN IF current_setting('eatae.restoring',true)='on' THEN RETURN NEW; END IF; RETURN NEW; END $function$;

CREATE OR REPLACE FUNCTION public.menu_lifecycle_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
 IF OLD.status='saved' AND NEW.status='deleted' THEN
  NEW.deleted_at:=now();
  NEW.is_shared:=false;
  NEW.purge_at:=now()+CASE WHEN EXISTS(SELECT 1 FROM public.menu_purchases WHERE menu_id=NEW.id AND status='paid') THEN interval '30 days' ELSE interval '7 days' END;
 END IF;
 IF OLD.status='deleted' AND NEW.status='saved' THEN
  IF current_setting('eatae.restoring',true) IS DISTINCT FROM 'on' THEN RAISE EXCEPTION 'restore_requires_rpc' USING ERRCODE='42501'; END IF;
  NEW.deleted_at:=NULL;
  NEW.purge_at:=NULL;
  NEW.is_shared:=false;
 END IF;
 IF NEW.status='deleted' THEN
  NEW.is_shared:=false;
  IF NEW.menu_name IS DISTINCT FROM OLD.menu_name THEN RAISE EXCEPTION 'deleted_menu_cannot_be_renamed' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $function$;
CREATE TRIGGER menu_lifecycle_guard BEFORE UPDATE ON public.saved_menus FOR EACH ROW EXECUTE FUNCTION public.menu_lifecycle_guard();

-- Trigger forces sharing off on these authorized existing-deleted-row updates.
UPDATE public.saved_menus m SET deleted_at=m.updated_at,
 purge_at=CASE WHEN EXISTS(SELECT 1 FROM public.menu_purchases mp WHERE mp.menu_id=m.id AND mp.status='paid') THEN m.updated_at+interval '30 days' ELSE now()+interval '7 days' END
WHERE m.status='deleted';
ALTER TABLE public.saved_menus VALIDATE CONSTRAINT saved_menus_lifecycle_timestamps;

CREATE OR REPLACE FUNCTION public.restore_saved_menu(p_menu uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE m public.saved_menus;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM public.saved_menus WHERE id=p_menu AND user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'menu_not_found' USING ERRCODE='42501'; END IF;
 IF m.status='saved' THEN RETURN jsonb_build_object('state','already_saved'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.menu_purchases WHERE menu_id=m.id AND user_id=auth.uid() AND status='paid') THEN RAISE EXCEPTION 'restore_not_paid' USING ERRCODE='42501'; END IF;
 IF (m.purge_at>now()) IS NOT TRUE THEN RAISE EXCEPTION 'restore_expired' USING ERRCODE='42501'; END IF;
 PERFORM set_config('eatae.restoring','on',true);
 UPDATE public.saved_menus SET status='saved' WHERE id=m.id AND user_id=auth.uid();
 PERFORM set_config('eatae.restoring','off',true);
 RETURN jsonb_build_object('state','restored','id',m.id);
END $function$;
REVOKE ALL ON FUNCTION public.restore_saved_menu(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.restore_saved_menu(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_menu_shared(p_menu uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 UPDATE public.saved_menus SET is_shared=true WHERE id=p_menu AND user_id=auth.uid() AND status<>'deleted';
 IF NOT FOUND THEN RAISE EXCEPTION 'menu_not_found' USING ERRCODE='42501'; END IF;
 RETURN true;
END $function$;

REVOKE DELETE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN ON public.saved_menus FROM anon,authenticated;
DROP POLICY "Users can delete their own menus" ON public.saved_menus;
REVOKE DELETE ON public.menu_purchases FROM anon,authenticated;

CREATE OR REPLACE FUNCTION public.purge_deleted_menus()
RETURNS TABLE(purged_count bigint,ids uuid[]) LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
 WITH purged AS (
  DELETE FROM public.saved_menus m WHERE m.status='deleted' AND m.purge_at<=now()
  AND NOT EXISTS(SELECT 1 FROM public.menu_purchases mp WHERE mp.menu_id=m.id AND mp.status='pending' AND mp.created_at>=now()-interval '48 hours')
  RETURNING m.id
 ) SELECT count(*),COALESCE(array_agg(id),'{}'::uuid[]) FROM purged;
$function$;
REVOKE ALL ON FUNCTION public.purge_deleted_menus() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.purge_deleted_menus() TO service_role,postgres;
COMMENT ON FUNCTION public.purge_deleted_menus() IS 'phase9-restore-v1: service-only expired-menu purge; intentionally NOT scheduled.';