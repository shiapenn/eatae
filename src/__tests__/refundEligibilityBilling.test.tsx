// @vitest-environment jsdom
/** ## Modification Guide: Billing integration with mocked hooks/transport; the dialog receives the backend refund result. */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import AccountBilling from "@/pages/AccountBilling";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), modalProps: vi.fn() }));
vi.mock("@/i18n/LanguageContext", async () => {
  const t = (await import("@/i18n/locales/en.json")).default;
  return { useLanguage: () => ({ t, language: "en" }) };
});
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "owner" }, loading: false }) }));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({
    subscription: { tier: "home_chef", status: "active", billingCycle: "monthly" },
    usage: { weeklyMenus: 1, weeklyPdfs: 2 },
    limits: { weeklyMenuLimit: 20, weeklyPdfLimit: 10 },
    refreshUsage: vi.fn(),
    loading: false,
  }),
}));
vi.mock("@/hooks/useStripeSubscription", () => ({
  useStripeSubscription: () => ({
    createCheckout: vi.fn(),
    checkSubscription: vi.fn(),
    openCustomerPortal: vi.fn(),
  }),
}));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/pricing", () => ({
  ChangePlanModal: () => null,
  UsageDisplay: () => null,
  CancellationModal: (props: unknown) => {
    mocks.modalProps(props);
    return null;
  },
}));
vi.mock("@/hooks/useEndNoticeDismissal", () => ({
  useEndNoticeDismissal: () => ({ dismissedKey: null, loaded: true, dismiss: vi.fn() }),
}));
vi.mock("@/hooks/useSubscriptionRefunds", () => ({
  useSubscriptionRefunds: () => ({ refunds: [], loading: false, error: false, reload: vi.fn() }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));

describe("AccountBilling feeds the backend subscription result to the dialog", () => {
  it("opens the dialog with my_refund_eligibility, not the weekly PDF counter", async () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    mocks.rpc.mockResolvedValue({
      data: {
        subscription: {
          subscriptionId: "sub_1",
          startedAt: "2026-10-01T00:00:00Z",
          daysSinceStart: 24,
          inFirstCycle: true,
          exportsCounted: 0,
          eligible: true,
          reason: "eligible",
        },
        menuPasses: [],
      },
      error: null,
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(MemoryRouter, {}, createElement(AccountBilling))
        )
      )
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
    const cancel = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent === en.accountActions.cancelSubscription
    );
    await act(async () => cancel?.click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(mocks.rpc).toHaveBeenCalledWith("my_refund_eligibility");
    const last = mocks.modalProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(last.refundStatus).toBe("ready");
    expect(last.refund).toMatchObject({ exportsCounted: 0, eligible: true });
    expect(last).not.toHaveProperty("pdfExportsUsed");
    await act(async () => root.unmount());
    container.remove();
  });
});
