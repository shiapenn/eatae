/**
 * R6 negative security tests for `admin-menu-content`.
 * Proves unauthenticated callers get 401 and authenticated non-admins get 403
 * before any menu or recipe read occurs.
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleAdminMenuContent, type AdminMenuContentDeps } from "../handler.ts";

const MENU_ID = "33333333-3333-4333-8333-333333333333";
const ADMIN_ID = "11111111-1111-4111-8111-111111111111";

function makeDeps(overrides: Partial<AdminMenuContentDeps> = {}) {
  let isAdminCalls = 0;
  let recordCalls = 0;
  let recipeCalls = 0;
  const deps: AdminMenuContentDeps = {
    verifyViewer: async () => ADMIN_ID,
    isAdmin: async () => {
      isAdminCalls += 1;
      return true;
    },
    record: async () => {
      recordCalls += 1;
      return { id: MENU_ID, menu_data: { dishes: [{ name: "Dish A" }] } };
    },
    recipes: async () => {
      recipeCalls += 1;
      return [{ dish_index: 0, recipe: { ingredients: ["salt"], steps: ["cook"] } }];
    },
    ...overrides,
  };
  return { deps, counts: () => ({ isAdminCalls, recordCalls, recipeCalls }) };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://eatae.xyz/functions/v1/admin-menu-content", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

Deno.test(
  "R6 admin-menu-content: rejects unauthenticated caller with 401 before role/DB checks",
  async () => {
    const { deps, counts } = makeDeps({ verifyViewer: async () => null });
    const res = await handleAdminMenuContent(post({ menuId: MENU_ID }), deps);
    assertEquals(res.status, 401);
    assertEquals((await res.json()).error, "authentication_required");
    assertEquals(counts().isAdminCalls, 0);
    assertEquals(counts().recordCalls, 0);
    assertEquals(counts().recipeCalls, 0);
  }
);

Deno.test(
  "R6 admin-menu-content: rejects authenticated non-admin with 403 before reading recipes",
  async () => {
    const { deps, counts } = makeDeps({ isAdmin: async () => false });
    const res = await handleAdminMenuContent(
      post({ menuId: MENU_ID }, { Authorization: "Bearer ordinary-user-jwt" }),
      deps
    );
    assertEquals(res.status, 403);
    assertEquals((await res.json()).error, "admin_required");
    assertEquals(counts().recordCalls, 0);
    assertEquals(counts().recipeCalls, 0);
  }
);

Deno.test(
  "R6 admin-menu-content: rejects invalid menuId with 400 and allows verified admin",
  async () => {
    const { deps, counts } = makeDeps();
    const bad = await handleAdminMenuContent(
      post({ menuId: "invalid" }, { Authorization: "Bearer admin-jwt" }),
      deps
    );
    assertEquals(bad.status, 400);
    assertEquals(counts().recordCalls, 0);

    const ok = await handleAdminMenuContent(
      post({ menuId: MENU_ID }, { Authorization: "Bearer admin-jwt" }),
      deps
    );
    assertEquals(ok.status, 200);
    assertEquals(counts().recipeCalls, 1);
  }
);
