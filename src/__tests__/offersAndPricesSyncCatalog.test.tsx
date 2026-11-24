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

describe("OffersAndPricesTab P3-WP02a sync-catalog neutral payload", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue({ data: { ok: true, synced: 1 }, error: null });
    document.body.innerHTML = "";
  });

  it("requires provider_price_id and invokes sync-catalog with product_key, cycle, provider_price_id, and reason", async () => {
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
          value: "price_1UXuf9FuRDRxvkauLjVfbNB2",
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

    const guidedBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Guided Sync")
    );
    expect(guidedBtn).toBeTruthy();

    await act(async () => {
      guidedBtn!.click();
    });

    const priceIdInput = document.querySelector(
      'input[placeholder="e.g. price_1UXuf9..."]'
    ) as HTMLInputElement | null;
    expect(priceIdInput).toBeTruthy();
    expect(priceIdInput!.value).toBe("price_1UXuf9FuRDRxvkauLjVfbNB2");

    const reasonInput = document.querySelector(
      'input[placeholder="Reason for price update (min 3 chars)"]'
    ) as HTMLInputElement | null;
    expect(reasonInput).toBeTruthy();

    await act(async () => {
      setNativeInputValue(reasonInput!, "Rotate sandbox price");
      setNativeInputValue(priceIdInput!, "");
    });

    const confirmBtn = Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Confirm"
    ) as HTMLButtonElement | undefined;
    expect(confirmBtn).toBeTruthy();
    expect(confirmBtn!.disabled).toBe(true);

    await act(async () => {
      setNativeInputValue(priceIdInput!, "price_test_new_999");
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
            amount_cents: 999,
            provider_price_id: "price_test_new_999",
            active: true,
          },
        ],
        reason: "Rotate sandbox price",
      },
    });

    await act(async () => {
      root.unmount();
    });
  });
});
