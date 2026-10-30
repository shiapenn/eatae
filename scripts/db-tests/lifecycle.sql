-- ## Modification Guide
-- Disposable CI Postgres only: exact SQLSTATE/message assertions against replayed
-- production functions. Fixtures and all mutations are rolled back, never hosted.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
GRANT USAGE ON SCHEMA t TO PUBLIC;
CREATE FUNCTION t.ok(cond boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %',label; END IF; RAISE NOTICE 'PASS: %',label; END $$;
CREATE FUNCTION t.error(statement text,code text,message text,label text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE actual_code text; actual_message text;
BEGIN
 BEGIN EXECUTE statement;
 EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS actual_code=RETURNED_SQLSTATE,actual_message=MESSAGE_TEXT;
  IF actual_code=code AND position(message IN actual_message)>0 THEN RAISE NOTICE 'PASS: % (%)',label,actual_message; RETURN; END IF;
  RAISE EXCEPTION 'FAIL: % expected %/% got %/%',label,code,message,actual_code,actual_message;
 END;
 RAISE EXCEPTION 'FAIL: % (no error)',label;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;
\set owner '''a9000000-0000-4000-8000-000000000001'''
\set other '''a9000000-0000-4000-8000-000000000002'''
\set unpaid '''b9000000-0000-4000-8000-000000000001'''
\set paid '''b9000000-0000-4000-8000-000000000002'''
\set expired '''b9000000-0000-4000-8000-000000000003'''
\set pending '''b9000000-0000-4000-8000-000000000004'''
\set unexpired '''b9000000-0000-4000-8000-000000000005'''
\set boundary '''b9000000-0000-4000-8000-000000000006'''
\set oldpending '''b9000000-0000-4000-8000-000000000007'''
INSERT INTO auth.users(id,email) VALUES (:owner,'lifecycle-owner@example.test'),(:other,'lifecycle-other@example.test');
INSERT INTO saved_menus(id,user_id,menu_name,carte_blanche_phrase,dining_date,diners,location,budget,currency,menu_data,input_data,status,is_shared)
 SELECT id::uuid,:owner,'Lifecycle fixture','Lifecycle fixture',current_date,2,'Shanghai',50,'CNY',
 '{"carteBlanche":{"phrase":"fixture"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb,'{}'::jsonb,'saved',true
 FROM unnest(ARRAY[:unpaid,:paid,:expired,:pending,:unexpired,:boundary,:oldpending]) id;
INSERT INTO menu_purchases(user_id,menu_id,provider_session_id,status,menu_title_snapshot,created_at) VALUES
 (:owner,:paid,'lifecycle-paid','paid','Paid title',now()),
 (:owner,:expired,'lifecycle-expired','paid','Preserved expired title',now()),
 (:owner,:pending,'lifecycle-pending','pending','Pending title',now()-interval '47 hours'),
 (:owner,:boundary,'lifecycle-boundary','pending','Boundary title',now()-interval '48 hours'),
 (:owner,:oldpending,'lifecycle-oldpending','pending','Old pending title',now()-interval '48 hours 1 second');
INSERT INTO menu_recipes(menu_id,dish_index,recipe) VALUES (:expired,0,'{"ingredients":["fixture"],"steps":["fixture"]}');
SELECT weekly_menus AS weekly_before,weekly_pdfs AS pdf_before FROM usage_counters WHERE user_id=:owner \gset
SELECT t.ok((SELECT total_saved_menus=7 FROM usage_counters WHERE user_id=:owner),'ix counter starts at seven saved fixtures');
SELECT t.ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='menu_lifecycle_guard()'::regprocedure),'guard remains invoker, not SECURITY DEFINER');
SELECT t.ok((SELECT array_agg(tgname ORDER BY tgname) FROM pg_trigger WHERE tgrelid='saved_menus'::regclass AND NOT tgisinternal AND (tgtype & 2)=2 AND (tgtype & 16)=16)=ARRAY['enforce_saved_menu_limit_trg','menu_lifecycle_guard','menu_provenance_immutable','overview_recipe_boundary','update_saved_menus_updated_at']::name[],'guard runs between limit and provenance triggers');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','',true);
SELECT set_config('request.jwt.claims',jsonb_build_object('sub',:owner,'role','authenticated')::text,true);
SELECT t.ok(auth.uid()=:owner::uuid,'request.jwt.claims selects only the synthetic owner');
UPDATE saved_menus SET status='deleted' WHERE id=:unpaid;
SELECT t.ok((SELECT deleted_at=now() AND purge_at=now()+interval '7 days' AND NOT is_shared FROM saved_menus WHERE id=:unpaid),'i unpaid soft delete uses exact seven days and disables sharing');
SELECT t.ok((SELECT total_saved_menus=6 FROM usage_counters WHERE user_id=:owner),'ix counter decrements after unpaid delete');
UPDATE saved_menus SET status='deleted' WHERE id=:paid;
SELECT t.ok((SELECT deleted_at=now() AND purge_at=now()+interval '30 days' AND NOT is_shared FROM saved_menus WHERE id=:paid),'ii paid soft delete uses exact thirty days and disables sharing');
SELECT t.ok((SELECT total_saved_menus=5 FROM usage_counters WHERE user_id=:owner),'ix counter decrements after paid delete');
SELECT t.error(format('UPDATE saved_menus SET status=''saved'' WHERE id=%L',:paid),'42501','restore_requires_rpc','iii direct deleted to saved is rejected');
SELECT t.error(format('UPDATE saved_menus SET menu_name=''renamed'' WHERE id=%L',:paid),'42501','deleted_menu_cannot_be_renamed','deleted menus cannot be renamed');
SELECT t.error(format('SELECT restore_saved_menu(%L)',:unpaid),'42501','restore_not_paid','iv unpaid owner cannot restore');
SELECT t.error(format('SELECT set_menu_shared(%L)',:paid),'42501','menu_not_found','vi sharing a deleted menu fails');
SELECT t.error(format('DELETE FROM saved_menus WHERE id=%L',:paid),'42501','permission denied for table saved_menus','vii client DELETE rejected at grant boundary');
SELECT t.error('SELECT * FROM purge_deleted_menus()','42501','permission denied for function purge_deleted_menus','client cannot invoke purge');
SELECT restore_saved_menu(:paid) AS restored \gset
SELECT t.ok(:'restored'::jsonb->>'state'='restored' AND :'restored'::jsonb->>'id'=:paid,'iv paid unexpired owner restore succeeds and returns id');
SELECT t.ok((SELECT status='saved' AND deleted_at IS NULL AND purge_at IS NULL AND NOT is_shared FROM saved_menus WHERE id=:paid),'iv restore clears lifecycle timestamps without re-sharing');
SELECT t.ok((SELECT total_saved_menus=6 FROM usage_counters WHERE user_id=:owner),'ix restore increments saved counter');
SELECT t.ok(restore_saved_menu(:paid)->>'state'='already_saved','repeat restore is idempotent');
SELECT t.error(format('UPDATE saved_menus SET status=''saved'' WHERE id=%L',:unpaid),'42501','restore_requires_rpc','restore clears its flag so a later direct update is rejected');
UPDATE saved_menus SET status='deleted' WHERE id IN (:expired,:pending,:unexpired,:boundary,:oldpending);
RESET ROLE;
UPDATE saved_menus SET purge_at=now() WHERE id IN (:expired,:pending,:boundary,:oldpending);
SELECT t.ok((SELECT total_saved_menus=1 FROM usage_counters WHERE user_id=:owner),'ix all subsequent deletes leave exactly one saved menu');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims',jsonb_build_object('sub',:owner,'role','authenticated')::text,true);
SELECT t.error(format('SELECT restore_saved_menu(%L)',:expired),'42501','restore_expired','iv paid restore fails at exact expiry boundary');
SELECT set_config('request.jwt.claims',jsonb_build_object('sub',:other,'role','authenticated')::text,true);
SELECT t.error(format('SELECT restore_saved_menu(%L)',:expired),'42501','menu_not_found','iv non-owner gets menu_not_found');
SELECT t.error('SELECT restore_saved_menu(''b9000000-0000-4000-8000-000000000099'')','42501','menu_not_found','missing id has the identical owner-safe error');
SELECT set_config('request.jwt.claims','{}',true);
SELECT t.error(format('SELECT restore_saved_menu(%L)',:paid),'42501','authentication_required','null auth.uid is rejected');
RESET ROLE;

