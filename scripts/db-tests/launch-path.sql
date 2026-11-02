-- Launch-path database matrix: personas × (missing rows, limits, generation, refund,
-- same-ID retry, expiry, weekly limit, anonymous rejection, share, clone caps, export
-- quota, grants) against the REAL replayed function definitions.
--
-- ## Modification Guide
-- Runs inside one transaction that is rolled back. Add checks with t.ok(condition, label);
-- expected errors use t.raises(sql, label). Roles: SET ROLE authenticated|anon|service_role,
-- and request.jwt.claim.sub carries the signed-in user exactly as the hosted API does.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
GRANT USAGE ON SCHEMA t TO PUBLIC;
CREATE FUNCTION t.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END $$;
CREATE FUNCTION t.raises(statement text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'PASS: % (%)', label, SQLERRM; RETURN; END;
 RAISE EXCEPTION 'FAIL: % (no error)', label;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;

-- Personas
\set new          '''a0000000-0000-4000-8000-000000000001'''
\set free_used    '''a0000000-0000-4000-8000-000000000002'''
\set weekly_limit '''a0000000-0000-4000-8000-000000000003'''
\set active_sub   '''a0000000-0000-4000-8000-000000000004'''
\set canceled_sub '''a0000000-0000-4000-8000-000000000005'''
\set admin        '''a0000000-0000-4000-8000-000000000006'''
\set other        '''a0000000-0000-4000-8000-000000000007'''
\set r1 '''b0000000-0000-4000-8000-000000000001'''
\set r2 '''b0000000-0000-4000-8000-000000000002'''
\set r3 '''b0000000-0000-4000-8000-000000000003'''
\set r4 '''b0000000-0000-4000-8000-000000000004'''
\set r5 '''b0000000-0000-4000-8000-000000000005'''
\set h1 '''1111111111111111111111111111111111111111111111111111111111111111'''
\set h2 '''2222222222222222222222222222222222222222222222222222222222222222'''
\set input '''{"date":"2026-11-01","persons":2,"location":"Shanghai","budget":50,"currency":"CNY","language":"en","specialIngredient":"PRIVATE_NOTE"}'''
\set overview '''{"carteBlanche":{"phrase":"P","symbol":"S"},"manifesto":["m"],"dishes":[{"name":"d"}],"totalCost":5}'''
\set recipes '''[{"dish_index":0,"recipe":{"ingredients":["a"],"steps":["b"]}}]'''

INSERT INTO auth.users(id,email) SELECT v::uuid, 'persona'||right(v,1)||'@example.test' FROM unnest(ARRAY[:new,:free_used,:weekly_limit,:active_sub,:canceled_sub,:admin,:other]) v;
SELECT t.ok((SELECT count(*) FROM profiles WHERE user_id IN (:new,:other))=2
  AND (SELECT count(*) FROM subscriptions WHERE user_id IN (:new,:other) AND tier='free')=2
  AND (SELECT count(*) FROM usage_counters WHERE user_id IN (:new,:other))=2, 'signup creates profile, free plan and usage rows');

-- Persona state. "new" has NO rows at all (simulates a pre-trigger or partially failed signup).
DELETE FROM profiles WHERE user_id=:new; DELETE FROM subscriptions WHERE user_id=:new; DELETE FROM usage_counters WHERE user_id=:new;
UPDATE usage_counters SET weekly_menus=2, week_start_date=date_trunc('week',now() AT TIME ZONE 'UTC')::date WHERE user_id=:free_used;
UPDATE usage_counters SET weekly_menus=5, week_start_date=date_trunc('week',now() AT TIME ZONE 'UTC')::date WHERE user_id=:weekly_limit;
UPDATE subscriptions SET tier='home_chef', status='active' WHERE user_id=:active_sub;
UPDATE subscriptions SET tier='home_chef', status='canceled' WHERE user_id=:canceled_sub;
INSERT INTO user_roles(user_id,role) VALUES (:admin,'admin');

-- Limits per persona, as each signed-in user.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :new, true);
SELECT t.ok((SELECT weekly_menu_limit FROM get_effective_limits())=5, 'new account without rows resolves to free limits');
SELECT ensure_account_rows(); SELECT ensure_account_rows();
SELECT set_config('request.jwt.claim.sub', :active_sub, true);
SELECT t.ok((SELECT weekly_menu_limit FROM get_effective_limits())=20, 'active subscriber gets subscriber limits');
SELECT set_config('request.jwt.claim.sub', :canceled_sub, true);
SELECT t.ok((SELECT weekly_menu_limit FROM get_effective_limits())=5, 'canceled subscriber is free immediately');
SELECT set_config('request.jwt.claim.sub', :admin, true);
SELECT t.ok((SELECT weekly_menu_limit FROM get_effective_limits())=5, 'admin role grants no entitlement override');
-- Grants: service-only functions are not callable by signed-in users.
SELECT t.raises(format('SELECT begin_generation_request(%L,%L,%L,%L)', :admin, :r5, :h1, '{}'), 'signed-in user cannot claim generation directly');
SELECT t.raises(format('SELECT refund_generation_quota(%L,%L)', :admin, :r5), 'signed-in user cannot refund quota');
SELECT t.raises(format('SELECT ensure_account_rows_for(%L)', :other), 'signed-in user cannot create rows for someone else');
SELECT t.raises(format('SELECT consume_usage_quota_for(%L,%L)', 'menu', :other), 'signed-in user cannot consume another user''s quota');
SELECT t.raises('SELECT count(*) FROM menu_recipes', 'signed-in user (even admin) cannot read protected recipes');
RESET ROLE;
SELECT t.ok((SELECT count(*) FROM profiles WHERE user_id=:new)=1 AND (SELECT count(*) FROM usage_counters WHERE user_id=:new)=1
  AND (SELECT tier::text FROM subscriptions WHERE user_id=:new)='free', 'ensure_account_rows lazily creates free defaults, idempotently');

