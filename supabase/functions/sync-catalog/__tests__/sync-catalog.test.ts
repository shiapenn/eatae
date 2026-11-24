import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { PaddlePriceNotFoundError } from "../../_shared/payments/paddle/client.ts";
import {
  handleSyncCatalog,
  hasValidProviderPriceIdPrefix,
  PriceIdInUseError,
  SYNC_CATALOG_VERSION,
  upsertCatalogEntriesWithSwap,
  type CatalogSyncEntry,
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
            findExistingByPriceIds: async () => [],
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

Deno.test(
  "sync-catalog (PJ1a): rejects provider_price_id already bound to different (product_key, cycle, currency) with 409 price_id_in_use and writes nothing",
  async () => {
    let deactivateCalls = 0;
    let upsertCalls = 0;
    const store = {
      findExistingByPriceIds: async () => [
        {
          provider_price_id: "price_shared_1",
          product_key: "subscription.home_chef",
          cycle: "monthly",
          currency: "USD",
        },
      ],
      deactivateConflictingActive: async () => {
        deactivateCalls += 1;
        return [];
      },
      upsertRows: async () => {
        upsertCalls += 1;
      },
      reactivateByIds: async () => {},
    };

    const req = new Request("https://eatae.test/sync-catalog", {
      method: "POST",
      body: JSON.stringify({
        provider: "stripe",
        livemode: false,
        entries: [
          {
            product_key: "subscription.pro_host",
            cycle: "monthly",
            currency: "USD",
            amount_cents: 1999,
            provider_price_id: "price_shared_1",
          },
        ],
      }),
    });

    const res = await handleSyncCatalog(
      req,
      makeDeps({
        upsertCatalogEntries: ({ provider, livemode, entries }) =>
          upsertCatalogEntriesWithSwap(store, { provider, livemode, entries }),
      })
    );

    assertEquals(res.status, 409);
    const body = await res.json();
    assertEquals(body.code, "price_id_in_use");
    assertEquals(deactivateCalls, 0);
    assertEquals(upsertCalls, 0);
  }
);

Deno.test(
  "sync-catalog (PJ1a): rejects provider_price_id with different cycle or currency and writes nothing",
  async () => {
    let writeCalls = 0;
    const makeStore = (existingCycle: string, existingCurrency: string) => ({
      findExistingByPriceIds: async () => [
        {
          provider_price_id: "price_existing_2",
          product_key: "subscription.home_chef",
          cycle: existingCycle,
          currency: existingCurrency,
        },
      ],
      deactivateConflictingActive: async () => {
        writeCalls += 1;
        return [];
      },
      upsertRows: async () => {
        writeCalls += 1;
      },
      reactivateByIds: async () => {},
    });

    await assertRejects(
      () =>
        upsertCatalogEntriesWithSwap(makeStore("annual", "USD"), {
          provider: "stripe",
          livemode: false,
          entries: [
            {
              productKey: "subscription.home_chef",
              cycle: "monthly",
              currency: "USD",
              amountCents: 999,
              providerPriceId: "price_existing_2",
              providerProductId: null,
              active: true,
            },
          ],
        }),
      PriceIdInUseError
    );

    await assertRejects(
      () =>
        upsertCatalogEntriesWithSwap(makeStore("monthly", "EUR"), {
          provider: "stripe",
          livemode: false,
          entries: [
            {
              productKey: "subscription.home_chef",
              cycle: "monthly",
              currency: "USD",
              amountCents: 999,
              providerPriceId: "price_existing_2",
              providerProductId: null,
              active: true,
            },
          ],
        }),
      PriceIdInUseError
    );

    assertEquals(writeCalls, 0);
  }
);

Deno.test(
  "sync-catalog (PJ1a): allows re-upserting same provider_price_id for identical (product_key, cycle, currency)",
  async () => {
    let upsertCalls = 0;
    const store = {
      findExistingByPriceIds: async () => [
        {
          provider_price_id: "price_same_slot_1",
          product_key: "subscription.home_chef",
          cycle: "monthly",
          currency: "USD",
        },
      ],
      deactivateConflictingActive: async () => [],
      upsertRows: async () => {
        upsertCalls += 1;
      },
      reactivateByIds: async () => {},
    };

    const synced = await upsertCatalogEntriesWithSwap(store, {
      provider: "stripe",
      livemode: false,
      entries: [
        {
          productKey: "subscription.home_chef",
          cycle: "monthly",
          currency: "USD",
          amountCents: 1099,
          providerPriceId: "price_same_slot_1",
          providerProductId: null,
          active: true,
        },
      ],
    });
    assertEquals(synced, 1);
    assertEquals(upsertCalls, 1);
  }
);

Deno.test(
  "sync-catalog (PJ1b): validates provider_price_id prefix by provider (stripe -> price_, paddle -> pri_)",
  async () => {
    assertEquals(hasValidProviderPriceIdPrefix("stripe", "price_123"), true);
    assertEquals(hasValidProviderPriceIdPrefix("stripe", "price_"), false);
    assertEquals(hasValidProviderPriceIdPrefix("stripe", "pri_123"), false);
    assertEquals(hasValidProviderPriceIdPrefix("paddle", "pri_01abc"), true);
    assertEquals(hasValidProviderPriceIdPrefix("paddle", "pri_"), false);
    assertEquals(hasValidProviderPriceIdPrefix("paddle", "price_123"), false);

    let upsertCalled = false;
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
            provider_price_id: "pri_wrong_prefix_1",
          },
        ],
      }),
    });
    const res = await handleSyncCatalog(
      req,
      makeDeps({
        upsertCatalogEntries: async () => {
          upsertCalled = true;
          return 1;
        },
      })
    );
    assertEquals(res.status, 400);
    const body = await res.json();
    assertEquals(body.code, "invalid_provider_price_id");
    assertEquals(upsertCalled, false);
  }
);

