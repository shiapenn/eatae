/**
 * R3/R8 negative security tests for `cleanup-draft-menus`.
 * Proves cron calls authorize via x-cron-secret (+ apikey) or legacy Bearer CRON_SECRET,
 * and fail closed on missing/wrong secrets or unset CRON_SECRET without mutating DB.
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleCleanupDraftMenus, type CleanupDraftMenusDeps } from "../handler.ts";

const SECRET = "synthetic-cron-secret-value-0123456789";

function makeDeps(overrides: Partial<CleanupDraftMenusDeps> = {}) {
  let deleteCalls = 0;
  let cleanupCalls = 0;
  const deps: CleanupDraftMenusDeps = {
    cronSecret: SECRET,
    deleteExpiredPaymentContexts: async () => {
      deleteCalls += 1;
      return { count: 2, error: null };
    },
    cleanupGenerationRequests: async () => {
      cleanupCalls += 1;
      return { data: 3, error: null };
    },
    ...overrides,
  };
  return { deps, counts: () => ({ deleteCalls, cleanupCalls }) };
}

function post(headers: Record<string, string> = {}): Request {
  return new Request("https://eatae.xyz/functions/v1/cleanup-draft-menus", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: "{}",
  });
}

Deno.test("R3/R8 cleanup-draft-menus: fails closed (500) when CRON_SECRET is unset", async () => {
  const { deps, counts } = makeDeps({ cronSecret: undefined });
  const res = await handleCleanupDraftMenus(post({ "x-cron-secret": SECRET }), deps);
  assertEquals(res.status, 500);
  assertEquals(counts().deleteCalls, 0);
  assertEquals(counts().cleanupCalls, 0);
});

Deno.test(
  "R3/R8 cleanup-draft-menus: rejects missing secret, apikey-only, or wrong secret with 401",
  async () => {
    const { deps, counts } = makeDeps();
    const headerCases: Array<Record<string, string>> = [
      {},
      { apikey: "sb_publishable_test_key" },
      { apikey: "sb_publishable_test_key", "x-cron-secret": "wrong-secret" },
      { Authorization: "Bearer wrong-secret" },
    ];
    for (const headers of headerCases) {
      const res = await handleCleanupDraftMenus(post(headers), deps);
      assertEquals(res.status, 401);
    }
    assertEquals(counts().deleteCalls, 0);
    assertEquals(counts().cleanupCalls, 0);
  }
);

Deno.test(
  "R3/R8 cleanup-draft-menus: accepts apikey + x-cron-secret (R8) and legacy Bearer CRON_SECRET",
  async () => {
    const { deps, counts } = makeDeps();
    const r8Res = await handleCleanupDraftMenus(
      post({ apikey: "sb_publishable_test_key", "x-cron-secret": SECRET }),
      deps
    );
    assertEquals(r8Res.status, 200);
    assertEquals(await r8Res.json(), {
      success: true,
      failedGenerationRequests: 3,
      deletedPaymentContexts: 2,
    });

    const legacyRes = await handleCleanupDraftMenus(
      post({ Authorization: `Bearer ${SECRET}` }),
      deps
    );
    assertEquals(legacyRes.status, 200);
    assertEquals(counts().deleteCalls, 2);
    assertEquals(counts().cleanupCalls, 2);
  }
);
