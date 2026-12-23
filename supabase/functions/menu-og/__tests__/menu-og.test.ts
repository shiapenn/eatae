/**
 * Negative security tests for `menu-og` (verify_jwt = false; public crawler HTML shell).
 * Proves unshared, deleted, or malformed menu IDs return 404 HTML without leaking private titles.
 */
import { assert, assertEquals, assertFalse } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleMenuOg, type MenuOgRepository } from "../handler.ts";

const MENU_ID = "33333333-3333-4333-8333-333333333333";

function makeRepo(record: Record<string, unknown> | null): MenuOgRepository {
  return {
    settings: async () =>
      new Map([
        [
          "sharing.public_base_url",
          { key: "sharing.public_base_url", value: "https://eatae.xyz/", version: 1 },
        ],
      ]),
    record: async () => record,
  };
}

Deno.test(
  "menu-og: returns 404 without leaking title for unshared or deleted menus and invalid UUIDs",
  async () => {
    const unshared = await handleMenuOg(
      new Request(`https://eatae.xyz/functions/v1/menu-og/${MENU_ID}`),
      () =>
        makeRepo({
          id: MENU_ID,
          is_shared: false,
          status: "saved",
          carte_blanche_phrase: "SECRET PRIVATE DINNER",
        })
    );
    assertEquals(unshared.status, 404);
    const unsharedHtml = await unshared.text();
    assertFalse(unsharedHtml.includes("SECRET PRIVATE DINNER"));

    const deleted = await handleMenuOg(
      new Request(`https://eatae.xyz/functions/v1/menu-og/${MENU_ID}`),
      () =>
        makeRepo({
          id: MENU_ID,
          is_shared: true,
          status: "deleted",
          carte_blanche_phrase: "DELETED SECRET MENU",
        })
    );
    assertEquals(deleted.status, 404);
    assertFalse((await deleted.text()).includes("DELETED SECRET MENU"));

    const badUuid = await handleMenuOg(
      new Request("https://eatae.xyz/functions/v1/menu-og/not-a-uuid"),
      () => makeRepo(null)
    );
    assertEquals(badUuid.status, 404);
  }
);

Deno.test("menu-og: escapes HTML in shared saved menu titles", async () => {
  const ok = await handleMenuOg(
    new Request(`https://eatae.xyz/functions/v1/menu-og/${MENU_ID}`),
    () =>
      makeRepo({
        id: MENU_ID,
        is_shared: true,
        status: "saved",
        carte_blanche_phrase: "<script>alert(1)</script> Feast",
        menu_data: { dishes: [{ name: "Braised Short Rib" }] },
      })
  );
  assertEquals(ok.status, 200);
  const html = await ok.text();
  assertFalse(html.includes("<script>alert(1)</script>"));
  assert(html.includes("&lt;script&gt;alert(1)&lt;/script&gt; Feast"));
});