Deno.test(
  "sync-catalog (P3-WP02b): validates Paddle one_time, monthly, and annual prices and populates provider_product_id from remote",
  async () => {
    let capturedEntries: CatalogSyncEntry[] = [];
    const req = new Request("https://eatae.test/sync-catalog", {
      method: "POST",
      body: JSON.stringify({
        provider: "paddle",
        livemode: false,
        entries: [
          {
            product_key: "menu_pass",
            cycle: "one_time",
            currency: "USD",
            amount_cents: 499,
            provider_price_id: "pri_01mp",
          },
          {
            product_key: "subscription.home_chef",
            cycle: "monthly",
            currency: "USD",
            amount_cents: 999,
            provider_price_id: "pri_01hc_m",
          },
          {
            product_key: "subscription.pro_host",
            cycle: "annual",
            currency: "USD",
            amount_cents: 19900,
            provider_price_id: "pri_01ph_a",
            provider_product_id: "pro_01ph",
          },
        ],
      }),
    });

    const remoteMap = new Map([
      [
        "pri_01mp",
        {
          id: "pri_01mp",
          product_id: "pro_01mp",
          status: "active",
          unit_price: { amount: "499", currency_code: "USD" },
          billing_cycle: null,
          quantity: { minimum: 1, maximum: 1 },
          tax_mode: "location",
        },
      ],
      [
        "pri_01hc_m",
        {
          id: "pri_01hc_m",
          product_id: "pro_01hc",
          status: "active",
          unit_price: { amount: "999", currency_code: "USD" },
          billing_cycle: { interval: "month" as const, frequency: 1 },
          quantity: { minimum: 1, maximum: 1 },
          tax_mode: "location",
        },
      ],
      [
        "pri_01ph_a",
        {
          id: "pri_01ph_a",
          product_id: "pro_01ph",
          status: "active",
          unit_price: { amount: "19900", currency_code: "USD" },
          billing_cycle: { interval: "year" as const, frequency: 1 },
          quantity: { minimum: 1, maximum: 1 },
          tax_mode: "location",
        },
      ],
    ]);

    const res = await handleSyncCatalog(
      req,
      makeDeps({
        getPaddlePrice: async (priceId) => {
          const found = remoteMap.get(priceId);
          if (!found) throw new PaddlePriceNotFoundError(priceId);
          return found;
        },
        upsertCatalogEntries: async ({ entries }) => {
          capturedEntries = entries;
          return entries.length;
        },
      })
    );
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.synced, 3);
    assertEquals(body.version, SYNC_CATALOG_VERSION);
    assertEquals(body.version, "2026-11-24-p3-wp02b-v1");
    assertEquals(capturedEntries[0].providerProductId, "pro_01mp");
    assertEquals(capturedEntries[1].providerProductId, "pro_01hc");
    assertEquals(capturedEntries[2].providerProductId, "pro_01ph");
  }
);

