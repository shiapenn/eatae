import { describe, expect, it, vi } from "vitest";
import {
  MenuRepository,
  RepositoryUnavailableError,
} from "../../supabase/functions/_shared/menu-repository";
import { createAccessResolver } from "../../supabase/functions/_shared/resolver";

const BASE_URL = "https://entitlement.example.invalid";
const SERVICE_KEY = "test-service-key";
const USER_ID = "user-owner-1";
const MENU_ID = "menu-1";

interface MockTables {
  saved_menus?: Record<string, unknown>[];
  app_settings?: Record<string, unknown>[];
  payments?: Record<string, unknown>[];
  billing_subscriptions?: Record<string, unknown>[];
  // Legacy tables: populated in legacy-only denial test to prove they are never queried.
  menu_purchases?: Record<string, unknown>[];
  subscriptions?: Record<string, unknown>[];
}

function createMockTransport(tables: MockTables) {
  const requestedTables: string[] = [];
  const requestedUrls: string[] = [];

  const defaultSettings = [
    { key: "offers.subscription.enabled", value: true, version: 1 },
    { key: "offers.menu_pass.enabled", value: true, version: 1 },
  ];
  const defaultMenus = [
    {
      id: MENU_ID,
      user_id: USER_ID,
      is_shared: false,
      status: "saved",
    },
  ];

  const data: Record<string, Record<string, unknown>[]> = {
    saved_menus: tables.saved_menus ?? defaultMenus,
    app_settings: tables.app_settings ?? defaultSettings,
    payments: tables.payments ?? [],
    billing_subscriptions: tables.billing_subscriptions ?? [],
    menu_purchases: tables.menu_purchases ?? [],
    subscriptions: tables.subscriptions ?? [],
  };

  const transport = vi.fn(async (input: RequestInfo | URL) => {
    const urlStr = typeof input === "string" ? input : input.toString();
    requestedUrls.push(urlStr);
    const parsed = new URL(urlStr);
    const table = parsed.pathname.replace(/^\/rest\/v1\//, "");
    requestedTables.push(table);
    const rows = data[table] ?? [];
    return new Response(JSON.stringify(rows), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  return { transport, requestedTables, requestedUrls };
}

describe("WP-3 MenuRepository entitlement source of truth", () => {
  it("grants full recipes and clean unlimited PDF export for a paid Menu Pass in payments", async () => {
    const { transport, requestedTables, requestedUrls } = createMockTransport({
      payments: [
        {
          user_id: USER_ID,
          menu_id: MENU_ID,
          kind: "menu_pass",
          status: "paid",
        },
      ],
    });

    const repo = new MenuRepository(BASE_URL, SERVICE_KEY, transport as unknown as typeof fetch);
    const resolve = createAccessResolver(repo, () => Date.parse("2026-06-01T00:00:00Z"));
    const decision = await resolve(USER_ID, MENU_ID);

    expect(decision).toEqual({
      role: "owner",
      overview: true,
      recipe: "full",
      pdf: "clean",
      pdfQuota: "unlimited",
      tier: "free",
      reason: "paid_menu",
    });
    expect(requestedTables).toContain("payments");
    expect(requestedTables).not.toContain("menu_purchases");
    expect(requestedTables).not.toContain("subscriptions");
    const paymentsUrl = requestedUrls.find((u) => u.includes("/rest/v1/payments?"));
    expect(paymentsUrl).toContain("kind=eq.menu_pass");
    expect(paymentsUrl).toContain("status=eq.paid");
  });

  it("grants full recipes and clean tier-quota PDF export for active home_chef in billing_subscriptions", async () => {
    const { transport, requestedTables } = createMockTransport({
      billing_subscriptions: [
        {
          tier: "home_chef",
          status: "active",
          current_period_end: "2026-07-01T00:00:00Z",
        },
      ],
    });

    const repo = new MenuRepository(BASE_URL, SERVICE_KEY, transport as unknown as typeof fetch);
    const resolve = createAccessResolver(repo, () => Date.parse("2026-06-01T00:00:00Z"));
    const decision = await resolve(USER_ID, MENU_ID);

    expect(decision).toEqual({
      role: "owner",
      overview: true,
      recipe: "full",
      pdf: "clean",
      pdfQuota: "tier",
      tier: "home_chef",
      reason: "subscription",
    });
    expect(requestedTables).toContain("payments");
    expect(requestedTables).toContain("billing_subscriptions");
    expect(requestedTables).not.toContain("menu_purchases");
    expect(requestedTables).not.toContain("subscriptions");
  });

  it("grants full recipes and clean tier-quota PDF export for active pro_host in billing_subscriptions", async () => {
    const { transport, requestedTables } = createMockTransport({
      billing_subscriptions: [
        {
          tier: "pro_host",
          status: "active",
          current_period_end: "2026-07-01T00:00:00Z",
        },
      ],
    });

    const repo = new MenuRepository(BASE_URL, SERVICE_KEY, transport as unknown as typeof fetch);
    const resolve = createAccessResolver(repo, () => Date.parse("2026-06-01T00:00:00Z"));
    const decision = await resolve(USER_ID, MENU_ID);

    expect(decision).toEqual({
      role: "owner",
      overview: true,
      recipe: "full",
      pdf: "clean",
      pdfQuota: "tier",
      tier: "pro_host",
      reason: "subscription",
    });
    expect(requestedTables).toContain("payments");
    expect(requestedTables).toContain("billing_subscriptions");
    expect(requestedTables).not.toContain("menu_purchases");
    expect(requestedTables).not.toContain("subscriptions");
  });

  it("returns teaser recipes and gated PDF for a free owner with no payments or billing_subscriptions", async () => {
    const { transport, requestedTables } = createMockTransport({
      payments: [],
      billing_subscriptions: [],
    });

    const repo = new MenuRepository(BASE_URL, SERVICE_KEY, transport as unknown as typeof fetch);
    const resolve = createAccessResolver(repo, () => Date.parse("2026-06-01T00:00:00Z"));
    const decision = await resolve(USER_ID, MENU_ID);

    expect(decision).toEqual({
      role: "owner",
      overview: true,
      recipe: "teaser",
      pdf: "none",
      pdfQuota: "none",
      tier: "free",
      reason: "free_owner",
    });
    expect(requestedTables).toContain("payments");
    expect(requestedTables).toContain("billing_subscriptions");
    expect(requestedTables).not.toContain("menu_purchases");
    expect(requestedTables).not.toContain("subscriptions");
  });

  it("denies access and never queries legacy menu_purchases or subscriptions when only legacy rows exist", async () => {
    const { transport, requestedTables } = createMockTransport({
      payments: [],
      billing_subscriptions: [],
      menu_purchases: [
        {
          user_id: USER_ID,
          menu_id: MENU_ID,
          status: "paid",
        },
      ],
      subscriptions: [
        {
          user_id: USER_ID,
          tier: "pro_host",
          status: "active",
          current_period_end: "2026-07-01T00:00:00Z",
        },
      ],
    });

    const repo = new MenuRepository(BASE_URL, SERVICE_KEY, transport as unknown as typeof fetch);
    const resolve = createAccessResolver(repo, () => Date.parse("2026-06-01T00:00:00Z"));
    const decision = await resolve(USER_ID, MENU_ID);

    expect(requestedTables).not.toContain("menu_purchases");
    expect(requestedTables).not.toContain("subscriptions");
    expect(decision).toEqual({
      role: "owner",
      overview: true,
      recipe: "teaser",
      pdf: "none",
      pdfQuota: "none",
      tier: "free",
      reason: "free_owner",
    });
  });

  it("handles paused, expired, and ended billing_subscriptions statuses as non-entitled without 503", async () => {
    for (const status of ["paused", "expired", "ended"] as const) {
      const { transport } = createMockTransport({
        billing_subscriptions: [
          {
            tier: "pro_host",
            status,
            current_period_end: "2026-07-01T00:00:00Z",
          },
        ],
      });

      const repo = new MenuRepository(BASE_URL, SERVICE_KEY, transport as unknown as typeof fetch);
      const resolve = createAccessResolver(repo, () => Date.parse("2026-06-01T00:00:00Z"));
      const decision = await resolve(USER_ID, MENU_ID);

      expect(decision.recipe).toBe("teaser");
      expect(decision.pdf).toBe("none");
      expect(decision.reason).toBe("free_owner");
    }
  });

  it("still throws RepositoryUnavailableError for truly invalid subscription status values", async () => {
    const { transport } = createMockTransport({
      billing_subscriptions: [
        {
          tier: "pro_host",
          status: "corrupted_unknown",
          current_period_end: null,
        },
      ],
    });

    const repo = new MenuRepository(BASE_URL, SERVICE_KEY, transport as unknown as typeof fetch);
    await expect(repo.subscription(USER_ID)).rejects.toThrow(RepositoryUnavailableError);
  });
});
