// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PADDLE_LIVEMODE } from "@/config/paddle";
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

describe("useMonetizationSettings (P3-WP02a3 get_public_catalog primary + app_settings fallback)", () => {
  beforeEach(() => {
    fromSelectEqMock.mockReset();
    rpcMock.mockReset();
    document.body.innerHTML = "";
  });

  it("reads menuPassPriceCents from get_public_catalog when RPC succeeds", async () => {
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
          presentation_type: "stripe_hosted",
        },
      ],
      error: null,
    });

    let latest: MonetizationSettingsState | null = null;
    function Probe() {
      latest = useMonetizationSettings();
      return null;
    }

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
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

    expect(rpcMock).toHaveBeenCalledWith("get_public_catalog", {
      p_currency: "USD",
      p_livemode: PADDLE_LIVEMODE,
    });
    expect(PADDLE_LIVEMODE).toBe(false);
    expect(latest!.menuPassPriceCents).toBe(699);
    expect(latest!.menuPassCurrency).toBe("USD");

    await act(async () => {
      root.unmount();
    });
  });

  it("falls back to app_settings.offers.menu_pass.price_cents only when get_public_catalog errors", async () => {
    fromSelectEqMock.mockResolvedValue({
      data: [{ key: "offers.menu_pass.price_cents", value: 550 }],
      error: null,
    });
    rpcMock.mockResolvedValue({
      data: null,
      error: { message: "rpc_unavailable" },
    });

    let latest: MonetizationSettingsState | null = null;
    function Probe() {
      latest = useMonetizationSettings();
      return null;
    }

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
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

    expect(latest!.menuPassPriceCents).toBe(550);

    await act(async () => {
      root.unmount();
    });
  });
});