SET ROLE anon;
SELECT t.raises('SELECT ensure_account_rows()', 'anonymous visitor cannot create account rows');
SELECT t.raises(format('SELECT clone_shared_menu(%L)', :r1), 'anonymous visitor cannot clone');
RESET ROLE;

-- Generation lifecycle as the service, for a user whose rows are missing again.
DELETE FROM usage_counters WHERE user_id=:new; DELETE FROM subscriptions WHERE user_id=:new;
SET ROLE service_role;
SELECT t.raises(format('SELECT begin_generation_request(NULL,%L,%L,%L)', :r1, :h1, '{}'), 'anonymous generation is rejected');
SELECT begin_generation_request(:new,:r1,:h1,'{}')->>'state' AS st \gset
SELECT t.ok(:'st'='started', 'generation claim works with no pre-existing rows');
SELECT t.ok((SELECT weekly_menus FROM usage_counters WHERE user_id=:new)=1, 'claim charges one unit');
SELECT fail_generation_request(:new,:r1);
SELECT t.ok((SELECT weekly_menus FROM usage_counters WHERE user_id=:new)=0, 'service/model failure refunds the unit');
SELECT t.ok((SELECT status='failed' AND NOT quota_counted FROM generation_requests WHERE request_id=:r1), 'failed request is uncounted');
SELECT begin_generation_request(:new,:r1,:h2,'{}')->>'state' AS st \gset
SELECT t.ok(:'st'='conflict', 'same ID with different input is a conflict');
SELECT begin_generation_request(:new,:r1,:h1,'{}')->>'state' AS st \gset
SELECT t.ok(:'st'='started', 'same request ID can be retried after a failure');
SELECT finish_generation_request(:new,:r1,:input::jsonb,:overview::jsonb,:recipes::jsonb,100)->>'id' AS menu1 \gset
SELECT t.ok((SELECT weekly_menus FROM usage_counters WHERE user_id=:new)=1, 'only the saved menu counts (1 unit after fail + retry + save)');
SELECT t.ok((SELECT count(*) FROM saved_menus WHERE user_id=:new AND status='saved')=1 AND (SELECT count(*) FROM menu_recipes WHERE menu_id=:'menu1')=1, 'one menu and its recipes saved');
SELECT begin_generation_request(:new,:r1,:h1,'{}')->>'state' AS st \gset
SELECT t.ok(:'st'='succeeded', 'duplicate submission replays the saved menu without re-charging');
SELECT t.ok((SELECT weekly_menus FROM usage_counters WHERE user_id=:new)=1, 'duplicate submission charges nothing');

