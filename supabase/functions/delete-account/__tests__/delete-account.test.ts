/**
 * R6/R8 negative security tests for `delete-account`.
 * Proves missing auth, publishable keys, invalid JWTs, and active paid subscriptions
 * fail closed without deleting any menus, records, or auth user.
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleDeleteAccount, type DeleteAccountDeps } from "../handler.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";

function makeDeps(overrides: Partial<DeleteAccountDeps> = {}) {
  const calls: string[] = [];
  const deps: DeleteAccountDeps = {
    authenticate: async () => USER_ID,
    findActiveSubscription: async () => ({ data: null, error: null }),
    deleteMenus: async (uid) => {
      calls.push(`deleteMenus:${uid}`);
      return { error: null };
    },
    deleteRefundRecords: async (uid) => {
      calls.push(`deleteRefundRecords:${uid}`);
      return { error: null };
    },
    insertFeedback: async () => ({ error: null }),
    cleanupExports: async (uid) => {
      calls.push(`cleanupExports:${uid}`);
    },
    deleteUsageCounters: async () => ({ error: null }),
    deletePaymentContexts: async () => ({ error: null }),
    deletePaymentRecords: async (uid) => {
      calls.push(`deletePaymentRecords:${uid}`);
      return { error: null };
    },
    deleteProfile: async () => ({ error: null }),
    deleteAuthUser: async (uid) => {
      calls.push(`deleteAuthUser:${uid}`);
      return { error: null };
    },
    ...overrides,
  };
  return { deps, calls };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://eatae.xyz/functions/v1/delete-account", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

Deno.test(
  "R6/R8 delete-account: rejects missing auth, publishable keys, and invalid JWT with 401",
  async () => {
    const { deps, calls } = makeDeps({ authenticate: async () => null });
    const headerCases: Array<Record<string, string>> = [
      {},
      { Authorization: "Bearer sb_publishable_test" },
      { Authorization: "Bearer sb_secret_test" },
      { Authorization: "Bearer forged-jwt" },
    ];
    for (const headers of headerCases) {
      const res = await handleDeleteAccount(post({}, headers), deps);
      assertEquals(res.status, 401);
    }
    assertEquals(calls, []);
  }
);

Deno.test(
  "R6 delete-account: blocks deletion when user has an active non-canceled paid subscription",
  async () => {
    const { deps, calls } = makeDeps({
      findActiveSubscription: async () => ({
        data: {
          tier: "pro_host",
          status: "active",
          cancel_at_period_end: false,
          current_period_end: "2099-01-01T00:00:00Z",
        },
        error: null,
      }),
    });
    const res = await handleDeleteAccount(post({}, { Authorization: "Bearer valid-jwt" }), deps);
    assertEquals(res.status, 400);
    assertEquals(calls, []);
  }
);

Deno.test(
  "R6 delete-account: deletes only the verified user's resources on valid free account",
  async () => {
    const { deps, calls } = makeDeps();
    const res = await handleDeleteAccount(
      post({ userId: "victim-ignored" }, { Authorization: "Bearer valid-jwt" }),
      deps
    );
    assertEquals(res.status, 200);
    assertEquals(calls, [
      `deleteMenus:${USER_ID}`,
      `deleteRefundRecords:${USER_ID}`,
      `cleanupExports:${USER_ID}`,
      `deletePaymentRecords:${USER_ID}`,
      `deleteAuthUser:${USER_ID}`,
    ]);
  }
);
