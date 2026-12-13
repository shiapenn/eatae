// @vitest-environment jsdom
/** ## Modification Guide: real page gates and final order with delayed display readers.
 * No hosted data or sign-in. DOM tests assert no late insertion, not pixel-layout measurements. */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import Billing from "@/pages/AccountBilling";
import Settings from "@/pages/AccountSettings";
import Purchases from "@/pages/AccountPurchasedMenus";
import Library from "@/pages/MenuLibrary";
import MenuView from "@/pages/MenuView";
const state = vi.hoisted(() => ({
  language: "en",
  slow: true,
  status: "active",
  refunds: [] as unknown[],
  profile: { id: "p", display_name: "Test", email: "test@example.invalid" },
  invoke: vi.fn(),
  retry: vi.fn(),
  fail: "",
  retries: { status: vi.fn(), subscription: vi.fn(), refunds: vi.fn(), profile: vi.fn() },
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "test-owner", email: "test@example.invalid" }, loading: false }),
}));
vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: state.language === "zh" ? zh : en, language: state.language }),
}));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({
    subscription: {
      tier: state.status === "canceled" ? "free" : "home_chef",
      status: state.status,
      currentPeriodEnd: "2099-12-01T00:00:00Z",
    },
    usage: { weeklyMenus: 1, weeklyPdfs: 1 },
    limits: { weeklyMenuLimit: 20, weeklyPdfLimit: 10 },
    loading: false,
    error: state.fail === "subscription" ? "unavailable" : null,
    refreshUsage: state.retries.subscription,
  }),
}));
vi.mock("@/hooks/useStripeSubscription", () => ({
  useStripeSubscription: () => ({
    statusLoading: state.slow,
    statusError: state.fail === "status",
    statusReference: "TESTREF1234",
    checkSubscription: state.retries.status,
  }),
}));
vi.mock("@/hooks/useSubscriptionRefunds", () => ({
  useSubscriptionRefunds: () => ({
    refunds: state.refunds,
    loading: state.slow,
    error: state.fail === "refunds",
    reload: state.retries.refunds,
  }),
}));
vi.mock("@/hooks/useEndNoticeDismissal", () => ({
  useEndNoticeDismissal: () => ({
    loaded: !state.slow,
    error: state.fail === "notice",
    dismissedKey: null,
    dismiss: state.retry,
  }),
}));
vi.mock("@/hooks/useAccountPageData", () => ({
  useAccountProfile: () => ({
    data: state.profile,
    isPending: state.slow,
    isError: state.fail === "profile",
    refetch: state.retries.profile,
  }),
  usePaidMenuIds: () => ({ data: [], isPending: state.slow, isError: false, refetch: state.retry }),
}));
vi.mock("@/hooks/usePurchasedMenus", () => ({
  usePurchasedMenus: () => ({ data: [], isPending: false, isError: false, refetch: state.retry }),
  purchasedMenusKey: () => ["purchases"],
}));
vi.mock("@/hooks/useRefundEligibility", () => ({
  useRefundEligibility: () => ({
    data: { menuPasses: [] },
    isPending: state.slow,
    isError: false,
    refetch: state.retry,
  }),
}));
vi.mock("@/hooks/useMenuLibrary", () => ({
  useMenuLibrary: () => ({ data: [], isPending: false, isError: false, refetch: state.retry }),
  menuLibraryKey: () => ["menus"],
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/account/ProfileAvatarUpload", () => ({
  ProfileAvatarUpload: () => createElement("div", { "data-profile-upload": true }),
}));
vi.mock("@/components/MenuOutput", () => ({
  MenuOutput: () => createElement("output", { "data-menu-loaded": true }),
}));
vi.mock("@/components/pricing", () => ({
  ChangePlanModal: () => null,
  CancellationModal: () => null,
  UsageDisplay: () => null,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: state.invoke } },
}));