-- Abandoned (expired) pending claim: refunded, same ID reclaimable; cleanup refunds too.
SELECT begin_generation_request(:free_used,:r2,:h1,'{}')->>'state' AS st \gset
SELECT t.ok(:'st'='started' AND (SELECT weekly_menus FROM usage_counters WHERE user_id=:free_used)=3, 'free-used claim charges');
RESET ROLE; UPDATE generation_requests SET quota_charged_at=now()-interval '11 minutes', created_at=now()-interval '11 minutes' WHERE request_id=:r2; SET ROLE service_role;
SELECT begin_generation_request(:free_used,:r2,:h1,'{}')->>'state' AS st \gset
SELECT t.ok(:'st'='started' AND (SELECT weekly_menus FROM usage_counters WHERE user_id=:free_used)=3, 'expired claim is refunded and re-claimed once (net one unit)');
RESET ROLE; UPDATE generation_requests SET quota_charged_at=now()-interval '11 minutes' WHERE request_id=:r2; SET ROLE service_role;
SELECT t.ok(cleanup_generation_requests()=1, 'cleanup terminalizes the abandoned claim');
SELECT t.ok((SELECT weekly_menus FROM usage_counters WHERE user_id=:free_used)=2 AND (SELECT error_code FROM generation_requests WHERE request_id=:r2)='generation_abandoned', 'cleanup refunds the abandoned unit');

-- A refund never touches a different week's counter.
SELECT begin_generation_request(:free_used,:r4,:h1,'{}')->>'state' AS st \gset
RESET ROLE; UPDATE generation_requests SET quota_charged_at=now()-interval '8 days' WHERE request_id=:r4; SET ROLE service_role;
SELECT fail_generation_request(:free_used,:r4);
SELECT t.ok((SELECT weekly_menus FROM usage_counters WHERE user_id=:free_used)=3, 'last week''s charge is not refunded from this week');

-- Weekly limit persona: explicit limit, no menu, tombstoned.
SELECT begin_generation_request(:weekly_limit,:r3,:h1,'{}') AS res \gset
SELECT t.ok((:'res'::jsonb->>'error')='quota_exceeded' AND (:'res'::jsonb->>'statusCode')='429', 'weekly limit is an explicit 429 quota_exceeded');
SELECT t.ok((SELECT weekly_menus FROM usage_counters WHERE user_id=:weekly_limit)=5 AND (SELECT count(*) FROM saved_menus WHERE user_id=:weekly_limit)=0, 'limit rejection charges nothing and saves nothing');
SELECT t.ok((begin_generation_request(:weekly_limit,:r3,:h1,'{}')->>'state')='rejected', 'rejected request ID stays rejected');

-- Admin generates an unshared menu.
SELECT begin_generation_request(:admin,:r5,:h1,'{}')->>'state' AS st \gset
SELECT finish_generation_request(:admin,:r5,:input::jsonb,:overview::jsonb,:recipes::jsonb,90)->>'id' AS menu_private \gset

-- Export quota per tier.
SELECT t.ok(NOT (SELECT allowed FROM consume_usage_quota_for('pdf',:new)), 'free tier has no PDF exports');
SELECT t.ok((SELECT allowed FROM consume_usage_quota_for('pdf',:active_sub)), 'subscriber PDF export consumes tier quota');
SELECT t.ok(NOT (SELECT allowed FROM consume_usage_quota_for('pdf',:canceled_sub)), 'canceled subscriber has free export limits');
RESET ROLE;

