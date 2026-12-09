// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { USAGE_LIMITS } from "@/config/usageLimits";
import {
  useMonetizationSettings,
  type MonetizationSettingsState,
} from "@/hooks/useMonetizationSettings";

const fromSelectEqMock = vi.fn();
const rpcMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: (...args: unknown[]) => fromSelectEqMock(...args),
      }),
    }),
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}));

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
    },
  });
}

const TRIGGER_IDS = [
  "premium_equipment",
  "complex_preferences",
  "menu_generation_limit",
  "recipe_access",
  "pdf_export",
  "pdf_limit",
] as const;

describe("useMonetizationSettings react-query dedupe and fallback copy interpolation", () => {
  beforeEach(() => {
    fromSelectEqMock.mockReset();
    rpcMock.mockReset();
    document.body.innerHTML = "";
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("deduplicates concurrent fetches across multiple consumers sharing a QueryClient", async () => {
    fromSelectEqMock.mockResolvedValue({
      data: [{ key: "offers.menu_pass.price_cents", value: 499 }],
      error: null,
    });
    rpcMock.mockResolvedValue({
      data: [
        {
          product_key: "menu_pass",
          cycle: "one_time",
          amount_cents: 699,
          currency: "USD",
        },
      ],
      error: null,
    });

    const captured: {
      first: MonetizationSettingsState | null;
      second: MonetizationSettingsState | null;
    } = { first: null, second: null };

    function ConsumerA() {
      captured.first = useMonetizationSettings();
      return null;
    }
    function ConsumerB() {
      captured.second = useMonetizationSettings();
      return null;
    }

    const queryClient = makeQueryClient();
    const container = document.body.appendChild(document.createElement("div"));
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <ConsumerA />
          <ConsumerB />
        </QueryClientProvider>
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(fromSelectEqMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(captured.first?.loading).toBe(false);
    expect(captured.second?.loading).toBe(false);
    expect(captured.first?.menuPassPriceCents).toBe(699);
    expect(captured.second?.menuPassPriceCents).toBe(699);

    await act(async () => {
      root.unmount();
    });
  });

  it("interpolates plan placeholders in fallback copy so no {token} remains and preserves defaults on fetch failure", async () => {
    fromSelectEqMock.mockRejectedValue(new Error("network down"));
    rpcMock.mockRejectedValue(new Error("network down"));

    let latest: MonetizationSettingsState | null = null;
    function Probe() {
      latest = useMonetizationSettings();
      return null;
    }

    const queryClient = makeQueryClient();
    const container = document.body.appendChild(document.createElement("div"));
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <Probe />
        </QueryClientProvider>
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(latest).not.toBeNull();
    expect(latest!.loading).toBe(false);
    expect(latest!.menuPassEnabled).toBe(true);
    expect(latest!.subscriptionEnabled).toBe(true);
    expect(latest!.menuPassPriceCents).toBe(499);
    expect(latest!.menuPassCurrency).toBe("USD");

    const expectedHomeChefMenus = String(USAGE_LIMITS.home_chef.weeklyMenuLimit);

    for (const id of TRIGGER_IDS) {
      for (const lang of ["en", "zh"] as const) {
        const copy = latest!.getTriggerCopy(id, lang);
        expect(copy.title, `${id}.${lang}.title`).not.toMatch(/\{[^}]+\}/);
        expect(copy.description, `${id}.${lang}.description`).not.toMatch(/\{[^}]+\}/);
        expect(copy.cta, `${id}.${lang}.cta`).not.toMatch(/\{[^}]+\}/);
      }
    }

    const enLimitCopy = latest!.getTriggerCopy("menu_generation_limit", "en");
    const zhLimitCopy = latest!.getTriggerCopy("menu_generation_limit", "zh");
    expect(enLimitCopy.description).toContain(expectedHomeChefMenus);
    expect(zhLimitCopy.description).toContain(expectedHomeChefMenus);

    await act(async () => {
      root.unmount();
    });
  });
});
