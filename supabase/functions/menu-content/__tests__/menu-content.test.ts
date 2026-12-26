/**
 * Negative security tests for `menu-content` (verify_jwt = false; optional user JWT).
 * Proves private/unshared menus return 404 to anonymous and non-owner callers, and
 * shared menus never leak owner identifiers, private input_data, or recipes to non-owners.
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { menuContent } from "../../_shared/menu-content-service.ts";
import type { MenuRepository } from "../../_shared/menu-repository.ts";
import { handleMenuContent } from "../handler.ts";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const MENU_ID = "33333333-3333-4333-8333-333333333333";

function fakeRepo(isShared: boolean): MenuRepository {
  return {
    menu: async () => ({ id: MENU_ID, ownerId: OWNER_ID, isShared, status: "saved" }),
    record: async () => ({
      id: MENU_ID,
      user_id: OWNER_ID,
      is_shared: isShared,
      status: "saved",
      input_data: { secretNote: "private-guest-allergies" },
      menu_data: {
        dishes: [{ name: "Roast Duck", recipe: { steps: ["secret step"] } }],
      },
    }),
    recipes: async () => [{ dish_index: 0, recipe: { steps: ["secret step"] } }],
    subscription: async () => ({
      tier: "pro_host",
      status: "active",
      currentPeriodEnd: "2099-01-01T00:00:00Z",
    }),
    purchase: async () => null,
    settings: async () => new Map(),
  } as unknown as MenuRepository;
}

function post(body: unknown): Request {
  return new Request("https://eatae.xyz/functions/v1/menu-content", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

Deno.test(
  "menu-content: rejects anonymous and non-owner reads of unshared private menu with 404",
  async () => {
    const repo = fakeRepo(false);
    const anonRes = await handleMenuContent(post({ menuId: MENU_ID }), {
      verifyViewer: async () => null,
      loadContent: (viewer, id) => menuContent(repo, viewer, id),
    });
    assertEquals(anonRes.status, 404);

    const otherRes = await handleMenuContent(post({ menuId: MENU_ID }), {
      verifyViewer: async () => OTHER_ID,
      loadContent: (viewer, id) => menuContent(repo, viewer, id),
    });
    assertEquals(otherRes.status, 404);
  }
);

Deno.test(
  "menu-content: shared menu strips recipes, user_id, and input_data for anonymous and non-owner callers",
  async () => {
    const repo = fakeRepo(true);
    for (const viewer of [null, OTHER_ID]) {
      const res = await handleMenuContent(post({ menuId: MENU_ID }), {
        verifyViewer: async () => viewer,
        loadContent: (v, id) => menuContent(repo, v, id),
      });
      assertEquals(res.status, 200);
      const body = await res.json();
      assertEquals(body.access.recipe, "none");
      assertEquals(body.content.mode, "none");
      assertEquals(body.content.dishes, []);
      assertEquals(body.menu.user_id, undefined);
      assertEquals(body.menu.input_data, undefined);
      assertEquals(body.menu.menu_data.dishes[0].recipe, undefined);
    }
  }
);

Deno.test("menu-content: rejects invalid menuId with 400", async () => {
  const res = await handleMenuContent(post({ menuId: "not-uuid" }), {
    verifyViewer: async () => null,
    loadContent: async () => null,
  });
  assertEquals(res.status, 400);
});