Deno.test(
  "sync-catalog (P3-WP02b): returns 409 paddle_price_mismatch with details and 0 writes on status, currency, amount, cycle, product_id, or 404 mismatch",
  async () => {
    let upsertCalls = 0;
    const cases = [
      {
        name: "archived status",
        remote: {
          id: "pri_01archived",
          product_id: "pro_01hc",
          status: "archived",
          unit_price: { amount: "999", currency_code: "USD" },
          billing_cycle: { interval: "month" as const, frequency: 1 },
          quantity: { minimum: 1, maximum: 1 },
          tax_mode: "location",
        },
        expectedField: "status",
      },
      {
        name: "currency mismatch",
        remote: {
          id: "pri_01eur",
          product_id: "pro_01hc",
          status: "active",
          unit_price: { amount: "999", currency_code: "EUR" },
          billing_cycle: { interval: "month" as const, frequency: 1 },
          quantity: { minimum: 1, maximum: 1 },
          tax_mode: "location",
        },
        expectedField: "currency",
      },
      {
        name: "amount mismatch",
        remote: {
          id: "pri_01amt",
          product_id: "pro_01hc",
          status: "active",
          unit_price: { amount: "1099", currency_code: "USD" },
          billing_cycle: { interval: "month" as const, frequency: 1 },
          quantity: { minimum: 1, maximum: 1 },
          tax_mode: "location",
        },
        expectedField: "amount_cents",
      },
      {
        name: "cycle mismatch",
        remote: {
          id: "pri_01cyc",
          product_id: "pro_01hc",
          status: "active",
          unit_price: { amount: "999", currency_code: "USD" },
          billing_cycle: { interval: "month" as const, frequency: 3 },
          quantity: { minimum: 1, maximum: 1 },
          tax_mode: "location",
        },
        expectedField: "cycle",
      },
      {
        name: "quantity maximum > 1 (PR2)",
        remote: {
          id: "pri_01qty_max100",
          product_id: "pro_01hc",
          status: "active",
          unit_price: { amount: "999", currency_code: "USD" },
          billing_cycle: { interval: "month" as const, frequency: 1 },
          quantity: { minimum: 1, maximum: 100 },
          tax_mode: "location",
        },
        expectedField: "quantity_maximum",
      },
      {
        name: "quantity minimum != 1 (PR2)",
        remote: {
          id: "pri_01qty_min2",
          product_id: "pro_01hc",
          status: "active",
          unit_price: { amount: "999", currency_code: "USD" },
          billing_cycle: { interval: "month" as const, frequency: 1 },
          quantity: { minimum: 2, maximum: 2 },
          tax_mode: "location",
        },
        expectedField: "quantity_maximum",
      },
      {
        name: "quantity missing (PR2)",
        remote: {
          id: "pri_01qty_null",
          product_id: "pro_01hc",
          status: "active",
          unit_price: { amount: "999", currency_code: "USD" },
          billing_cycle: { interval: "month" as const, frequency: 1 },
          quantity: null,
          tax_mode: "location",
        },
        expectedField: "quantity_maximum",
      },
      {
        name: "not found",
        remote: null,
        expectedField: "provider_price_id",
      },
    ];

    for (const c of cases) {
      const req = new Request("https://eatae.test/sync-catalog", {
        method: "POST",
        body: JSON.stringify({
          provider: "paddle",
          livemode: false,
          entries: [
            {
              product_key: "subscription.home_chef",
              cycle: "monthly",
              currency: "USD",
              amount_cents: 999,
              provider_price_id: c.remote?.id ?? "pri_01missing",
            },
          ],
        }),
      });
      const res = await handleSyncCatalog(
        req,
        makeDeps({
          getPaddlePrice: async (priceId) => {
            if (!c.remote) throw new PaddlePriceNotFoundError(priceId);
            return c.remote;
          },
          upsertCatalogEntries: async () => {
            upsertCalls += 1;
            return 1;
          },
        })
      );
      assertEquals(res.status, 409, c.name);
      const body = await res.json();
      assertEquals(body.code, "paddle_price_mismatch", c.name);
      assertEquals(body.mismatches[0].field, c.expectedField, c.name);
    }

    assertEquals(upsertCalls, 0);
  }
);

