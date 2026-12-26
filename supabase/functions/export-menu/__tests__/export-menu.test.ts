/**
 * R6 negative security tests for `export-menu` (paid PDF renderer).
 * Proves unauthenticated callers, publishable keys, free-tier users, and non-owners
 * are rejected (401/403) before any menu read, headless browser render, or storage upload.
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { verifiedViewer } from "../../_shared/menu-runtime.ts";
import { handleExportMenu, type ExportMenuDeps, type ExportMenuRepository } from "../handler.ts";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const MENU_ID = "33333333-3333-4333-8333-333333333333";

function makeRepo(overrides: Partial<ExportMenuRepository> = {}): ExportMenuRepository {
  return {
    menu: async () => ({ id: MENU_ID, ownerId: OWNER_ID, isShared: true, status: "saved" }),
    subscription: async () => ({ tier: "free", status: "active", currentPeriodEnd: null }),
    purchase: async () => null,
    settings: async () =>
      new Map([
        [
          "sharing.public_base_url",
          { key: "sharing.public_base_url", value: "https://eatae.xyz/", version: 1 },
        ],
        [
          "offers.subscription.enabled",
          { key: "offers.subscription.enabled", value: true, version: 1 },
        ],
        ["offers.menu_pass.enabled", { key: "offers.menu_pass.enabled", value: true, version: 1 }],
      ]),
    ...overrides,
  };
}

function makeDeps(
  overrides: Partial<ExportMenuDeps> = {},
  repoOverrides: Partial<ExportMenuRepository> = {}
) {
  let renderCalls = 0;
  let storeCalls = 0;
  let menuLoadCalls = 0;

  const repo = makeRepo(repoOverrides);
  const deps: ExportMenuDeps = {
    verifyViewer: async () => OWNER_ID,
    repository: () => repo,
    loadWeeklyPdfUsage: async () => ({ data: null, error: null }),
    loadSavedMenu: async () => {
      menuLoadCalls += 1;
      return { data: null, error: null };
    },
    loadRecipes: async () => ({ data: [], error: null }),
    isRendererAvailable: () => true,
    renderPdf: async () => {
      renderCalls += 1;
      return { data: new Uint8Array([1, 2, 3]), durationMs: 10, rendererName: "mock" };
    },
    storeAndSignPdf: async () => {
      storeCalls += 1;
      return "https://signed.example/export.pdf";
    },
    removeStoredPdf: async () => {},
    rpc: async () => ({ data: { allowed: true }, error: null }),
    ...overrides,
  };

  return { deps, counts: () => ({ renderCalls, storeCalls, menuLoadCalls }) };
}

function postJson(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://eatae.xyz/functions/v1/export-menu", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

Deno.test(
  "R6 export-menu: rejects missing Authorization with 401 and never invokes renderer",
  async () => {
    let authFetchCalls = 0;
    const { deps, counts } = makeDeps({
      verifyViewer: (req) =>
        verifiedViewer(req, "https://example.invalid", "sb_publishable_test", async () => {
          authFetchCalls += 1;
          return new Response("{}", { status: 401 });
        }),
    });
    const res = await handleExportMenu(postJson({ menuId: MENU_ID }), deps);
    assertEquals(res.status, 401);
    assertEquals((await res.json()).error, "authentication_required");
    assertEquals(authFetchCalls, 0);
    assertEquals(counts().menuLoadCalls, 0);
    assertEquals(counts().renderCalls, 0);
    assertEquals(counts().storeCalls, 0);
  }
);

Deno.test("R6/R8 export-menu: rejects sb_publishable_* key sent as Bearer with 401", async () => {
  let authFetchCalls = 0;
  const { deps, counts } = makeDeps({
    verifyViewer: (req) =>
      verifiedViewer(req, "https://example.invalid", "sb_publishable_test", async () => {
        authFetchCalls += 1;
        return new Response("{}", { status: 401 });
      }),
  });
  const res = await handleExportMenu(
    postJson({ menuId: MENU_ID }, { Authorization: "Bearer sb_publishable_fake_key" }),
    deps
  );
  assertEquals(res.status, 401);
  assertEquals(authFetchCalls, 0);
  assertEquals(counts().renderCalls, 0);
});

Deno.test(
  "R6 export-menu: rejects free-tier owner without Menu Pass with 403 before rendering",
  async () => {
    const { deps, counts } = makeDeps(
      { verifyViewer: async () => OWNER_ID },
      {
        subscription: async () => ({ tier: "free", status: "active", currentPeriodEnd: null }),
        purchase: async () => null,
      }
    );
    const res = await handleExportMenu(
      postJson({ menuId: MENU_ID }, { Authorization: "Bearer user-jwt" }),
      deps
    );
    assertEquals(res.status, 403);
    assertEquals((await res.json()).error, "menu_export_restricted");
    assertEquals(counts().menuLoadCalls, 0);
    assertEquals(counts().renderCalls, 0);
    assertEquals(counts().storeCalls, 0);
  }
);

Deno.test(
  "R6 export-menu: rejects subscribed non-owner trying to export another user's shared menu",
  async () => {
    const { deps, counts } = makeDeps(
      { verifyViewer: async () => OTHER_USER_ID },
      {
        menu: async () => ({ id: MENU_ID, ownerId: OWNER_ID, isShared: true, status: "saved" }),
        subscription: async () => ({
          tier: "pro_host",
          status: "active",
          currentPeriodEnd: "2099-01-01T00:00:00Z",
        }),
      }
    );
    const res = await handleExportMenu(
      postJson({ menuId: MENU_ID }, { Authorization: "Bearer other-pro-jwt" }),
      deps
    );
    assertEquals(res.status, 403);
    assertEquals((await res.json()).error, "menu_export_restricted");
    assertEquals(counts().menuLoadCalls, 0);
    assertEquals(counts().renderCalls, 0);
    assertEquals(counts().storeCalls, 0);
  }
);

Deno.test("R6 export-menu: rejects invalid menuId with 400 and non-POST with 405", async () => {
  const { deps, counts } = makeDeps();
  assertEquals((await handleExportMenu(postJson({ menuId: "not-a-uuid" }), deps)).status, 400);
  assertEquals(
    (
      await handleExportMenu(
        new Request("https://eatae.xyz/functions/v1/export-menu", { method: "GET" }),
        deps
      )
    ).status,
    405
  );
  assertEquals(counts().renderCalls, 0);
});
