/**
 * ## Modification Guide
 * Design: no UI. Logic: exercise actual protected RPCs with transaction savepoints.
 * Data: managed PG connection; test rows/edits always roll back, never modify roles.
 */
import postgres from "postgres";
import assert from "node:assert/strict";

export async function verifySafeguards() {
  const sql = postgres({ host: process.env.PGHOST, port: Number(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE, user: process.env.PGUSER, password: process.env.PGPASSWORD,
    ssl: "require", max: 1, connection: { statement_timeout: 15000 } });
  const results: string[] = [];
  const rollback = new Error("successful rollback");
  try {
    await sql.begin(async (tx) => {
      const [admin] = await tx`SELECT user_id FROM public.user_roles WHERE role='admin' ORDER BY created_at LIMIT 1`;
      assert.ok(admin, "An existing administrator is required; no roles are granted for tests");
      await tx`SELECT set_config('request.jwt.claims',${JSON.stringify({ sub: admin.user_id, role: "authenticated" })},true)`;
      await tx`SET LOCAL ROLE authenticated`;
      const read = async (key: string) => {
        const [row] = await tx`SELECT * FROM public.app_settings WHERE key=${key}`;
        assert.ok(row); return row;
      };
      const update = async (key: string, value: unknown, version?: number, override = false) => {
        const row = await read(key);
        const [next] = await tx`SELECT * FROM public.update_setting(${key},${tx.json(value as never)},${version ?? row.version},'Phase 1 rollback-only safeguard test',${override})`;
        return next;
      };
      const reject = async (call: () => Promise<unknown>, code: string, message: RegExp) => {
        let caught: unknown;
        try { await tx.savepoint(call); } catch (e) { caught = e; }
        assert.ok(caught && typeof caught === "object" && "code" in caught && "message" in caught);
        assert.equal(caught.code, code); assert.match(String(caught.message), message);
      };
      const historyCount = async (key: string) => {
        const [row] = await tx`SELECT count(*)::int AS n FROM public.app_settings_history WHERE key=${key}`;
        return row.n;
      };
      const ttl = await read("exports.signed_url_ttl_seconds");
      const n = await historyCount(ttl.key);
      await update(ttl.key, ttl.value - 1, ttl.version);
      await reject(() => update(ttl.key, ttl.value - 2, ttl.version), "PT409", /setting_version_conflict/);
      await reject(() => tx`SELECT public.update_setting(${ttl.key},'1800'::jsonb,NULL,'Missing expected version')`, "PT409", /setting_version_conflict/);
      assert.equal((await read(ttl.key)).value, ttl.value - 1);
      assert.equal(await historyCount(ttl.key), n + 1);
      results.push("1 PASS: stale/null version rejects without overwrite or extra audit entry");

      for (const key of ["offers.menu_pass.enabled", "offers.subscription.enabled"]) {
        await tx.savepoint(async () => {
          await update(key, true, undefined, true);
          const other = key.includes("menu_pass") ? "offers.subscription.enabled" : "offers.menu_pass.enabled";
          await update(other, false, undefined, true);
          const count = await historyCount(key);
          await reject(() => update(key, false, undefined, true), "P0001", /at_least_one_offer_required/);
          assert.equal((await read(key)).value, true);
          assert.equal(await historyCount(key), count);
          await update(other, true, undefined, true);
        });
      }
      // A synthetic subscriber exists only inside this transaction. No auth record or role changes.
      await tx`RESET ROLE`;
      const [testSubscriber] = await tx`INSERT INTO public.subscriptions(user_id,tier,status) VALUES(gen_random_uuid(),'home_chef','active') RETURNING id`;
      await tx`SET LOCAL ROLE authenticated`;
      await update("offers.menu_pass.enabled", true, undefined, true);
      await update("offers.subscription.enabled", true, undefined, true);
      const subscribersBefore = await historyCount("offers.subscription.enabled");
      await reject(() => update("offers.subscription.enabled", false), "P0001", /active_subscribers_require_override: [1-9]/);
      assert.equal(await historyCount("offers.subscription.enabled"), subscribersBefore);
      await update("offers.subscription.enabled", false, undefined, true);
      assert.equal((await read("offers.subscription.enabled")).value, false);
      await update("offers.subscription.enabled", true, undefined, true);
      await tx`RESET ROLE`;
      await tx`DELETE FROM public.subscriptions WHERE id=${testSubscriber.id}`;
      await tx`SET LOCAL ROLE authenticated`;
      results.push("2 PASS: both last-offer directions blocked; active test subscriber blocks unless explicit override");

      const name = await read("offers.menu_pass.display_name");
      for (const invalid of [{ en: "Only English" }, { zh: "只有中文" }])
        await reject(() => update(name.key, invalid), "P0001", /both_languages_required/);
      await reject(() => update(name.key, { en: "{private}", zh: "{private}" }), "P0001", /invalid_placeholder/);
      await reject(() => update(ttl.key, ttl.constraints.max + 1), "P0001", /setting_out_of_range/);
      results.push("3 PASS: missing en/zh, disallowed placeholder and out-of-range integer rejected");

      for (const key of ["offers.menu_pass.enabled", "offers.subscription.enabled"]) {
        assert.equal((await read(key)).audit_only, true);
        const before = await historyCount(key);
        await update(key, false, undefined, true);
        const [entry] = await tx`SELECT * FROM public.app_settings_history WHERE key=${key} ORDER BY id DESC LIMIT 1`;
        assert.equal(entry.changed_by, admin.user_id);
        assert.equal(entry.old_value, true); assert.equal(entry.new_value, false);
        await reject(() => tx`SELECT public.rollback_setting(${entry.id},${entry.version},'Refused audit-only rollback')`, "P0001", /audit_only_no_rollback/);
        assert.equal((await read(key)).value, false);
        assert.equal(await historyCount(key), before + 1);
        await update(key, true, undefined, true);
      }
      results.push("4 PASS: both offer changes audited with actor; rollback denied without mutation");

      for (const [key, type] of [["exports.menu_pdf.enabled", "bool"], [ttl.key, "int"], ["offers.menu_pass.price_cents", "money_cents"], [name.key, "text_i18n"]]) {
        const old = await read(key); assert.equal(old.value_type, type);
        const value = type === "bool" ? !old.value : type === "text_i18n" ? { en: "Probe", zh: "测试" } : old.value + 1;
        const count = await historyCount(key);
        const changed = await update(key, value);
        const [entry] = await tx`SELECT * FROM public.app_settings_history WHERE key=${key} ORDER BY id DESC LIMIT 1`;
        await tx`SELECT public.rollback_setting(${entry.id},${changed.version},'Restore typed setting')`;
        const current = await read(key);
        const [restored] = await tx`SELECT * FROM public.app_settings_history WHERE key=${key} ORDER BY id DESC LIMIT 1`;
        assert.deepEqual(current.value, old.value); assert.equal(current.version, old.version + 2);
        assert.deepEqual(restored.old_value, value); assert.deepEqual(restored.new_value, old.value);
        assert.equal(String(restored.rolled_back_from), String(entry.id));
        assert.equal(restored.changed_by, admin.user_id); assert.equal(await historyCount(key), count + 2);
      }
      results.push("5 PASS: bool/int/money/i18n restore old value with new version, actor and linked history");

      await tx`SELECT set_config('request.jwt.claims',${JSON.stringify({ sub: "00000000-0000-4000-8000-000000000001", role: "authenticated" })},true)`;
      await reject(() => tx`SELECT public.update_setting('exports.signed_url_ttl_seconds','1800'::jsonb,1,'Denied non-admin')`, "42501", /admin_required/);
      await reject(() => tx`SELECT public.rollback_setting(1,1,'Denied non-admin')`, "42501", /admin_required/);
      await reject(() => tx`SELECT public.update_option('asado','free','active',1,'Denied non-admin')`, "42501", /admin_required/);
      await reject(() => tx`SELECT public.rollback_option_policy(1,1,'Denied non-admin')`, "42501", /admin_required/);
      await reject(() => tx`UPDATE public.app_settings SET value='1800'::jsonb WHERE key='exports.signed_url_ttl_seconds'`, "42501", /permission denied/);
      results.push("6 PASS: authenticated non-admin denied all four mutation RPCs and direct write");
      throw rollback;
    });
  } catch (e) { if (e !== rollback) throw e; }
  finally { await sql.end(); }
  return results;
}
if (import.meta.main) for (const result of await verifySafeguards()) console.log(result);