/**
 * R6/R8 negative security tests for `consume-quota`.
 * Proves missing auth, anon/publishable keys, and invalid tokens are rejected with 401
 * without calling the service-only quota RPC, and user ID comes only from verified JWT.
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleConsumeQuota, type ConsumeQuotaDeps } from "../handler.ts";

const VERIFIED_USER = "11111111-1111-4111-8111-111111111111";

function makeDeps(overrides: Partial<ConsumeQuotaDeps> = {}) {
  let getUserCalls = 0;
  const rpcCalls: Array<{ kind: string; userId: string }> = [];
  const deps: ConsumeQuotaDeps = {
    anonKey: "legacy-anon-key",
    getUserId: async () => {
      getUserCalls += 1;
      return VERIFIED_USER;
    },
    consumeQuota: async (kind, userId) => {
      rpcCalls.push({ kind, userId });
      return { data: { allowed: true, used: 1, quota: 5 }, error: null };
    },
    ...overrides,
  };
  return { deps, state: () => ({ getUserCalls, rpcCalls }) };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://eatae.xyz/functions/v1/consume-quota", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

Deno.test(
  "R6/R8 consume-quota: rejects missing auth, anon key, sb_publishable_*, and invalid JWT with 401",
  async () => {
    const { deps, state } = makeDeps({ getUserId: async () => null });
    const headerCases: Array<Record<string, string>> = [
      {},
      { Authorization: "Bearer legacy-anon-key" },
      { Authorization: "Bearer sb_publishable_synthetic_key" },
      { Authorization: "Bearer sb_secret_synthetic_key" },
      { Authorization: "Bearer invalid-jwt" },
    ];
    for (const headers of headerCases) {
      const res = await handleConsumeQuota(post({ kind: "menu" }, headers), deps);
      assertEquals(res.status, 401);
    }
    assertEquals(state().rpcCalls.length, 0);
  }
);

Deno.test(
  "R6 consume-quota: rejects invalid kind with 400 and scopes RPC strictly to verified userId",
  async () => {
    const { deps, state } = makeDeps();
    assertEquals(
      (
        await handleConsumeQuota(
          post({ kind: "unlimited" }, { Authorization: "Bearer valid-user-jwt" }),
          deps
        )
      ).status,
      400
    );
    assertEquals(state().rpcCalls.length, 0);

    const ok = await handleConsumeQuota(
      post(
        { kind: "pdf", userId: "spoofed-victim-id" },
        { Authorization: "Bearer valid-user-jwt" }
      ),
      deps
    );
    assertEquals(ok.status, 200);
    assertEquals(state().rpcCalls, [{ kind: "pdf", userId: VERIFIED_USER }]);
  }
);
