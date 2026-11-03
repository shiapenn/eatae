// @vitest-environment jsdom
/** ## Modification Guide: real account/header integration; transports mocked, no hosted writes. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import Pricing from "@/pages/Pricing";
import AccountBilling from "@/pages/AccountBilling";
import { DeleteMenuDialog } from "@/components/menu/DeleteMenuDialog";
import MenuLibrary from "@/pages/MenuLibrary";

const mocks = vi.hoisted(() => ({
  signedIn: true,
  user: { id: "owner" },
  from: vi.fn(),
  remove: vi.fn(),
  refresh: vi.fn(),
  purchases: vi.fn(),
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.signedIn ? mocks.user : null, loading: false }),
}));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({
    subscription: { tier: "free", status: "active" },
    refreshUsage: mocks.refresh,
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
vi.mock("@/hooks/usePurchasedMenus", () => ({
  purchasedMenusKey: (id: string) => ["purchased-menus", id],
  usePurchasedMenus: mocks.purchases,
}));
vi.mock("@/i18n/LanguageContext", () => ({ useLanguage: () => ({ t: en, language: "en" }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/hooks/useSubscriptionRefunds", () => ({
  useSubscriptionRefunds: () => ({ refunds: [], error: false, reload: async () => undefined }),
}));
vi.mock("@/hooks/useEndNoticeDismissal", () => ({
  useEndNoticeDismissal: () => ({ loaded: true, dismissedKey: null, error: false }),
}));
vi.mock("@/components/UserDropdown", () => ({ UserDropdown: () => null }));
vi.mock("@/components/AuthModal", () => ({ AuthModal: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/pricing", () => ({
  PricingSection: () => null,
  ChangePlanModal: () => null,
  CancellationModal: () => null,
  UsageDisplay: () => null,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

describe("Stage 1 account integration", () => {
  let root: Root, container: HTMLDivElement, client: QueryClient;
  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
    mocks.signedIn = true;
    mocks.remove.mockResolvedValue(true);
    mocks.refresh.mockResolvedValue(undefined);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    client.clear();
    container.remove();
  });
  const render = async (element: React.ReactElement, path = "/") => {
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(MemoryRouter, { initialEntries: [path] }, element)
        )
      )
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  };
  for (const signedIn of [true, false])
    it(`Pricing preserves other auth controls with signedIn=${signedIn}`, async () => {
      mocks.signedIn = signedIn;
      await render(createElement(Pricing), "/pricing");
      const buttons = Array.from(container.querySelectorAll("header button"));
      expect(buttons.some((button) => button.textContent === en.header.create)).toBe(false);
      if (!signedIn)
        expect(buttons.some((button) => button.textContent === en.header.logIn)).toBe(true);
    });
  it("Billing never loads purchased-menu data and keeps plan management", async () => {
    await render(createElement(AccountBilling), "/account/billing");
    expect(mocks.purchases).not.toHaveBeenCalled();
    // Only the owner's own profile field (ended-notice dismissal) may be read; never purchases.
    for (const [table] of mocks.from.mock.calls) expect(table).toBe("profiles");
    expect(
      Array.from(container.querySelectorAll("button")).some(
        (button) =>
          button.textContent?.includes(en.changePlan.title) ||
          button.textContent?.includes(en.billing.reactivate)
      )
    ).toBe(true);
  });
  for (const paid of [true, false])
    it(`shared confirmation executes only after confirmation for paid=${paid}`, async () => {
      await render(
        createElement(
          "div",
          { className: "group" },
          createElement(DeleteMenuDialog, { paid, onDelete: mocks.remove })
        )
      );
      await act(async () =>
        container
          .querySelector<HTMLButtonElement>(`button[aria-label="${en.library.deleteMenu}"]`)
          ?.click()
      );
      expect(mocks.remove).not.toHaveBeenCalled();
      const dialog = document.querySelector('[role="alertdialog"]');
      expect(dialog).not.toBeNull();
      const confirm = Array.from(dialog?.querySelectorAll("button") ?? []).find(
        (button) => button.textContent === en.library.deleteMenu
      );
      await act(async () => confirm?.click());
      expect(mocks.remove).toHaveBeenCalledOnce();
    });
  it("Library shares the same dialog and invalidates purchase data after deletion", async () => {
    let rows = [
      {
        id: "menu",
        menu_name: "Test",
        carte_blanche_phrase: "Test",
        carte_blanche_symbol: null,
        dining_date: "2026-10-30",
        diners: 2,
        location: "Test",
        budget: 10,
        currency: "USD",
        created_at: "2026-10-30",
      },
    ];
    mocks.from.mockImplementation((table: string) => {
      let update = false;
      const chain = {
        update: () => {
          update = true;
          return chain;
        },
        select: () => chain,
        eq: () => chain,
        order: async () => ({ data: rows, error: null }),
        then: (resolve: (result: unknown) => unknown) => {
          if (update) rows = [];
          return Promise.resolve(
            resolve({
              data: update
                ? [{ id: "menu" }]
                : table === "menu_purchases"
                  ? [{ menu_id: "menu" }]
                  : rows,
              error: null,
            })
          );
        },
      };
      return chain;
    });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    // This hook's user dependency must mirror useAuth's stable session object.
    // Otherwise the synthetic identity changes each render and re-runs purchase loading.
    await render(createElement(MenuLibrary), "/menu");
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>(`button[aria-label="${en.library.deleteMenu}"]`)
        ?.click()
    );
    const dialog = document.querySelector('[role="alertdialog"]');
    const confirm = Array.from(dialog?.querySelectorAll("button") ?? []).find(
      (button) => button.textContent === en.library.deleteMenu
    );
    await act(async () => confirm?.click());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["purchased-menus", "owner"] });
    expect(client.getQueryData(["menu-library", "owner"])).toEqual([]);
  });
});