-- Share and clone.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :other, true);
SELECT t.raises(format('SELECT set_menu_shared(%L)', :'menu1'), 'non-owner cannot share someone else''s menu');
SELECT set_config('request.jwt.claim.sub', :new, true);
SELECT t.ok(set_menu_shared(:'menu1'), 'owner shares their menu');
SELECT t.raises(format('SELECT * FROM get_shared_menu_for(%L,%L)', :'menu1', :new), 'signed-in user cannot call the service shared reader');
RESET ROLE; SET ROLE service_role;
SELECT t.ok((SELECT input_data IS NULL AND budget IS NULL AND NOT is_owner FROM get_shared_menu_for(:'menu1', :other)), 'shared read hides private input from other users');
SELECT t.ok((SELECT input_data IS NULL FROM get_shared_menu_for(:'menu1', NULL)), 'shared read hides private input from anonymous visitors');
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :other, true);
SELECT clone_shared_menu(:'menu1') AS clone1 \gset
RESET ROLE;
SELECT t.ok((SELECT user_id=:other AND source_menu_id=:'menu1' AND budget=0 AND input_data->>'specialIngredient'='' AND position('PRIVATE_NOTE' in input_data::text)=0 FROM saved_menus WHERE id=:'clone1'), 'clone is owned by the cloner and copies only public fields');
SELECT t.ok((SELECT count(*) FROM menu_recipes WHERE menu_id=:'clone1')=1, 'clone receives recipes server-side');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :other, true);
SELECT t.raises(format('SELECT clone_shared_menu(%L)', :'menu_private'), 'unshared menu cannot be cloned');
RESET ROLE;
SELECT emit_menu_event('menu_cloned', :other, NULL, '{}'::jsonb, 'test') FROM generate_series(1,19);
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :other, true);
SELECT t.raises(format('SELECT clone_shared_menu(%L)', :'menu1'), 'configured daily clone cap (20) is enforced');
RESET ROLE;

-- Other-user payment isolation: a signed-in user can never read, write or unlock another
-- user's Menu Pass purchase or session (verify-menu-purchase/check-subscription bind on this).
INSERT INTO menu_purchases(user_id,menu_id,provider,provider_session_id,amount_cents,currency,status)
VALUES (:new, :'menu1', 'stripe', 'cs_test_launchOwnerA', 299, 'USD', 'pending');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :other, true);
SELECT t.ok((SELECT count(*) FROM menu_purchases WHERE provider_session_id='cs_test_launchOwnerA')=0, 'other user cannot read the owner''s checkout session row');
SELECT t.raises($$INSERT INTO menu_purchases(user_id,menu_id,provider,provider_session_id,amount_cents,currency,status) VALUES (auth.uid(), NULL, 'stripe', 'cs_test_forged', 299, 'USD', 'paid')$$, 'signed-in user cannot write a paid purchase');
DO $$ DECLARE n integer := 0; BEGIN
 BEGIN UPDATE menu_purchases SET status='paid' WHERE provider_session_id='cs_test_launchOwnerA'; GET DIAGNOSTICS n = ROW_COUNT;
 EXCEPTION WHEN insufficient_privilege THEN n := 0; END;
 PERFORM t.ok(n = 0, 'other user cannot unlock the owner''s purchase (denied or 0 rows)'); END $$;
SET ROLE anon;
DO $$ DECLARE n integer := 0; BEGIN
 BEGIN SELECT count(*) INTO n FROM menu_purchases WHERE provider_session_id='cs_test_launchOwnerA';
 EXCEPTION WHEN insufficient_privilege THEN n := 0; END;
 PERFORM t.ok(n = 0, 'signed-out caller cannot read purchases (denied or 0 rows)'); END $$;
RESET ROLE;
SELECT t.ok((SELECT status FROM menu_purchases WHERE provider_session_id='cs_test_launchOwnerA')='pending', 'owner purchase unchanged by other-user attempts');

ROLLBACK;
