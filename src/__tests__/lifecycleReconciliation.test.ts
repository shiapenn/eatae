/** ## Modification Guide: execute actual edge handlers with mocked services; never hosted writes. */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as checkoutSessionAuthorization from "../../supabase/functions/_shared/payments/checkout-session-authorization";
import * as subscriptionState from "../../supabase/functions/_shared/payments/subscription-state";
import { loadBillingSettings } from "../../supabase/functions/_shared/payments/billing-settings";
import * as billingRequest from "../../supabase/functions/_shared/payments/billing-request";
import {
  persistPaidPurchase,
  purchaseTitleSnapshot,
} from "../../supabase/functions/_shared/payments/menu-persistence";
import {
  listExportObjects,
  removeExportObjects,
  EXPORT_CLEANUP_VERSION,
} from "../../supabase/functions/_shared/menu-export-cleanup";

function loadHandler(name: string, db: unknown, stripe: unknown = class {}) {
  let handler: ((req: Request) => Promise<Response>) | undefined;
  const source = readFileSync(`supabase/functions/${name}/index.ts`, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const logs = { log: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const serve = (fn: typeof handler) => {
    handler = fn;
  };
  runInNewContext(compiled, {
    exports: {},
    Request,
    Response,
    console: logs,
    Deno: { serve, env: { get: () => "test-only" } },
    require: (id: string) => {
      if (id.includes("http/server")) return { serve };
      if (id.includes("stripe@")) return { default: stripe };
      if (id.includes("supabase-js")) return { createClient: () => db };
      if (id.includes("cors"))
        return { buildCorsHeaders: () => ({}), resolveOrigin: () => "https://eatae.xyz" };
      if (id.includes("billing-settings")) return { loadBillingSettings };
      if (id.includes("checkout-session-authorization")) return checkoutSessionAuthorization;
      if (id.includes("billing-request")) return billingRequest;
      if (id.includes("recovery-flight"))
        return { claimRecovery: async () => "test-lease", releaseRecovery: async () => {} };
      if (id.includes("failure")) return { failureReference: () => "TESTREF123" };
      if (id.includes("menu-persistence"))
        return {
          persistPaidPurchase: (
            values: Record<string, unknown>,
            write: Parameters<typeof persistPaidPurchase>[1]
          ) => persistPaidPurchase(values, write, logs.warn),
          purchaseTitleSnapshot,
        };
      if (id.includes("subscription-state")) return subscriptionState;
      if (id.includes("subscription-reconcile"))
        return { reconcileSubscriptionRefund: async () => ({ status: "unchanged" }) };
      if (id.includes("subscription-refund"))
        return {
          refundedSubscriptionIds: async () => new Set<string>(),
          ensureRefundedSubscriptionCanceled: async () => true,
        };
      if (id.includes("stripe-refund-deps")) return { stripeRefundDeps: () => ({}) };
      if (id.includes("menu-export-cleanup"))
        return { listExportObjects, removeExportObjects, EXPORT_CLEANUP_VERSION };
      throw new Error(`Unexpected import ${id}`);
    },
  });
  if (!handler) throw new Error("Missing handler");
  return { handler, logs };
}

function query(result: unknown, onValues?: (values: Record<string, unknown>) => void) {
  const chain: Record<string, unknown> = {};
  for (const method of [
    "select",
    "eq",
    "in",
    "order",
    "limit",
    "single",
    "maybeSingle",
    "delete",
    "upsert",
    "update",
    "insert",
  ])
    chain[method] = (values: Record<string, unknown>) => {
      if (method === "update" || method === "insert") onValues?.(values);
      return chain;
    };
  chain.then = (resolve: (data: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return chain;
}

describe("check-subscription reconciliation handler", () => {
  for (const mode of ["explicit insert", "explicit update", "pending update"] as const)
    it(`${mode} retries 23503 with null menu_id and preserves the title snapshot`, async () => {
      const writes: Record<string, unknown>[] = [];
      let purchaseReads = 0;
      let menuReads = 0;
      const MENU = "d1000000-0000-4000-8000-000000000001";
      const SESSION = "cs_test_session0001";
      const existing = {
        id: "purchase",
        user_id: "owner",
        status: "pending",
        menu_id: MENU,
        menu_title_snapshot: "Original title",
        provider_session_id: SESSION,
      };
      const db = {
        auth: {
          getUser: async () => ({
            data: { user: { id: "owner", email: "test@example.test" } },
            error: null,
          }),
        },
        from: (table: string) => {
          if (table === "saved_menus") {
            menuReads++;
            return query({
              data: menuReads === 1 ? { menu_name: "Deleted menu title" } : null,
              error: null,
            });
          }
          if (table === "subscriptions") return query({ data: null, error: null });
          purchaseReads++;
          if (purchaseReads === 1)
            return query({ data: mode === "explicit insert" ? [] : [existing], error: null });
          if (purchaseReads === 2 || purchaseReads === 3)
            return query(
              purchaseReads === 2
                ? { data: null, error: { code: "23503" } }
                : { data: [{ id: "purchase", status: "paid" }], error: null },
              (row) => writes.push(row)
            );
          return query({ data: [], error: null });
        },
      };
      const session = {
        id: SESSION,
        payment_status: "paid",
        payment_intent: "payment",
        amount_total: 299,
        currency: "usd",
        mode: "payment",
        metadata: {
          type: "menu_unlock",
          menuId: MENU,
          userId: "owner",
          menu_title_snapshot: "Checkout snapshot",
        },
      };
      class StripeMock {
        checkout = { sessions: { retrieve: async () => session } };
        customers = { list: async () => ({ data: [] }) };
      }
      const { handler, logs } = loadHandler("check-subscription", db, StripeMock);
      const response = await handler(
        new Request("http://localhost/check", {
          method: "POST",
          headers: { Authorization: "Bearer test-only" },
          body: JSON.stringify(mode === "pending update" ? {} : { sessionId: SESSION }),
        })
      );
      expect(response.status).toBe(200);
      if (mode === "explicit insert") {
        // phase10-v12: a session with no purchase row owned by the caller is never looked up
        // or inserted from the client path (the signed webhook still records it).
        expect(writes).toHaveLength(0);
        return;
      }
      expect((await response.json()).menuUnlocked).toBe(false);
      expect(writes).toHaveLength(2);
      expect(writes[1]).toMatchObject({
        menu_id: null,
        status: "paid",
        menu_title_snapshot: "Original title",
      });
      expect(logs.warn).toHaveBeenCalledWith(expect.stringContaining("Menu purged mid-flight"));
    });
});

describe("delete-account best-effort exports", () => {
  it("fails before any account cleanup or identity deletion if the atomic menu DELETE fails", async () => {
    const deleteUser = vi.fn(async () => ({ error: null }));
    const tables: string[] = [];
    const storageFrom = vi.fn();
    const db = {
      auth: {
        getUser: async () => ({ data: { user: { id: "owner" } }, error: null }),
        admin: { deleteUser },
      },
      storage: { from: storageFrom },
      from: (table: string) => {
        tables.push(table);
        return query({ data: null, error: table === "saved_menus" ? { code: "XX000" } : null });
      },
    };
    const { handler } = loadHandler("delete-account", db);
    const response = await handler(
      new Request("http://localhost/delete", {
        method: "POST",
        headers: { Authorization: "Bearer test-only" },
        body: JSON.stringify({ feedback: ["privacy"] }),
      })
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ code: "menu_deletion_failed" });
    expect(tables).toEqual(["billing_subscriptions", "saved_menus"]);
    expect(storageFrom).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });
  for (const failure of ["list", "remove"] as const)
    it(`continues to auth account deletion when Storage ${failure} fails`, async () => {
      const deleteUser = vi.fn(async () => ({ error: null }));
      const tables: string[] = [];
      const storage = {
        list: vi.fn(async () =>
          failure === "list"
            ? { data: null, error: "failure" }
            : { data: [{ name: "export.pdf", id: "file" }], error: null }
        ),
        remove: vi.fn(async () => ({ error: "failure" })),
      };
      const db = {
        auth: {
          getUser: async () => ({ data: { user: { id: "owner" } }, error: null }),
          admin: { deleteUser },
        },
        storage: { from: () => storage },
        rpc: vi.fn(async () => ({ data: 1, error: null })),
        from: (table: string) => {
          tables.push(table);
          return query({ data: null, error: null });
        },
      };
      const { handler, logs } = loadHandler("delete-account", db);
      const response = await handler(
        new Request("http://localhost/delete", {
          method: "POST",
          headers: { Authorization: "Bearer test-only" },
          body: "{}",
        })
      );
      expect(response.status).toBe(200);
      expect((await response.json()).success).toBe(true);
      expect(deleteUser).toHaveBeenCalledExactlyOnceWith("owner");
      expect(tables).toContain("saved_menus");
      expect(logs.warn).toHaveBeenCalledWith(
        expect.stringContaining("continuing account deletion")
      );
      if (failure === "list") expect(storage.remove).not.toHaveBeenCalled();
      else expect(storage.remove).toHaveBeenCalled();
    });
  const deletionDb = (options: {
    subscription?: Record<string, unknown> | null;
    refundRecordsError?: unknown;
  }) => {
    const order: string[] = [];
    const deleteUser = vi.fn(async () => {
      order.push("auth.deleteUser");
      return { error: null };
    });
    const rpc = vi.fn(async (name: string) => {
      order.push(`rpc:${name}`);
      return { data: 3, error: options.refundRecordsError ?? null };
    });
    const db = {
      auth: {
        getUser: async () => ({ data: { user: { id: "owner" } }, error: null }),
        admin: { deleteUser },
      },
      storage: {
        from: () => ({
          list: async () => ({ data: [], error: null }),
          remove: async () => ({ error: null }),
        }),
      },
      rpc,
      from: (table: string) => {
        order.push(table);
        return query({
          data: table === "billing_subscriptions" ? (options.subscription ?? null) : null,
          error: null,
        });
      },
    };
    return { db, order, deleteUser, rpc };
  };
  const deleteRequest = () =>
    new Request("http://localhost/delete", {
      method: "POST",
      headers: { Authorization: "Bearer test-only" },
      body: "{}",
    });
  it("deletes every export-log row after menus and before the account; purchases are never touched", async () => {
    const { db, order, rpc } = deletionDb({});
    const { handler } = loadHandler("delete-account", db);
    const response = await handler(deleteRequest());
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("delete_refund_records_for", { p_user: "owner" });
    expect(rpc).toHaveBeenCalledWith("delete_payment_records_for", { p_user_id: "owner" });
    expect(order.indexOf("saved_menus")).toBeLessThan(
      order.indexOf("rpc:delete_refund_records_for")
    );
    expect(order.indexOf("rpc:delete_refund_records_for")).toBeLessThan(
      order.indexOf("auth.deleteUser")
    );
    expect(order).not.toContain("menu_purchases");
    expect(order).not.toContain("payments");
  });
  it("stops with a clear error and keeps the account when export records cannot be deleted", async () => {
    const { db, order, deleteUser } = deletionDb({ refundRecordsError: { code: "XX000" } });
    const { handler } = loadHandler("delete-account", db);
    const response = await handler(deleteRequest());
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ code: "export_records_deletion_failed" });
    expect(deleteUser).not.toHaveBeenCalled();
    expect(order).not.toContain("profiles");
  });
  for (const [label, subscription, error] of [
    [
      "an active subscriber",
      {
        tier: "home_chef",
        status: "active",
        cancel_at_period_end: false,
        current_period_end: null,
      },
      "Cancel subscription first",
    ],
    [
      "a cancelled subscriber still in the paid period",
      {
        tier: "pro_host",
        status: "active",
        cancel_at_period_end: true,
        current_period_end: new Date(Date.now() + 86_400_000).toISOString(),
      },
      "Wait until billing period ends",
    ],
  ] as const)
    it(`blocks ${label} before any deletion`, async () => {
      const { db, order, deleteUser, rpc } = deletionDb({ subscription });
      const { handler } = loadHandler("delete-account", db);
      const response = await handler(deleteRequest());
      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe(error);
      expect(order).toEqual(["billing_subscriptions"]);
      expect(rpc).not.toHaveBeenCalled();
      expect(deleteUser).not.toHaveBeenCalled();
    });
});
