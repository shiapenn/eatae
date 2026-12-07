// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

let activeLanguage: "en" | "zh" = "en";
const STABLE_USER = { id: "user-af-1", email: "user@example.test" };
const invokeMock = vi.fn();
const checkSubscriptionMock = vi.fn();
const cancelSubscriptionMock = vi.fn();
const refreshUsageMock = vi.fn();

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: activeLanguage,
    t: activeLanguage === "zh" ? zh : en,
  }),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: STABLE_USER,
    loading: false,
  }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: (...args: unknown[]) => invokeMock(...args),
    },
  },
}));

vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/AuthModal", () => ({ AuthModal: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/account/AccountLayout", () => ({
  AccountLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AccountSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  AccountHeading: ({ title }: { title: string }) => <h2>{title}</h2>,
}));
vi.mock("@/components/PageDataBoundary", () => ({
  PageDataBoundary: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PageCardError: () => null,
}));
vi.mock("@/hooks/usePageDataGate", () => ({
  usePageDataGate: () => ({
    phase: "ready",
    failedIds: [],
    failedSources: [],
    retry: vi.fn(),
    unavailable: () => false,
  }),
}));
vi.mock("@/hooks/useEndNoticeDismissal", () => ({
  useEndNoticeDismissal: () => ({
    loaded: true,
    dismissedKey: null,
    error: false,
    dismiss: vi.fn(),
  }),
}));
vi.mock("@/hooks/useFocusVisibilityRefetch", () => ({
  useFocusVisibilityRefetch: vi.fn(),
}));
vi.mock("@/hooks/useRefundEligibility", () => ({
  useRefundEligibility: () => ({ status: "ready", data: null }),
}));
vi.mock("@/hooks/useSubscriptionRefunds", () => ({
  useSubscriptionRefunds: () => ({
    refunds: [],
    loading: false,
    error: false,
    reload: vi.fn(),
  }),
}));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({
    subscription: {
      tier: "home_chef",
      billingCycle: "monthly",
      status: "active",
      stripeSubscriptionId: "sub_paddle_af_1",
      currentPeriodEnd: "2027-01-15T00:00:00Z",
    },
    usage: { weeklyMenusUsed: 1, weeklyPdfExportsUsed: 0 },
    limits: { weeklyMenus: 5, weeklyPdfExports: 5 },
    loading: false,
    error: null,
    refreshUsage: (...args: unknown[]) => refreshUsageMock(...args),
  }),
}));
vi.mock("@/hooks/useStripeSubscription", () => ({
  useStripeSubscription: () => ({
    openCustomerPortal: vi.fn(),
    resumeSubscription: vi.fn(),
    cancelSubscription: (...args: unknown[]) => cancelSubscriptionMock(...args),
    cancelScheduledChange: vi.fn(),
    createCheckout: vi.fn(),
    checkSubscription: (...args: unknown[]) => checkSubscriptionMock(...args),
    stripeStatus: {
      subscribed: true,
      tier: "home_chef",
      billingCycle: "monthly",
      status: "active",
      state: "renewing",
      provider: "paddle",
      subscriptionId: "sub_paddle_af_1",
      subscriptionEnd: "2027-01-15T00:00:00Z",
      cancelAtPeriodEnd: false,
      cancelAt: null,
      scheduledChange: null,
    },
    isLoading: false,
    statusLoading: false,
    statusError: false,
    statusReference: null,
  }),
}));

import { ChangePlanModal } from "@/components/pricing/ChangePlanModal";
import { CancellationModal } from "@/components/pricing/CancellationModal";
import CheckoutReturn from "@/pages/CheckoutReturn";
import AccountBilling from "@/pages/AccountBilling";

