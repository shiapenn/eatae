import { assertEquals } from "https://deno.land/std@0.224.0/assert/assert_equals.ts";
import { handleDeleteAccount, type DeleteAccountDeps } from "../handler.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";

function makeDeps(overrides: Partial<DeleteAccountDeps> = {}): DeleteAccountDeps {
  return {
    authenticateUser: async () => ({ id: USER_ID }),
    findBillingSubscription: async () => null,
    deleteSavedMenus: async () => undefined,
    deleteRefundRecords: async () => undefined,
    saveFeedback: async () => undefined,
    cleanupExportsBestEffort: async () => undefined,
    deleteUsageCounters: async () => undefined,
    deletePaymentContexts: async () => undefined,
    deletePaymentRecords: async () => undefined,
    deleteProfile: async () => undefined,
    deleteAuthUser: async () => undefined,
    now: () => new Date("2026-11-15T00:00:00Z"),
    ...overrides,
  };
}

Deno.test(
  "delete-account: deletes account when no active billing_subscription exists",
  async () => {
    const calls: string[] = [];
    const req = new Request("https://eatae.test/delete-account", {
      method: "POST",
      headers: { Authorization: "Bearer tok" },
      body: JSON.stringify({}),
    });
    const res = await handleDeleteAccount(
      req,
      makeDeps({
        deleteSavedMenus: async () => {
          calls.push("menus");
        },
        deleteRefundRecords: async () => {
          calls.push("refund");
        },
        deletePaymentRecords: async () => {
          calls.push("payment_records");
        },
        deleteAuthUser: async () => {
          calls.push("auth");
        },
      })
    );
    assertEquals(res.status, 200);
    assertEquals(calls, ["menus", "refund", "payment_records", "auth"]);
  }
);

Deno.test(
  "delete-account (negative): active billing_subscription blocks deletion with 400",
  async () => {
    const req = new Request("https://eatae.test/delete-account", {
      method: "POST",
      headers: { Authorization: "Bearer tok" },
      body: JSON.stringify({}),
    });
    const res = await handleDeleteAccount(
      req,
      makeDeps({
        findBillingSubscription: async () => ({
          tier: "home_chef",
          status: "active",
          cancelAtPeriodEnd: false,
          currentPeriodEnd: "2026-12-15T00:00:00Z",
        }),
      })
    );
    assertEquals(res.status, 400);
  }
);

Deno.test(
  "delete-account (negative): cancel_at_period_end before period end blocks deletion with 400",
  async () => {
    const req = new Request("https://eatae.test/delete-account", {
      method: "POST",
      headers: { Authorization: "Bearer tok" },
      body: JSON.stringify({}),
    });
    const res = await handleDeleteAccount(
      req,
      makeDeps({
        findBillingSubscription: async () => ({
          tier: "pro_host",
          status: "active",
          cancelAtPeriodEnd: true,
          currentPeriodEnd: "2026-12-15T00:00:00Z",
        }),
      })
    );
    assertEquals(res.status, 400);
  }
);

Deno.test(
  "delete-account (negative): delete_payment_records_for failure blocks auth deletion",
  async () => {
    let authDeleted = false;
    const req = new Request("https://eatae.test/delete-account", {
      method: "POST",
      headers: { Authorization: "Bearer tok" },
      body: JSON.stringify({}),
    });
    const res = await handleDeleteAccount(
      req,
      makeDeps({
        deletePaymentRecords: async () => {
          throw new Error("db_down");
        },
        deleteAuthUser: async () => {
          authDeleted = true;
        },
      })
    );
    assertEquals(res.status, 500);
    assertEquals(authDeleted, false);
  }
);
