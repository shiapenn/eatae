import { assertEquals } from "https://deno.land/std@0.224.0/assert/assert_equals.ts";
import { handleSyncCatalog, type SyncCatalogDeps } from "../handler.ts";

function makeDeps(overrides: Partial<SyncCatalogDeps> = {}): SyncCatalogDeps {
  return {
    authenticateAdmin: async () => ({ status: "ok", userId: "admin-1" }),
    upsertCatalogEntries: async ({ entries }) => entries.length,
    ...overrides,
  };
}

Deno.test("sync-catalog: admin upserts valid entries", async () => {
  const req = new Request("https://eatae.test/sync-catalog", {
    method: "POST",
    body: JSON.stringify({
      provider: "stripe",
      livemode: false,
      entries: [
        {
          kind: "subscription",
          tier: "home_chef",
          billing_cycle: "monthly",
          currency: "USD",
          amount_cents: 999,
          provider_price_id: "price_test_home_monthly",
        },
      ],
    }),
  });
  const res = await handleSyncCatalog(req, makeDeps());
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.synced, 1);
});

Deno.test("sync-catalog (negative): non-admin returns 403", async () => {
  const req = new Request("https://eatae.test/sync-catalog", {
    method: "POST",
    body: JSON.stringify({ provider: "stripe", livemode: false, entries: [] }),
  });
  const res = await handleSyncCatalog(
    req,
    makeDeps({ authenticateAdmin: async () => ({ status: "forbidden" }) })
  );
  assertEquals(res.status, 403);
});

Deno.test(
  "sync-catalog (negative): zero or missing amount_cents returns 400 (no silent default)",
  async () => {
    const req = new Request("https://eatae.test/sync-catalog", {
      method: "POST",
      body: JSON.stringify({
        provider: "stripe",
        livemode: false,
        entries: [
          {
            kind: "menu_pass",
            currency: "USD",
            amount_cents: 0,
            provider_price_id: "price_test_pass",
          },
        ],
      }),
    });
    const res = await handleSyncCatalog(req, makeDeps());
    assertEquals(res.status, 400);
  }
);
