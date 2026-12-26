CREATE FUNCTION public.validate_menu_event_metadata() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE pair record;
BEGIN
 IF jsonb_typeof(NEW.props)<>'object' OR pg_column_size(NEW.props)>8192 THEN RAISE EXCEPTION 'invalid_event_props'; END IF;
 FOR pair IN SELECT * FROM jsonb_each(NEW.props) LOOP
  IF jsonb_typeof(pair.value) NOT IN ('string','number','null','boolean') THEN RAISE EXCEPTION 'event_props_must_be_scalar'; END IF;
  IF jsonb_typeof(pair.value)='string' AND length(pair.value#>>'{}')>256 THEN RAISE EXCEPTION 'event_prop_too_long'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER menu_events_metadata_validation BEFORE INSERT ON public.menu_events FOR EACH ROW EXECUTE FUNCTION public.validate_menu_event_metadata();
REVOKE ALL ON FUNCTION public.validate_menu_event_metadata() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.reject_menu_event_update() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN RAISE EXCEPTION 'events_are_append_only' USING ERRCODE='42501'; END $$;
CREATE TRIGGER menu_events_no_update BEFORE UPDATE ON public.menu_events FOR EACH ROW EXECUTE FUNCTION public.reject_menu_event_update();
REVOKE ALL ON FUNCTION public.reject_menu_event_update() FROM PUBLIC,anon,authenticated;
COMMENT ON TABLE public.menu_events IS 'Append-only: no client inserts or updates. Service deletion reserved for retention/privacy maintenance; consent and retention scheduler ship before launch.';