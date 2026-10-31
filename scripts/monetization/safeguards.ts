/**
 * ## Modification Guide
 * Design: no UI. Logic: exercise deployed admin RPCs; restore every changed value in finally.
 * Data: injected admin JWT for HTTP, managed PG for a temporary subscriber and isolated guard tests.
 * Never log credentials, grant roles or fabricate subscription benefits for an app user.
 */
import postgres from "postgres";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

export async function verifySafeguards() {
  const injected = process.env.LOVABLE_BROWSER_SUPABASE_SESSION_JSON;
  const auth = injected
    ? JSON.parse(injected)
    : JSON.parse(readFileSync(`${process.env.HOME}/.cache/lovable-auth/session.json`, "utf8"))
        .session;
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !auth?.access_token)
    throw new Error("Managed administrator session unavailable");
  const api = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: { Authorization: `Bearer ${auth.access_token}` },
      fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(15000) }),
    },
  });
  const sql = postgres({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    ssl: "require",
    max: 1,
  });
  const results: string[] = [];
  interface SettingRow {
    key: string;
    value: unknown;
    version: number;
    constraints: { max: number };
  }
  const originals = new Map<string, SettingRow>();
  const stored = (name: string): SettingRow => {
    const row = originals.get(name);
    assert.ok(row);
    return row;
  };

  const read = async (name: string) => {
    const r = await api.from("app_settings").select("*").eq("key", name).single();
    assert.equal(r.error, null);
    assert.ok(r.data);
    return r.data;
  };
  const change = async (name: string, value: unknown, version?: number, override = false) => {
    const row = await read(name);
    const r = await api.rpc("update_setting", {
      p_key: name,
      p_new_value: value as never,
      p_expected_version: version ?? row.version,
      p_reason: "Phase 1 safeguard verification",
      p_override_subscribers: override,
    });
    assert.equal(r.error, null);
    return r.data;
  };
  const history = async (name: string) => {
    const r = await api
      .from("app_settings_history")
      .select("*")
      .eq("key", name)
      .order("id", { ascending: false });
    assert.equal(r.error, null);
    return r.data || [];
  };
  const rejected = (
    r: { error: { code: string; message: string } | null },
    code: string,
    message: RegExp
  ) => {
    assert.ok(r.error);
    assert.equal(r.error.code, code);
    assert.match(r.error.message, message);
  };
  const keys = [
    "offers.menu_pass.enabled",
    "offers.subscription.enabled",
    "exports.signed_url_ttl_seconds",
    "exports.menu_pdf.enabled",
    "offers.menu_pass.price_cents",
    "offers.menu_pass.display_name",
  ];
  try {
    assert.equal((await api.rpc("has_role", { check_role: "admin" })).data, true);
    for (const name of keys) originals.set(name, await read(name));
    assert.equal(stored(keys[0]).value, true);
    assert.equal(stored(keys[1]).value, true);
    const ttl = stored("exports.signed_url_ttl_seconds");
    const ttlValue = Number(ttl.value);
    const count = (await history(ttl.key)).length;
    await change(ttl.key, ttlValue - 1, ttl.version);
    rejected(
      await api.rpc("update_setting", {
        p_key: ttl.key,
        p_new_value: ttlValue - 2,
        p_expected_version: ttl.version,
        p_reason: "Stale second session",
      }),
      "PT409",
      /setting_version_conflict/
    );
    // Explicit null verifies fail-closed behavior, not a client-side default.
    const nullVersion = await api.rpc("update_setting", {
      p_key: ttl.key,
      p_new_value: ttl.value,
      p_expected_version: null as never,
      p_reason: "Missing version safeguard",
    });
    rejected(nullVersion, "PT409", /setting_version_conflict/);
    assert.equal((await read(ttl.key)).value, ttlValue - 1);
    assert.equal((await history(ttl.key)).length, count + 1);
    await change(ttl.key, ttl.value);
    results.push(
      "1 PASS: deployed RPC returns PT409; stale/null edits do not overwrite or create history"
    );

    for (const name of keys.slice(0, 2)) {
      const other = keys.find(
        (k) => k.startsWith("offers.") && k.endsWith("enabled") && k !== name
      );
      assert.ok(other);
      await change(name, false, undefined, true);
      const current = await read(other);
      const before = (await history(other)).length;
      rejected(
        await api.rpc("update_setting", {
          p_key: other,
          p_new_value: false,
          p_expected_version: current.version,
          p_reason: "Both-off safeguard",
          p_override_subscribers: true,
        }),
        "P0001",
        /at_least_one_offer_required/
      );
      assert.equal((await read(other)).value, true);
      assert.equal((await history(other)).length, before);
      const entry = (await history(name))[0];
      assert.equal(entry.changed_by, auth.user.id);
      assert.equal(entry.old_value, true);
      assert.equal(entry.new_value, false);
      rejected(
        await api.rpc("rollback_setting", {
          p_history_id: entry.id,
          p_expected_version: entry.version,
          p_reason: "Audit-only refusal check",
        }),
        "P0001",
        /audit_only_no_rollback/
      );
      assert.equal((await read(name)).value, false);
      assert.equal((await history(name))[0].id, entry.id);
      await change(name, true, undefined, true);
    }
    const [testRow] =
      await sql`SELECT id FROM public.subscriptions WHERE stripe_subscription_id='eatae-safeguard-test' AND status='active' AND tier='home_chef' LIMIT 1`;
    assert.ok(
      testRow,
      "Create the tagged temporary subscriber with the privileged data tool before this suite; remove it afterwards"
    );
    const toggle = await read("offers.subscription.enabled");
    const before = (await history(toggle.key)).length;
    rejected(
      await api.rpc("update_setting", {
        p_key: toggle.key,
        p_new_value: false,
        p_expected_version: toggle.version,
        p_reason: "Active subscriber guard",
      }),
      "P0001",
      /active_subscribers_require_override: [1-9]/
    );
    assert.equal((await read(toggle.key)).value, true);
    assert.equal((await history(toggle.key)).length, before);
    await change(toggle.key, false, undefined, true);
    await change(toggle.key, true, undefined, true);
    results.push(
      "2 PASS: both-off blocked in both directions; active test subscriber blocks without override and permits explicit override"
    );

    const name = stored("offers.menu_pass.display_name");
    for (const invalid of [{ en: "English only" }, { zh: "只有中文" }]) {
      rejected(
        await api.rpc("update_setting", {
          p_key: name.key,
          p_new_value: invalid,
          p_expected_version: (await read(name.key)).version,
          p_reason: "Missing language check",
        }),
        "P0001",
        /both_languages_required/
      );
    }
    rejected(
      await api.rpc("update_setting", {
        p_key: name.key,
        p_new_value: { en: "{private}", zh: "{private}" },
        p_expected_version: (await read(name.key)).version,
        p_reason: "Placeholder check",
      }),
      "P0001",
      /invalid_placeholder/
    );
    rejected(
      await api.rpc("update_setting", {
        p_key: ttl.key,
        p_new_value: ttl.constraints.max + 1,
        p_expected_version: (await read(ttl.key)).version,
        p_reason: "Range check",
      }),
      "P0001",
      /setting_out_of_range/
    );
    results.push(
      "3 PASS: missing en/zh, disallowed placeholder and out-of-range number rejected through deployed RPC"
    );
    results.push(
      "4 PASS: both offer toggles logged with actor; rollback refused without new history or changes"
    );

    for (const [name, type] of [
      ["exports.menu_pdf.enabled", "bool"],
      [ttl.key, "int"],
      ["offers.menu_pass.price_cents", "money_cents"],
      ["offers.menu_pass.display_name", "text_i18n"],
    ]) {
      const old = await read(name);
      assert.equal(old.value_type, type);
      const value =
        type === "bool"
          ? !old.value
          : type === "text_i18n"
            ? { en: "Verification", zh: "验证" }
            : Number(old.value) + 1;
      const n = (await history(name)).length;
      await change(name, value);
      const entry = (await history(name))[0];
      const r = await api.rpc("rollback_setting", {
        p_history_id: entry.id,
        p_expected_version: entry.version,
        p_reason: "Restore typed safeguard probe",
      });
      assert.equal(r.error, null);
      const current = await read(name);
      const entries = await history(name);
      const restored = entries[0];
      assert.deepEqual(current.value, old.value);
      assert.equal(current.version, old.version + 2);
      assert.deepEqual(restored.old_value, value);
      assert.deepEqual(restored.new_value, old.value);
      assert.equal(restored.rolled_back_from, entry.id);
      assert.equal(restored.changed_by, auth.user.id);
      assert.equal(entries.length, n + 2);
    }
    results.push(
      "5 PASS: bool/int/money/i18n restored with incremented version and linked new audit entry"
    );

    // Isolated database tests execute exact deployed function bodies in pg_temp, with a non-admin subject.
    // No execute grants or user roles are widened, and no live mutation can pass the first admin guard.
    const sentinel = new Error("rollback guard probes");
    try {
      await sql.begin(async (tx) => {
        await tx`SELECT set_config('request.jwt.claims',${JSON.stringify({ sub: "00000000-0000-4000-8000-000000000001", role: "authenticated" })},true)`;
        const [roleFunction] =
          await tx`SELECT pg_get_functiondef(oid) AS body FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='has_role'`;
        await tx.unsafe(
          roleFunction.body
            .replace("public.has_role(", "pg_temp.has_role(")
            .replaceAll(
              "auth.uid()",
              "(current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid"
            )
        );
        for (const [fn, args] of [
          ["update_setting", "'exports.signed_url_ttl_seconds','1800'::jsonb,1,'Non-admin check'"],
          ["rollback_setting", "1,1,'Non-admin check'"],
          ["update_option", "'asado','free','active',1,'Non-admin check'"],
          ["rollback_option_policy", "1,1,'Non-admin check'"],
        ]) {
          const [row] =
            await tx`SELECT pg_get_functiondef(oid) AS body FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=${fn}`;
          assert.ok(row);
          await tx.unsafe(
            row.body
              .replace(`public.${fn}(`, `pg_temp.${fn}(`)
              .replace("public.has_role('admin')", "pg_temp.has_role('admin')")
          );
          let caught: { code?: string; message?: string } | undefined;
          try {
            await tx.savepoint(async (s) => {
              await s.unsafe(`SELECT pg_temp.${fn}(${args})`);
            });
          } catch (e) {
            caught = e as { code?: string; message?: string };
          }
          assert.equal(caught?.code, "42501");
          assert.equal(caught?.message, "admin_required");
        }
        const [grants] =
          await tx`SELECT has_table_privilege('authenticated','public.app_settings','UPDATE') AS direct_update`;
        assert.equal(grants.direct_update, false);
        throw sentinel;
      });
    } catch (e) {
      if (e !== sentinel) throw e;
    }
    results.push(
      "6 PASS: isolated live-body DB tests reject non-admin subjects in all four RPCs; authenticated direct writes have no grant"
    );
  } finally {
    try {
      // Restore offers first so no cleanup can leave both disabled.
      for (const name of keys) {
        const original = originals.get(name);
        if (original && JSON.stringify((await read(name)).value) !== JSON.stringify(original.value))
          await change(name, original.value, undefined, true);
      }
      // Cleanup of synthetic subscription uses the privileged data tool; no DELETE grant is added.
    } finally {
      await sql.end();
    }
  }
  return results;
}
if (import.meta.main) for (const result of await verifySafeguards()) console.log(result);
