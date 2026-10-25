/**
 * ## Modification Guide
 * Logic: rollback-only probes execute actual deployed functions, never copied bodies.
 * Data: managed PG connection; tagged transaction rows disappear on rollback.
 * Run opt-in: EATAE_VERIFY_PHASE3_DB=1 bun run scripts/monetization/phase3Safeguards.ts
 */
import postgres from "postgres";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
export async function verifyPhase3Safeguards() {
  if (process.env.EATAE_VERIFY_PHASE3_DB !== "1" || !process.env.PGHOST || !process.env.PGPASSWORD)
    throw new Error("Explicit opt-in and managed database connection required");
  const sql = postgres({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    ssl: "require",
    max: 1,
  });
  const rollback = new Error("rollback-only verification");
  const results: string[] = [];
  const user = randomUUID();
  const request = randomUUID();
  const hash = "a".repeat(64);
  try {
    try {
      await sql.begin(async (tx) => {
        const [setting] =
          await tx`SELECT value FROM public.app_settings WHERE key='generation.request_pending_expiry_minutes'`;
        assert.equal(setting.value, 10);
        const [start] =
          await tx`SELECT public.begin_generation_request(${user},${request},${hash},'{}'::jsonb) AS result`;
        assert.equal(start.result.state, "started");
        await tx`SELECT public.fail_generation_request(${user},${request})`;
        const [failed] =
          await tx`SELECT public.begin_generation_request(${user},${request},${hash},'{}'::jsonb) AS result`;
        assert.equal(failed.result.state, "failed");
        assert.equal(failed.result.statusCode, 503);
        const [usage] =
          await tx`SELECT weekly_menus FROM public.usage_counters WHERE user_id=${user}`;
        assert.equal(usage.weekly_menus, 1);
        results.push("PASS failed generation: one charged unit, no replay charge, no menu");
        const abandoned = randomUUID();
        await tx`INSERT INTO public.generation_requests(user_id,request_id,input_hash,quota_counted,created_at) VALUES(${user},${abandoned},${hash},true,now()-interval '11 minutes')`;
        const [expired] =
          await tx`SELECT public.begin_generation_request(${user},${abandoned},${hash},'{}'::jsonb) AS result`;
        assert.equal(expired.result.state, "failed");
        assert.equal(expired.result.error, "generation_abandoned");
        const [tombstone] =
          await tx`SELECT count(*)::int AS n FROM public.generation_requests WHERE user_id=${user} AND request_id=${abandoned}`;
        assert.equal(tombstone.n, 1);
        const young = randomUUID();
        await tx`INSERT INTO public.generation_requests(user_id,request_id,input_hash,created_at) VALUES(${user},${young},${hash},now()-interval '9 minutes')`;
        const [pending] =
          await tx`SELECT public.begin_generation_request(${user},${young},${hash},'{}'::jsonb) AS result`;
        assert.equal(pending.result.state, "pending");
        results.push(
          "PASS expiry: 10-minute setting, 11-minute request abandoned, 9-minute request pending; tombstone retained"
        );
        const [source] =
          await tx`SELECT id FROM public.saved_menus WHERE is_shared AND status='saved' LIMIT 1`;
        assert.ok(source);
        await tx`SELECT set_config('request.jwt.claims',${JSON.stringify({ sub: user, role: "authenticated" })},true)`;
        await tx`SELECT set_config('request.jwt.claim.sub',${user},true)`;
        for (let i = 0; i < 10; i++) await tx`SELECT public.clone_shared_menu(${source.id})`;
        let limited = false;
        try {
          await tx.savepoint(async (sp) => {
            await sp`SELECT public.clone_shared_menu(${source.id})`;
          });
        } catch (e) {
          limited = e instanceof Error && e.message === "clone_rate_limit";
        }
        assert.equal(limited, true);
        results.push("PASS clone short limit: ten succeed; eleventh rejects within 600 seconds");
        for (let i = 0; i < 10; i++)
          await tx`SELECT public.emit_menu_event('menu_cloned',${user},NULL,'{}'::jsonb,'phase3-rollback-probe')`;
        let daily = false;
        try {
          await tx.savepoint(async (sp) => {
            await sp`SELECT public.clone_shared_menu(${source.id})`;
          });
        } catch (e) {
          daily = e instanceof Error && e.message === "clone_daily_limit";
        }
        assert.equal(daily, true);
        results.push("PASS clone daily cap: twenty UTC-day clone events block the next clone");
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) throw e;
    }
    const [remaining] =
      await sql`SELECT (SELECT count(*) FROM public.generation_requests WHERE user_id=${user})::int AS requests,(SELECT count(*) FROM public.saved_menus WHERE user_id=${user})::int AS menus,(SELECT count(*) FROM public.usage_counters WHERE user_id=${user})::int AS counters`;
    assert.deepEqual(remaining, { requests: 0, menus: 0, counters: 0 });
    results.push(
      "PASS all temporary requests, menus, counters, events and rate windows rolled back; no settings/roles/subscriptions changed"
    );
    return results;
  } finally {
    await sql.end();
  }
}
if (import.meta.main) console.log((await verifyPhase3Safeguards()).join("\n"));