-- v Source legacy 20260211031724 specifies ten. Current replay returns -1
-- (storage caps retired); test restore at that historical boundary without
-- changing the actual limit function or permissions.
\set free_limit 10
SELECT t.ok((SELECT saved_menu_limit=-1 FROM get_tier_limits('free')),'v current saved-menu limit is unlimited; historical free boundary is ten');
INSERT INTO saved_menus(user_id,menu_name,carte_blanche_phrase,dining_date,diners,location,budget,currency,menu_data,input_data,status,is_shared)
 SELECT :owner,'Limit fixture','Limit fixture',current_date,2,'Shanghai',50,'CNY','{"dishes":[]}'::jsonb,'{}'::jsonb,'saved',false
 FROM generate_series(1,:free_limit::integer-1);
UPDATE saved_menus SET status='deleted' WHERE id=:paid;
INSERT INTO saved_menus(user_id,menu_name,carte_blanche_phrase,dining_date,diners,location,budget,currency,menu_data,input_data,status,is_shared)
 VALUES (:owner,'Limit replacement','Limit replacement',current_date,2,'Shanghai',50,'CNY','{"dishes":[]}','{}','saved',false);
SELECT t.ok((SELECT count(*)=:free_limit::integer FROM saved_menus WHERE user_id=:owner AND status='saved'),'v owner is actually at the free saved-menu reference limit');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims',jsonb_build_object('sub',:owner,'role','authenticated')::text,true);
SELECT t.ok(restore_saved_menu(:paid)->>'state'='restored','v paid restore succeeds at free saved-menu limit');
SELECT t.ok((SELECT total_saved_menus=:free_limit::integer+1 FROM usage_counters WHERE user_id=:owner),'ix counter recounts restored menu above reference limit');
RESET ROLE;
SET ROLE anon;
SELECT set_config('request.jwt.claims','{}',true);
SELECT t.error(format('SELECT restore_saved_menu(%L)',:paid),'42501','permission denied for function restore_saved_menu','anonymous cannot invoke restore');
SELECT t.error('SELECT * FROM purge_deleted_menus()','42501','permission denied for function purge_deleted_menus','anonymous cannot invoke purge');
SELECT t.error('DELETE FROM saved_menus','42501','permission denied for table saved_menus','anonymous cannot physically delete menus');
RESET ROLE;
SELECT t.ok(has_table_privilege('service_role','saved_menus','DELETE') AND has_table_privilege('service_role','menu_purchases','DELETE'),'service-role deletion grants are unaffected');
SELECT t.ok(NOT has_table_privilege('authenticated','menu_purchases','DELETE') AND NOT has_table_privilege('anon','menu_purchases','DELETE'),'client purchase DELETE remains revoked');
SET ROLE service_role;
SELECT * FROM purge_deleted_menus() \gset purged_
SELECT t.ok(:purged_purged_count::bigint=2 AND :'purged_ids'::uuid[] @> ARRAY[:expired::uuid,:oldpending::uuid] AND cardinality(:'purged_ids'::uuid[])=2,'viii service purge removes exactly expired paid and old-pending fixtures');
SELECT t.ok(NOT EXISTS(SELECT 1 FROM saved_menus WHERE id IN (:expired,:oldpending)),'viii expired eligible menus physically removed');
SELECT t.ok((SELECT count(*)=4 FROM saved_menus WHERE id IN (:pending,:boundary,:unexpired,:unpaid)),'viii unexpired and recent/exact-48h pending menus survive');
SELECT t.ok((SELECT menu_id IS NULL AND status='paid' AND menu_title_snapshot='Preserved expired title' FROM menu_purchases WHERE provider_session_id='lifecycle-expired'),'viii paid purchase survives purge with null FK and unchanged title snapshot');
SELECT t.ok((SELECT menu_id IS NULL AND menu_title_snapshot='Old pending title' FROM menu_purchases WHERE provider_session_id='lifecycle-oldpending'),'viii old pending purchase also keeps title snapshot');
SELECT t.ok(NOT EXISTS(SELECT 1 FROM menu_recipes WHERE menu_id=:expired),'protected recipes cascade only for purged menu');
SELECT t.ok((SELECT total_saved_menus=:free_limit::integer+1 FROM usage_counters WHERE user_id=:owner) AND (SELECT count(*)=:free_limit::integer+1 FROM saved_menus WHERE user_id=:owner AND status='saved'),'ix purge does not alter saved-menu count');
SELECT t.ok((SELECT weekly_menus=:weekly_before::integer AND weekly_pdfs=:pdf_before::integer FROM usage_counters WHERE user_id=:owner),'delete restore purge never touch generation or export quota');
SELECT t.ok((SELECT status='paid' AND menu_id=:paid::uuid AND menu_title_snapshot='Paid title' FROM menu_purchases WHERE provider_session_id='lifecycle-paid'),'restore never modifies the original paid purchase');
SELECT t.ok((SELECT purged_count=0 AND cardinality(ids)=0 FROM purge_deleted_menus()),'second disposable purge is idempotent');
RESET ROLE;
ROLLBACK;