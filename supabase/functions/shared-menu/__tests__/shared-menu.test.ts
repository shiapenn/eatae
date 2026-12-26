/**
 * Negative security tests for `shared-menu` (verify_jwt = false; public overview endpoint).
 * Proves unshared/deleted menus return 404 and shared menus strip user_id, input_data, and recipes.
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleSharedMenu, type SharedMenuRepository } from "../handler.ts";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const MENU_ID = "33333333-3333-4333-8333-333333333333";

function makeRepo(isShared: boolean, status: "saved" | "deleted" = "saved"): SharedMenuRepository {
  return {
    menu: async () => ({ id: MENU_ID, ownerId: OWNER_ID, isShared, status }),
    subscription: async () => null,
    purchase: async () => null,
    record: async () => ({
      id: MENU_ID,
      user_id: OWNER_ID,
      is_shared: isShared,
      status,
      input_data: { privateNotes: "secret" },
      menu_data: { dishes: [{ name: "Truffle Risotto", recipe: { steps: ["secret"] } }] },
    }),
    settings: async () =>
      new Map([
        [
          "sharing.public_base_url",
          { key: "sharing.public_base_url", value: "https://eatae.xyz/", version: 1 },
        ],
      ]),
  };
}

function post(body: unknown): Request {
  return new Request("https://eatae.xyz/functions/v1/shared-menu", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

Deno.test(
  "shared-menu: returns 404 for unshared or deleted menus and 400 for invalid UUID",
  async () => {
    assertEquals(
      (await handleSharedMenu(post({ menuId: MENU_ID }), () => makeRepo(false))).status,
      404
    );
    assertEquals(
      (await handleSharedMenu(post({ menuId: MENU_ID }), () => makeRepo(true, "deleted"))).status,
      404
    );
    assertEquals(
      (await handleSharedMenu(post({ menuId: "bad" }), () => makeRepo(true))).status,
      400
    );
  }
);

Deno.test(
  "shared-menu: shared saved menu returns whitelisted overview only (no user_id, input_data, or recipes)",
  async () => {
    const res = await handleSharedMenu(post({ menuId: MENU_ID }), () => makeRepo(true, "saved"));
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.menu.user_id, undefined);
    assertEquals(body.menu.input_data, undefined);
    assertEquals(body.menu.menu_data.dishes[0].recipe, undefined);
  }
);
