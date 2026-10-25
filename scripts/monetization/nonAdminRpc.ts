/**
 * ## Modification Guide
 * Logic: calls actual deployed RPCs, never copies function bodies.
 * Data: authenticated non-admin session JSON read from a user-supplied local file.
 * Run: EATAE_NONADMIN_SESSION_FILE=/tmp/... bun run scripts/monetization/nonAdminRpc.ts
 * This check cannot modify data: it verifies the real session is non-admin first.
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
export async function verifyNonAdminRpc() {
  const file = process.env.EATAE_NONADMIN_SESSION_FILE;
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!file || !url || !key)
    throw new Error("A real non-admin session file and app configuration are required");
  const saved = JSON.parse(readFileSync(file, "utf8"));
  const session = saved.session ?? saved;
  const api = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: { Authorization: `Bearer ${session.access_token}` },
      fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(15000) }),
    },
  });
  const user = await api.auth.getUser(session.access_token);
  assert.equal(user.error, null);
  assert.ok(user.data.user);
  const role = await api.rpc("has_role", { check_role: "admin" });
  assert.equal(role.error, null);
  assert.equal(role.data, false, "Refuse to run the non-admin probe as an administrator");
  const calls = [
    [
      "update_setting",
      {
        p_key: "exports.signed_url_ttl_seconds",
        p_new_value: 1800,
        p_expected_version: -1,
        p_reason: "Non-admin deployed safeguard",
      },
    ],
    [
      "rollback_setting",
      { p_history_id: -1, p_expected_version: -1, p_reason: "Non-admin deployed safeguard" },
    ],
    [
      "update_option",
      {
        p_option_id: "asado",
        p_tier: "free",
        p_status: "active",
        p_expected_version: -1,
        p_reason: "Non-admin deployed safeguard",
      },
    ],
    [
      "rollback_option_policy",
      { p_version: -1, p_expected_version: -1, p_reason: "Non-admin deployed safeguard" },
    ],
  ] as const;
  for (const [name, args] of calls) {
    const result = await api.rpc(name, args);
    assert.equal(result.error?.code, "42501", `${name} must reject a real non-admin token`);
    assert.equal(result.error?.message, "admin_required");
  }
  return calls.map(([name]) => `${name}: real non-admin session rejected by deployed RPC`);
}
if (import.meta.main) for (const result of await verifyNonAdminRpc()) console.log(result);