describe("Billing UI reliability fixes (Task AF)", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    activeLanguage = "en";
    invokeMock.mockReset();
    checkSubscriptionMock.mockReset();
    cancelSubscriptionMock.mockReset();
    refreshUsageMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    container.remove();
    document.body.innerHTML = "";
  });

  it("F-06: ChangePlanModal and CancellationModal apply max-h-content-viewport and overflow-y-auto for small viewports", async () => {
    const root = createRoot(container);

    await act(async () => {
      root.render(
        createElement(ChangePlanModal, {
          open: true,
          onOpenChange: vi.fn(),
          subscription: {
            tier: "home_chef",
            billingCycle: "monthly",
            status: "active",
          } as never,
          onConfirmChange: vi.fn().mockResolvedValue(undefined),
        })
      );
    });

    const changePlanDialog = document.body.querySelector('[role="dialog"]');
    expect(changePlanDialog).toBeTruthy();
    expect(changePlanDialog?.className).toContain("max-h-content-viewport");
    expect(changePlanDialog?.className).toContain("overflow-y-auto");

    await act(async () => {
      root.render(
        <MemoryRouter>
          {createElement(CancellationModal, {
            open: true,
            onOpenChange: vi.fn(),
            subscription: {
              tier: "home_chef",
              billingCycle: "monthly",
              status: "active",
              currentPeriodEnd: "2027-01-15T00:00:00Z",
            } as never,
            refund: null,
            refundStatus: "ready",
            onConfirmCancel: vi.fn().mockResolvedValue(undefined),
          })}
        </MemoryRouter>
      );
    });

    const cancelDialog = document.body.querySelector('[role="dialog"]');
    expect(cancelDialog).toBeTruthy();
    expect(cancelDialog?.className).toContain("max-h-content-viewport");
    expect(cancelDialog?.className).toContain("overflow-y-auto");

    await act(async () => {
      root.unmount();
    });
  });

  it("F-05: CheckoutReturn does not restart polling or reset terminal status when language changes", async () => {
    invokeMock.mockResolvedValue({
      data: {
        unlocked: true,
        status: "paid",
        purchaseType: "menu_pass",
        menu_id: "menu-af-1",
      },
      error: null,
    });

    const root = createRoot(container);
    const renderTree = () => (
      <MemoryRouter initialEntries={["/checkout/return?session_id=txn_01af"]}>
        <Routes>
          <Route path="/checkout/return" element={<CheckoutReturn />} />
        </Routes>
      </MemoryRouter>
    );

    await act(async () => {
      root.render(renderTree());
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain(en.checkoutReturn.unlockedTitle);

    // Switch language to Chinese and re-render
    activeLanguage = "zh";
    await act(async () => {
      root.render(renderTree());
    });
    await act(async () => {
      await Promise.resolve();
    });

    // Polling must NOT restart and terminal unlocked status must remain (now rendered in Chinese)
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain(zh.checkoutReturn.unlockedTitle);
    expect(container.textContent).not.toContain(zh.checkoutReturn.confirmingTitle);

    await act(async () => {
      root.unmount();
    });
  });

  it("F-09: CheckoutReturn unlocked Menu Pass without menuId renders only one /account/purchased-menus link", async () => {
    invokeMock.mockResolvedValue({
      data: {
        unlocked: true,
        status: "paid",
        purchaseType: "menu_pass",
        menu_id: null,
      },
      error: null,
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/checkout/return?session_id=txn_01nomenu"]}>
          <Routes>
            <Route path="/checkout/return" element={<CheckoutReturn />} />
          </Routes>
        </MemoryRouter>
      );
    });
    await act(async () => {
      await Promise.resolve();
    });

    const purchasedLinks = Array.from(container.querySelectorAll("a")).filter(
      (a) => a.getAttribute("href") === "/account/purchased-menus"
    );
    expect(purchasedLinks).toHaveLength(1);

    await act(async () => {
      root.unmount();
    });
  });

  it("F-04: AccountBilling polling loop stops on unmount with no further calls or state updates", async () => {
    vi.useFakeTimers();
    cancelSubscriptionMock.mockResolvedValue({ ok: true });
    checkSubscriptionMock.mockResolvedValue({
      subscribed: true,
      state: "renewing",
      status: "active",
    });
    refreshUsageMock.mockResolvedValue(undefined);

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/account/billing"]}>
          <Routes>
            <Route path="/account/billing" element={<AccountBilling />} />
          </Routes>
        </MemoryRouter>
      );
    });

    // Open cancellation modal
    const cancelTrigger = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes(en.accountActions.cancelSubscription)
    );
    expect(cancelTrigger).toBeTruthy();

    await act(async () => {
      cancelTrigger!.click();
    });

    // Confirm cancellation in modal to start the polling loop
    const confirmCancelBtn = Array.from(document.body.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes(en.cancellation.cancelAnyway)
    );
    expect(confirmCancelBtn).toBeTruthy();

    await act(async () => {
      confirmCancelBtn!.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(cancelSubscriptionMock).toHaveBeenCalledTimes(1);
    const callsBeforeUnmount = checkSubscriptionMock.mock.calls.length;
    expect(callsBeforeUnmount).toBeGreaterThanOrEqual(1);

    // Unmount while polling is still active
    await act(async () => {
      root.unmount();
    });

    // Advance timers well past the polling interval and 30s timeout
    await act(async () => {
      vi.advanceTimersByTime(60_000);
      await Promise.resolve();
    });

    // No further polling calls occurred after unmount
    expect(checkSubscriptionMock).toHaveBeenCalledTimes(callsBeforeUnmount);
  });
});