Deno.test(
  "sync-catalog (P3-WP02b): fails closed with 503 paddle_api_unavailable and 0 writes when Paddle API client is unavailable",
  async () => {
    let upsertCalled = false;
    const req = new Request("https://eatae.test/sync-catalog", {
      method: "POST",
      body: JSON.stringify({
        provider: "paddle",
        livemode: false,
        entries: [
          {
            product_key: "subscription.home_chef",
            cycle: "monthly",
            currency: "USD",
            amount_cents: 999,
            provider_price_id: "pri_01paddle_test",
          },
        ],
      }),
    });
    const res = await handleSyncCatalog(
      req,
      makeDeps({
        upsertCatalogEntries: async () => {
          upsertCalled = true;
          return 1;
        },
      })
    );
    assertEquals(res.status, 503);
    const body = await res.json();
    assertEquals(body.code, "paddle_api_unavailable");
    assertEquals(upsertCalled, false);
  }
);

Deno.test(
  "sync-catalog (PJ1c): logs actorUserId and change reason via structured logger on success",
  async () => {
    const infoLogs: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    const req = new Request("https://eatae.test/sync-catalog", {
      method: "POST",
      body: JSON.stringify({
        provider: "stripe",
        livemode: false,
        reason: "Quarterly price update",
        entries: [
          {
            product_key: "subscription.home_chef",
            cycle: "monthly",
            currency: "USD",
            amount_cents: 999,
            provider_price_id: "price_test_log_reason",
          },
        ],
      }),
    });
    const res = await handleSyncCatalog(
      req,
      makeDeps({
        logger: {
          info: (msg, meta) => infoLogs.push({ msg, meta }),
        },
      })
    );
    assertEquals(res.status, 200);
    assertEquals(infoLogs.length, 1);
    assertEquals(infoLogs[0].msg, "catalog_synced");
    assertEquals(infoLogs[0].meta?.reason, "Quarterly price update");
    assertEquals(infoLogs[0].meta?.actorUserId, "admin-1");
  }
);

Deno.test("sync-catalog (P3-WP02a2 list): non-admin returns 403", async () => {
  const req = new Request("https://eatae.test/sync-catalog", {
    method: "POST",
    body: JSON.stringify({ action: "list", provider: "stripe", livemode: false }),
  });
  const res = await handleSyncCatalog(
    req,
    makeDeps({
      authenticateAdmin: async () => ({ status: "forbidden" }),
      listCatalogEntries: async () => [],
    })
  );
  assertEquals(res.status, 403);
});

Deno.test("sync-catalog (P3-WP02a2 list): returns catalog_prices rows for admin", async () => {
  const sampleRows = [
    {
      product_key: "subscription.home_chef" as const,
      cycle: "monthly" as const,
      currency: "USD",
      amount_cents: 999,
      provider_price_id: "price_list_hc_m",
      active: true,
      updated_at: "2026-11-24T00:00:00Z",
    },
    {
      product_key: "subscription.pro_host" as const,
      cycle: "annual" as const,
      currency: "USD",
      amount_cents: 19900,
      provider_price_id: "price_list_ph_a",
      active: true,
      updated_at: "2026-11-24T00:00:00Z",
    },
  ];
  let capturedParams: { provider: string; livemode: boolean } | null = null;
  const req = new Request("https://eatae.test/sync-catalog", {
    method: "POST",
    body: JSON.stringify({ action: "list", provider: "stripe", livemode: false }),
  });
  const res = await handleSyncCatalog(
    req,
    makeDeps({
      listCatalogEntries: async (params) => {
        capturedParams = params;
        return sampleRows;
      },
    })
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.ok, true);
  assertEquals(body.provider, "stripe");
  assertEquals(body.livemode, false);
  assertEquals(body.rows, sampleRows);
  assertEquals(capturedParams, { provider: "stripe", livemode: false });
});

Deno.test("sync-catalog (P3-WP02a2 list): invalid provider returns 400", async () => {
  const req = new Request("https://eatae.test/sync-catalog", {
    method: "POST",
    body: JSON.stringify({ action: "list", provider: "unknown_psp", livemode: false }),
  });
  const res = await handleSyncCatalog(
    req,
    makeDeps({
      listCatalogEntries: async () => [],
    })
  );
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.code, "invalid_provider");
});
