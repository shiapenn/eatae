/**
 * R6 negative security tests for `authorize-menu-export`.
 * Proves unauthenticated callers get 401 and non-entitled callers get 403
 * before any export approval is granted.
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleAuthorizeMenuExport, type AuthorizeMenuExportDeps } from "../handler.ts";

const MENU_ID = "33333333-3333-4333-8333-333333333333";
const USER_ID = "11111111-1111-4111-8111-111111111111";

function makeDeps(overrides: Partial<AuthorizeMenuExportDeps> = {}) {
  let authorizeCalls = 0;
  const deps: AuthorizeMenuExportDeps = {
    verifyViewer: async () => USER_ID,
    authorize: async () => {
      authorizeCalls += 1;
      return { status: 200, body: { allowed: true } };
    },
    ...overrides,
  };
  return { deps, counts: () => ({ authorizeCalls }) };
}

function post(body: unknown): Request {
  return new Request("https://eatae.xyz/functions/v1/authorize-menu-export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

Deno.test("R6 authorize-menu-export: rejects unauthenticated caller with 401", async () => {
  const { deps, counts } = makeDeps({ verifyViewer: async () => null });
  const res = await handleAuthorizeMenuExport(post({ menuId: MENU_ID }), deps);
  assertEquals(res.status, 401);
  assertEquals((await res.json()).error, "authentication_required");
  assertEquals(counts().authorizeCalls, 0);
});

Deno.test(
  "R6 authorize-menu-export: rejects invalid menuId with 400 and non-entitled user with 403",
  async () => {
    const { deps, counts } = makeDeps({
      authorize: async () => ({
        status: 403,
        body: { allowed: false, error: "menu_export_restricted" },
      }),
    });
    assertEquals((await handleAuthorizeMenuExport(post({ menuId: "bad" }), deps)).status, 400);
    assertEquals(counts().authorizeCalls, 0);

    const denied = await handleAuthorizeMenuExport(post({ menuId: MENU_ID }), deps);
    assertEquals(denied.status, 403);
    assertEquals((await denied.json()).allowed, false);
  }
);
