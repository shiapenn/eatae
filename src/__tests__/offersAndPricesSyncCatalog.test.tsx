// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { OffersAndPricesTab } from "@/pages/admin/toolkits/components/OffersAndPricesTab";

vi.mock("@/components/ui/select", () => {
  const Select = ({
    value,
    onValueChange,
    children,
  }: {
    value?: string;
    onValueChange?: (v: string) => void;
    children: ReactNode;
  }) => {
    const triggerMatch = Array.isArray(children)
      ? children.find((c) => c && typeof c === "object" && "props" in c && c.props?.id)
      : null;
    const triggerId = triggerMatch?.props?.id as string | undefined;
    const triggerLabel = triggerMatch?.props?.["aria-label"] as string | undefined;
    return (
      <select
        id={triggerId}
        aria-label={triggerLabel}
        value={value}
        onChange={(e) => onValueChange?.(e.target.value)}
      >
        {children}
      </select>
    );
  };
  const SelectTrigger = () => null;
  const SelectValue = () => null;
  const SelectContent = ({ children }: { children: ReactNode }) => <>{children}</>;
  const SelectItem = ({ value, children }: { value: string; children: ReactNode }) => (
    <option value={value}>{children}</option>
  );
  return { Select, SelectTrigger, SelectValue, SelectContent, SelectItem };
});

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
    guidedSync: "Register catalog price",
    guidedSyncDesc:
      "Registers an existing provider price ID in the Eatae catalog. Does not create or change prices at the payment provider.",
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
    synced: "Catalog price registered successfully",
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

  it("reads catalog_prices via sync-catalog list, edits subscription and menu_pass via sync-catalog, and omits legacy app_settings card", async () => {
    let currentCatalogRows = [
      {
        product_key: "menu_pass",
        cycle: "one_time",
        currency: "USD",
        amount_cents: 599,
        provider_price_id: "price_catalog_mp_599",
        active: true,
        updated_at: "2026-11-24T00:00:00Z",
      },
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
        const entries = (opts?.body?.entries as Array<Record<string, unknown>>) ?? [];
        const entry = entries[0];
        if (entry?.product_key === "menu_pass") {
          currentCatalogRows = currentCatalogRows.map((r) =>
            r.product_key === "menu_pass"
              ? {
                  ...r,
                  amount_cents: Number(entry.amount_cents),
                  provider_price_id: String(entry.provider_price_id),
                }
              : r
          );
        } else {
          currentCatalogRows = currentCatalogRows.map((r) =>
            r.product_key === "subscription.home_chef"
              ? {
                  ...r,
                  amount_cents: Number(entry.amount_cents),
                  provider_price_id: String(entry.provider_price_id),
                }
              : r
          );
        }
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
      body: { action: "list", provider: "paddle", livemode: true },
    });
    expect(container.textContent).toContain("price_catalog_initial_999");
    expect(container.textContent).toContain("price_catalog_mp_599");
    expect(container.textContent).toContain("$5.99");
    expect(container.textContent).not.toContain("Legacy App Settings Prices");
    expect(container.textContent).not.toContain("price_legacy_app_settings_1");

    // 1. Edit Menu Pass via sync-catalog (product_key: "menu_pass", cycle: "one_time")
    const changePriceBtns = Array.from(container.querySelectorAll("button")).filter((b) =>
      b.textContent?.includes("Change Price")
    );
    expect(changePriceBtns.length).toBeGreaterThan(0);

    await act(async () => {
      changePriceBtns[0].click();
    });

    const mpPriceInput = document.querySelector(
      'input[placeholder="e.g. 9.99"]'
    ) as HTMLInputElement | null;
    const mpPriceIdInput = document.querySelector(
      'input[placeholder="e.g. price_1UXuf9..."]'
    ) as HTMLInputElement | null;
    const mpReasonInput = document.querySelector(
      'input[placeholder="Reason for price update (min 3 chars)"]'
    ) as HTMLInputElement | null;
    expect(mpPriceIdInput?.value).toBe("price_catalog_mp_599");

    await act(async () => {
      setNativeInputValue(mpPriceInput!, "6.99");
      setNativeInputValue(mpPriceIdInput!, "price_test_mp_699");
      setNativeInputValue(mpReasonInput!, "Update Menu Pass catalog price");
    });

    const mpConfirmBtn = Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Confirm"
    ) as HTMLButtonElement | undefined;
    expect(mpConfirmBtn?.disabled).toBe(false);

    await act(async () => {
      mpConfirmBtn!.click();
    });

    expect(invokeMock).toHaveBeenCalledWith("sync-catalog", {
      body: {
        provider: "paddle",
        livemode: true,
        entries: [
          {
            product_key: "menu_pass",
            cycle: "one_time",
            currency: "USD",
            amount_cents: 699,
            provider_price_id: "price_test_mp_699",
            active: true,
          },
        ],
        reason: "Update Menu Pass catalog price",
      },
    });
    expect(container.textContent).toContain("price_test_mp_699");
    expect(container.textContent).toContain("$6.99");

    // 2. Edit subscription via Register catalog price button
    const guidedBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Register catalog price")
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
        provider: "paddle",
        livemode: true,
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

    // 3. Switch Environment to Sandbox and register a Paddle Sandbox price (livemode: false)
    const envSelect = container.querySelector(
      'select[aria-label="Catalog environment"]'
    ) as HTMLSelectElement | null;
    expect(envSelect).toBeTruthy();

    await act(async () => {
      envSelect!.value = "sandbox";
      envSelect!.dispatchEvent(new Event("change", { bubbles: true }));
    });

    expect(invokeMock).toHaveBeenCalledWith("sync-catalog", {
      body: { action: "list", provider: "paddle", livemode: false },
    });

    const guidedBtnLive = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Register catalog price")
    );
    await act(async () => {
      guidedBtnLive!.click();
    });

    const livePriceInput = document.querySelector(
      'input[placeholder="e.g. 9.99"]'
    ) as HTMLInputElement | null;
    const livePriceIdInput = document.querySelector(
      'input[placeholder="e.g. price_1UXuf9..."]'
    ) as HTMLInputElement | null;
    const liveReasonInput = document.querySelector(
      'input[placeholder="Reason for price update (min 3 chars)"]'
    ) as HTMLInputElement | null;

    await act(async () => {
      setNativeInputValue(livePriceInput!, "9.99");
      setNativeInputValue(livePriceIdInput!, "pri_sandbox_hc_monthly_test");
      setNativeInputValue(liveReasonInput!, "Register sandbox Paddle Home Chef monthly");
    });

    const liveConfirmBtn = Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Confirm"
    ) as HTMLButtonElement | undefined;
    await act(async () => {
      liveConfirmBtn!.click();
    });

    expect(invokeMock).toHaveBeenCalledWith("sync-catalog", {
      body: {
        provider: "paddle",
        livemode: false,
        entries: [
          {
            product_key: "subscription.home_chef",
            cycle: "monthly",
            currency: "USD",
            amount_cents: 999,
            provider_price_id: "pri_sandbox_hc_monthly_test",
            active: true,
          },
        ],
        reason: "Register sandbox Paddle Home Chef monthly",
      },
    });

    await act(async () => {
      root.unmount();
    });
  });
});