describe("each page reveals dependent cards together", () => {
  let root: ReturnType<typeof createRoot>, container: HTMLDivElement, client: QueryClient;
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    window.scrollTo = vi.fn();
    sessionStorage.clear();
    state.slow = true;
    state.status = "active";
    state.refunds = [];
    state.fail = "";
    vi.clearAllMocks();
    container = document.createElement("div");
    root = createRoot(container);
    client = new QueryClient();
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    client.clear();
    vi.unstubAllGlobals();
  });
  const mount = async (Page: typeof Billing, path = "/") => {
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(
            MemoryRouter,
            { initialEntries: [path] },
            createElement(
              Routes,
              {},
              createElement(Route, {
                path: "*",
                element: createElement(TooltipProvider, { children: createElement(Page) }),
              })
            )
          )
        )
      )
    );
  };
  for (const language of ["en", "zh"]) {
    it(`Billing ${language}: one shared failure, one retry, only failed queries refetch, retry succeeds`, async () => {
      state.language = language;
      state.slow = false;
      state.fail = "status";
      await mount(Billing);
      expect(container.querySelectorAll("[data-page-error]")).toHaveLength(1);
      expect(container.querySelectorAll("[data-card-title]")).toHaveLength(0);
      expect(container.textContent).toContain("TESTREF1234");
      const retry = container.querySelector<HTMLButtonElement>("[data-page-error] button");
      if (!retry) throw new Error("missing retry");
      await act(async () => retry.click());
      expect(state.retries.status).toHaveBeenCalledTimes(1);
      expect(state.retries.subscription).not.toHaveBeenCalled();
      expect(state.retries.refunds).not.toHaveBeenCalled();
      state.fail = "";
      await mount(Billing);
      expect(container.querySelector("[data-page-error]")).toBeNull();
      expect(container.querySelectorAll("[data-card-title]")).toHaveLength(2);
    });
    it(`Billing ${language}: independent history failure keeps titled card and successful siblings`, async () => {
      state.language = language;
      state.slow = false;
      state.fail = "refunds";
      await mount(Billing);
      expect(container.querySelectorAll("[data-page-error]")).toHaveLength(1);
      const copy = language === "zh" ? zh : en;
      expect(
        Array.from(container.querySelectorAll("[data-card-title]")).map((el) => el.textContent)
      ).toEqual([
        copy.billing.currentPlanTitle,
        copy.billing.usageThisWeek,
        copy.billing.refundRecordTitle,
      ]);
    });
    it(`Billing ${language}: notice failure is silent; no untitled error`, async () => {
      state.language = language;
      state.slow = false;
      state.fail = "notice";
      state.status = "canceled";
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      await mount(Billing);
      expect(container.querySelector("[data-page-error]")).toBeNull();
      expect(container.querySelector('[data-card="notice"]')).toBeNull();
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });
    it(`Settings ${language}: profile failure remains inside its titled card`, async () => {
      state.language = language;
      state.slow = false;
      state.fail = "profile";
      await mount(Settings);
      expect(container.querySelectorAll("[data-page-error]")).toHaveLength(1);
      expect(container.querySelector("[data-card-title]")?.textContent).toBe(
        (language === "zh" ? zh : en).userMenu.accountSettings
      );
      expect(container.querySelector('[data-card="deletion"]')).not.toBeNull();
    });
  }
  for (const language of ["en", "zh"])
    for (const width of [375, 1440]) {
      for (const [Page, layout, titleKeys] of [
        [Billing, "billing", ["currentPlanTitle", "usageThisWeek"]],
        [Settings, "settings", ["setPassword"]],
        [Purchases, "purchases", ["activeTitle"]],
        [Library, "library", []],
      ] as const)
        it(`${layout} ${language} ${width}: delayed secondary read cannot stagger cards`, async () => {
          state.language = language;
          Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
          await mount(Page);
          expect(container.querySelector(`[data-page-skeleton="${layout}"]`)).not.toBeNull();
          expect(container.querySelector("[data-card-title]")).toBeNull();
          state.slow = false;
          await mount(Page);
          expect(container.querySelector("[data-page-skeleton]")).toBeNull();
          const titles = Array.from(container.querySelectorAll("[data-card-title]"));
          const t = language === "en" ? en : zh;
          const expected = titleKeys.map((key) =>
            key in t.billing
              ? t.billing[key as keyof typeof t.billing]
              : key in t.account
                ? t.account[key as keyof typeof t.account]
                : t.purchasedMenus[key as keyof typeof t.purchasedMenus]
          );
          expect(titles.slice(0, expected.length).map((el) => el.textContent)).toEqual(expected);
          const positions = Array.from(
            container.querySelectorAll("[data-card], [data-card-title]")
          );
          await mount(Page);
          expect(Array.from(container.querySelectorAll("[data-card], [data-card-title]"))).toEqual(
            positions
          );
        });
      it(`menu ${language} ${width}: fresh authorized content replaces the shared skeleton once`, async () => {
        state.language = language;
        let complete: ((value: unknown) => void) | undefined;
        state.invoke.mockImplementation(
          () =>
            new Promise((resolve) => {
              complete = resolve;
            })
        );
        await act(async () =>
          root.render(
            createElement(
              MemoryRouter,
              { initialEntries: ["/menu/test"] },
              createElement(
                Routes,
                {},
                createElement(Route, { path: "/menu/:menuId", element: createElement(MenuView) })
              )
            )
          )
        );
        expect(container.querySelector('[data-page-skeleton="menu"]')).not.toBeNull();
        await act(async () =>
          complete?.({
            data: { menu: { is_owner: true, menu_data: { dishes: [] }, input_data: {} } },
            error: null,
          })
        );
        const content = container.querySelector("[data-menu-loaded]");
        expect(content).not.toBeNull();
        expect(container.querySelector("[data-page-skeleton]")).toBeNull();
        expect(state.invoke).toHaveBeenCalledWith("menu-content", { body: { menuId: "test" } });
      });
    }

  const renderMenu = () =>
    act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ["/menu/test"] },
          createElement(
            Routes,
            {},
            createElement(Route, { path: "/menu/:menuId", element: createElement(MenuView) })
          )
        )
      )
    );
  const loadedMenu = {
    data: { menu: { is_owner: true, menu_data: { dishes: [] }, input_data: {} } },
    error: null,
  };

  it("menu: a primary read slower than the 3s secondary deadline still loads (15s budget)", async () => {
    vi.useFakeTimers();
    try {
      state.language = "en";
      state.invoke.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve(loadedMenu), 4_500))
      );
      await renderMenu();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4_000);
      });
      expect(container.querySelector("[data-page-error]")).toBeNull();
      expect(container.querySelector('[data-page-skeleton="menu"]')).not.toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
      expect(container.querySelector("[data-menu-loaded]")).not.toBeNull();
      expect(container.querySelector("[data-page-error]")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("menu: retry after a transport failure shows the skeleton, never a not-found flash", async () => {
    state.language = "en";
    let complete: ((value: unknown) => void) | undefined;
    state.invoke
      .mockRejectedValueOnce(new Error("network"))
      .mockRejectedValueOnce(new Error("network"))
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            complete = resolve;
          })
      );
    await renderMenu();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    const retry = container.querySelector<HTMLButtonElement>("[data-page-error] button");
    expect(retry).not.toBeNull();
    let sawNotFound = false;
    const observer = new MutationObserver(() => {
      if (container.textContent?.includes(en.menuView.notFound)) sawNotFound = true;
    });
    observer.observe(container, { childList: true, subtree: true, characterData: true });
    await act(async () => retry?.click());
    expect(container.querySelector('[data-page-skeleton="menu"]')).not.toBeNull();
    await act(async () => complete?.(loadedMenu));
    observer.disconnect();
    expect(sawNotFound).toBe(false);
    expect(container.querySelector("[data-menu-loaded]")).not.toBeNull();
  });

  it("menu: 404 not_found renders EmptyState without retry or synthetic L- reference", async () => {
    state.language = "en";
    state.invoke.mockResolvedValue({
      data: null,
      error: {
        context: new Response(JSON.stringify({ error: "not_found", version: "phase10-v3" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        }),
      },
    });
    await renderMenu();
    expect(state.invoke).toHaveBeenCalledTimes(1);
    expect(container.querySelector("[data-page-error]")).toBeNull();
    expect(container.textContent).toContain(en.menuView.notFound);
    expect(container.textContent).not.toMatch(/\bL-[A-F0-9]{8}\b/);
  });

  it("menu: 503 service failure retries once and preserves server reference", async () => {
    vi.useFakeTimers();
    try {
      state.language = "en";
      const make503 = () => ({
        data: null,
        error: {
          context: new Response(
            JSON.stringify({
              error: "content_unavailable",
              code: "service_unavailable",
              reference: "A1B2C3D4E5",
            }),
            { status: 503, headers: { "Content-Type": "application/json" } }
          ),
        },
      });
      state.invoke.mockResolvedValueOnce(make503()).mockResolvedValueOnce(make503());
      await renderMenu();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
      });
      expect(state.invoke).toHaveBeenCalledTimes(2);
      const errorBox = container.querySelector("[data-page-error]");
      expect(errorBox).not.toBeNull();
      expect(errorBox?.textContent).toContain("A1B2C3D4E5");
      expect(errorBox?.textContent).not.toMatch(/\bL-[A-F0-9]{8}\b/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("menu: a stalled first attempt times out at 8s and recovers on the quiet retry within 15s", async () => {
    vi.useFakeTimers();
    try {
      state.language = "en";
      state.invoke
        .mockImplementationOnce(() => new Promise(() => {}))
        .mockResolvedValueOnce(loadedMenu);
      await renderMenu();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8_300);
      });
      expect(state.invoke).toHaveBeenCalledTimes(2);
      expect(container.querySelector("[data-page-error]")).toBeNull();
      expect(container.querySelector("[data-menu-loaded]")).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
