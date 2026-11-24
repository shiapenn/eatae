// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { OffersAndPricesTab } from "@/pages/admin/toolkits/components/OffersAndPricesTab";

const invokeMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: (...args: unknown[]) => invokeMock(...args),
    },
    rpc: vi.fn().mockResolvedValue({ error: null }),
  },
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: "en",
    t: { common: { close: "Close" } },
  }),
}));

vi.mock("@/hooks/useAdminLanguage", () => ({
  useAdminLanguage: () => ({
    guidedSync: "Guided Sync",
    guidedSyncDesc: "Sync prices",
    tier: "Tier",
    cycle: "Cycle",
    currentPrice: "Current Price",
    home_chef: "Home Chef",
    pro_host: "Pro Host",
    monthly: "Monthly",
    annual: "Annual",
    changePrice: "Change Price",
    priceDollars: "Price in USD",
    providerPriceId: "Provider Price ID",
    providerPriceIdPlaceholder: "e.g. price_1UXuf9...",
    legacySettingsPrices: "Legacy App Settings Prices",
    legacyNotUsedForCheckout: "Legacy, not used for checkout",
    changeReason: "Reason",
    changeReasonRequired: "Reason must be at least 3 characters",
    validPriceRequired: "Valid price required",
    cancel: "Cancel",
    confirm: "Confirm",
    unavailable: "Unavailable",
    synced: "Synced",
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

function setNativeInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("OffersAndPricesTab P3-WP02a2 sync-catalog list & neutral payload", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    document.body.innerHTML = "";
  });

  it("reads catalog_prices via sync-catalog list, refetches after sync, and renders legacy app_settings read-only", async () => {
    let currentCatalogRows = [
      {
        product_key: "subscription.home_chef",
        cycle: "monthly",
        currency: "USD",
        amount_cents: 999,
        provider_price_id: "price_catalog_initial_999",
        active: true,
        updated_at: "2026-11-24T00:00:00Z",
      },
    ];
    invokeMock.mockImplementation(
      async (_fn: string, opts?: { body?: Record<string, unknown> }) => {
        if (opts?.body?.action === "list") {
          return { data: { ok: true, rows: currentCatalogRows }, error: null };
        }
        currentCatalogRows = [
          {
            product_key: "subscription.home_chef",
            cycle: "monthly",
            currency: "USD",
            amount_cents: 1199,
            provider_price_id: "price_test_new_1199",
            active: true,
            updated_at: "2026-11-24T01:00:00Z",
          },
        ];
        return { data: { ok: true, synced: 1 }, error: null };
      }
    );

    const index = new Map([
      ["offers.menu_pass.enabled", { key: "offers.menu_pass.enabled", value: true, version: 1 }],
      [
        "offers.subscription.enabled",
        { key: "offers.subscription.enabled", value: true, version: 1 },
      ],
      [
        "offers.menu_pass.price_cents",
        { key: "offers.menu_pass.price_cents", value: 499, version: 1 },
      ],
      [
        "subscription.home_chef.monthly_price_cents",
        { key: "subscription.home_chef.monthly_price_cents", value: 999, version: 1 },
      ],
      [
        "subscription.home_chef.monthly_price_id",
        {
          key: "subscription.home_chef.monthly_price_id",
          value: "price_legacy_app_settings_1",
          version: 1,
        },
      ],
    ]);

    const onRefresh = vi.fn().mockResolvedValue(undefined);
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <OffersAndPricesTab
          settings={[]}
          index={index as never}
          language="en"
          onRefresh={onRefresh}
        />
      );
    });

    expect(invokeMock).toHaveBeenCalledWith("sync-catalog", {
      body: { action: "list", provider: "stripe", livemode: false },
    });
    expect(container.textContent).toContain("price_catalog_initial_999");
    expect(container.textContent).toContain("Legacy, not used for checkout");
    expect(container.textContent).toContain("price_legacy_app_settings_1");

    const guidedBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Guided Sync")
    );
    expect(guidedBtn).toBeTruthy();

    await act(async () => {
      guidedBtn!.click();
    });

    const priceInput = document.querySelector(
      'input[placeholder="e.g. 9.99"]'
    ) as HTMLInputElement | null;
    expect(priceInput).toBeTruthy();

    const priceIdInput = document.querySelector(
      'input[placeholder="e.g. price_1UXuf9..."]'
    ) as HTMLInputElement | null;
    expect(priceIdInput).toBeTruthy();
    expect(priceIdInput!.value).toBe("price_catalog_initial_999");

    const reasonInput = document.querySelector(
      'input[placeholder="Reason for price update (min 3 chars)"]'
    ) as HTMLInputElement | null;
    expect(reasonInput).toBeTruthy();

    await act(async () => {
      setNativeInputValue(priceInput!, "11.99");
      setNativeInputValue(reasonInput!, "Rotate sandbox price");
      setNativeInputValue(priceIdInput!, "");
    });

    const confirmBtn = Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Confirm"
    ) as HTMLButtonElement | undefined;
    expect(confirmBtn).toBeTruthy();
    expect(confirmBtn!.disabled).toBe(true);

    await act(async () => {
      setNativeInputValue(priceIdInput!, "price_test_new_1199");
    });
    expect(confirmBtn!.disabled).toBe(false);

    await act(async () => {
      confirmBtn!.click();
    });

    expect(invokeMock).toHaveBeenCalledWith("sync-catalog", {
      body: {
        provider: "stripe",
        livemode: false,
        entries: [
          {
            product_key: "subscription.home_chef",
            cycle: "monthly",
            currency: "USD",
            amount_cents: 1199,
            provider_price_id: "price_test_new_1199",
            active: true,
          },
        ],
        reason: "Rotate sandbox price",
      },
    });
    expect(container.textContent).toContain("price_test_new_1199");
    expect(container.textContent).toContain("$11.99 USD");

    await act(async () => {
      root.unmount();
    });
  });
});
