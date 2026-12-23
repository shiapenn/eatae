/**
 * R7 negative security tests for `delete-menu-permanently`.
 * Proves a valid JWT alone is never sufficient: ownership (menu.user_id === verified userId)
 * and deleted status are enforced in handler code before any storage cleanup or DB deletion.
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  purchaseManagementHandler,
  type ManagementDependencies,
} from "../../_shared/payments/purchase-management.ts";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const ATTACKER_ID = "22222222-2222-4222-8222-222222222222";
const MENU_ID = "33333333-3333-4333-8333-333333333333";

function makeDeps(overrides: Partial<ManagementDependencies> = {}) {
  let findMenuCalls = 0;
  let deleteMenuCalls = 0;
  let storageListCalls = 0;
  let storageRemoveCalls = 0;
  const deletedArgs: Array<[string, string]> = [];

  const deps: ManagementDependencies = {
    authenticate: async () => OWNER_ID,
    findPaidPurchase: async () => null,
    receipt: async () => null,
    findMenu: async () => {
      findMenuCalls += 1;
      return { id: MENU_ID, user_id: OWNER_ID, status: "deleted" };
    },
    deleteMenu: async (id, userId) => {
      deleteMenuCalls += 1;
      deletedArgs.push([id, userId]);
      return true;
    },
    storage: {
      list: async () => {
        storageListCalls += 1;
        return { data: [{ name: "export.pdf", id: "file-1" }], error: null };
      },
      remove: async () => {
        storageRemoveCalls += 1;
        return { error: null };
      },
    },
    warn: () => {},
    ...overrides,
  };

  return {
    deps,
    counts: () => ({
      findMenuCalls,
      deleteMenuCalls,
      storageListCalls,
      storageRemoveCalls,
      deletedArgs,
    }),
  };
}

function postJson(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://eatae.xyz/functions/v1/delete-menu-permanently", {
    method: "POST",
    headers: {
      Origin: "https://eatae.xyz",
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

Deno.test(
  "R7: rejects unauthenticated / missing JWT with 401 before any lookup or delete",
  async () => {
    const { deps, counts } = makeDeps({ authenticate: async () => null });
    const res = await purchaseManagementHandler("delete", deps)(postJson({ menuId: MENU_ID }));
    assertEquals(res.status, 401);
    assertEquals((await res.json()).error, "unauthorized");
    assertEquals(counts().findMenuCalls, 0);
    assertEquals(counts().deleteMenuCalls, 0);
    assertEquals(counts().storageListCalls, 0);
  }
);

Deno.test(
  "R7: authenticated non-owner with valid JWT (even spoofing body.userId) gets 404 and cannot delete",
  async () => {
    const { deps, counts } = makeDeps({
      authenticate: async () => ATTACKER_ID,
      findMenu: async () => ({ id: MENU_ID, user_id: OWNER_ID, status: "deleted" }),
    });
    const res = await purchaseManagementHandler(
      "delete",
      deps
    )(
      postJson(
        { menuId: MENU_ID, userId: OWNER_ID },
        { Authorization: "Bearer attacker-valid-jwt" }
      )
    );
    assertEquals(res.status, 404);
    assertEquals((await res.json()).error, "menu_not_found");
    assertEquals(counts().storageListCalls, 0);
    assertEquals(counts().storageRemoveCalls, 0);
    assertEquals(counts().deleteMenuCalls, 0);
  }
);

Deno.test(
  "R7: authenticated owner cannot permanently delete an active (non-deleted) menu",
  async () => {
    const { deps, counts } = makeDeps({
      findMenu: async () => ({ id: MENU_ID, user_id: OWNER_ID, status: "saved" }),
    });
    const res = await purchaseManagementHandler(
      "delete",
      deps
    )(postJson({ menuId: MENU_ID }, { Authorization: "Bearer owner-valid-jwt" }));
    assertEquals(res.status, 409);
    assertEquals((await res.json()).error, "menu_not_deleted");
    assertEquals(counts().storageListCalls, 0);
    assertEquals(counts().deleteMenuCalls, 0);
  }
);

Deno.test("R7: rejects malformed menuId and non-POST methods before DB access", async () => {
  const { deps, counts } = makeDeps();
  const badId = await purchaseManagementHandler(
    "delete",
    deps
  )(postJson({ menuId: "../../etc/passwd" }, { Authorization: "Bearer owner-valid-jwt" }));
  assertEquals(badId.status, 400);

  const badMethod = await purchaseManagementHandler(
    "delete",
    deps
  )(
    new Request("https://eatae.xyz/functions/v1/delete-menu-permanently", {
      method: "DELETE",
      headers: { Authorization: "Bearer owner-valid-jwt" },
    })
  );
  assertEquals(badMethod.status, 405);
  assertEquals(counts().findMenuCalls, 0);
  assertEquals(counts().deleteMenuCalls, 0);
});

Deno.test(
  "R7: authenticated owner can permanently delete their own soft-deleted menu",
  async () => {
    const { deps, counts } = makeDeps();
    const res = await purchaseManagementHandler(
      "delete",
      deps
    )(postJson({ menuId: MENU_ID }, { Authorization: "Bearer owner-valid-jwt" }));
    assertEquals(res.status, 200);
    assertEquals((await res.json()).state, "deleted");
    assertEquals(counts().storageListCalls, 1);
    assertEquals(counts().storageRemoveCalls, 1);
    assertEquals(counts().deletedArgs, [[MENU_ID, OWNER_ID]]);
  }
);
