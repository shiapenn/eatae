import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  handleSyncCatalog,
  upsertCatalogEntriesWithSwap,
  type SyncCatalogDeps,
} from "../handler.ts";

function makeDeps(overrides: Partial<SyncCatalogDeps> = {}): SyncCatalogDeps {
  return {
    authenticateAdmin: async () => ({ status: "ok", userId: "admin-1" }),
    upsertCatalogEntries: async ({ entries }) => entries.length,
    ...overrides,
  };
}

Deno.test("sync-catalog: admin upserts valid neutral entries and forwards reason", async () => {
  let capturedReason: string | undefined;
  let capturedKey = "";
  let capturedCycle = "";
  const req = new Request("https://eatae.test/sync-catalog", {
    method: "POST",
    body: JSON.stringify({
      provider: "stripe",
      livemode: false,
      reason: "Update Home Chef monthly sandbox price",
      entries: [
        {
          product_key: "subscription.home_chef",
          cycle: "monthly",
          currency: "USD",
          amount_cents: 999,
          provider_price_id: "price_test_home_monthly",
        },
      ],
    }),
  });
  const res = await handleSyncCatalog(
    req,
    makeDeps({
      upsertCatalogEntries: async ({ entries, reason }) => {
        capturedReason = reason;
        capturedKey = entries[0].productKey;
        capturedCycle = entries[0].cycle;
        return entries.length;
      },
    })
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.synced, 1);
  assertEquals(capturedKey, "subscription.home_chef");
  assertEquals(capturedCycle, "monthly");
  assertEquals(capturedReason, "Update Home Chef monthly sandbox price");
});

Deno.test("sync-catalog: accepts menu_pass with one_time cycle", async () => {
  const req = new Request("https://eatae.test/sync-catalog", {
    method: "POST",
    body: JSON.stringify({
      provider: "stripe",
      livemode: false,
      entries: [
        {
          product_key: "menu_pass",
          cycle: "one_time",
          currency: "USD",
          amount_cents: 499,
          provider_price_id: "price_test_menu_pass",
        },
      ],
    }),
  });
  const res = await handleSyncCatalog(req, makeDeps());
  assertEquals(res.status, 200);
});

Deno.test("sync-catalog (negative): rejects mismatched product_key and cycle", async () => {
  const req = new Request("https://eatae.test/sync-catalog", {
    method: "POST",
    body: JSON.stringify({
      provider: "stripe",
      livemode: false,
      entries: [
        {
          product_key: "menu_pass",
          cycle: "monthly",
          currency: "USD",
          amount_cents: 499,
          provider_price_id: "price_test_bad_cycle",
        },
      ],
    }),
  });
  const res = await handleSyncCatalog(req, makeDeps());
  assertEquals(res.status, 400);
});

Deno.test("sync-catalog (negative): rejects missing provider_price_id", async () => {
  const req = new Request("https://eatae.test/sync-catalog", {
    method: "POST",
    body: JSON.stringify({
      provider: "stripe",
      livemode: false,
      entries: [
        {
          product_key: "subscription.home_chef",
          cycle: "monthly",
          currency: "USD",
          amount_cents: 999,
        },
      ],
    }),
  });
  const res = await handleSyncCatalog(req, makeDeps());
  assertEquals(res.status, 400);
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
            product_key: "menu_pass",
            cycle: "one_time",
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

Deno.test(
  "sync-catalog (negative): legacy payload shape (kind/tier/billing_cycle) is rejected with 400",
  async () => {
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
            provider_price_id: "price_legacy_1",
          },
        ],
      }),
    });
    const res = await handleSyncCatalog(req, makeDeps());
    assertEquals(res.status, 400);
    const body = await res.json();
    assertEquals(body.code, "invalid_catalog_entry");
  }
);

Deno.test(
  "sync-catalog swap rollback: re-activates exactly the deactivated row IDs and rethrows when upsert fails",
  async () => {
    const reactivatedIds: string[][] = [];
    await assertRejects(
      () =>
        upsertCatalogEntriesWithSwap(
          {
            deactivateConflictingActive: async ({ entry }) =>
              entry.productKey === "subscription.home_chef" ? ["row-old-hc-1"] : ["row-old-ph-2"],
            upsertRows: async () => {
              throw new Error("simulated_upsert_failure");
            },
            reactivateByIds: async (ids) => {
              reactivatedIds.push(ids);
            },
          },
          {
            provider: "stripe",
            livemode: false,
            entries: [
              {
                productKey: "subscription.home_chef",
                cycle: "monthly",
                currency: "USD",
                amountCents: 1099,
                providerPriceId: "price_new_hc_1",
                providerProductId: null,
                active: true,
              },
              {
                productKey: "subscription.pro_host",
                cycle: "monthly",
                currency: "USD",
                amountCents: 2099,
                providerPriceId: "price_new_ph_2",
                providerProductId: null,
                active: true,
              },
            ],
          }
        ),
      Error,
      "simulated_upsert_failure"
    );
    assertEquals(reactivatedIds, [["row-old-hc-1", "row-old-ph-2"]]);
  }
);
