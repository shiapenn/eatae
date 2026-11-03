// @vitest-environment jsdom
/** ## Modification Guide: real pages/provider with read-only mocked service boundaries; both locale directions and reload. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageProvider } from "@/i18n/LanguageContext";
import LegalPage from "@/pages/LegalPage";
import Pricing from "@/pages/Pricing";
import AccountBilling from "@/pages/AccountBilling";
import AccountPurchasedMenus from "@/pages/AccountPurchasedMenus";
import MenuLibrary from "@/pages/MenuLibrary";
import { legalContent } from "@/content/legal/registry";
import { loadTranslations } from "@/i18n/loader";
const state = vi.hoisted(() => ({ user: { id: "owner" } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: state.user, loading: false }) }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/LanguageDropdown", async () => {
  const { useLanguage } = await import("@/i18n/LanguageContext");
  return {
    LanguageDropdown: () => {
      const { setLanguage } = useLanguage();
      return createElement(
        "div",
        {},
        createElement("button", { "aria-label": "Language" }, "Language"),
        createElement("button", { role: "menuitem", onClick: () => setLanguage("en") }, "English"),
        createElement("button", { role: "menuitem", onClick: () => setLanguage("zh") }, "中文")
      );
    },
  };
});
vi.mock("@/components/AuthModal", () => ({ AuthModal: () => null }));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({
    subscription: { tier: "free", status: "active" },
    usage: { weeklyMenus: 0, weeklyPdfs: 0, totalSavedMenus: 0 },
    limits: { weeklyMenuLimit: 5, weeklyPdfLimit: 0, savedMenuLimit: -1 },
    loading: false,
    refreshUsage: vi.fn(),
  }),
}));
vi.mock("@/hooks/useStripeSubscription", () => ({
  useStripeSubscription: () => ({
    isLoading: false,
    stripeStatus: null,
    checkSubscription: vi.fn(),
    createCheckout: vi.fn(),
    openCustomerPortal: vi.fn(),
  }),
}));
vi.mock("@/hooks/usePurchasedMenus", () => ({
  usePurchasedMenus: () => ({ data: [], isPending: false, isError: false, refetch: vi.fn() }),
  purchasedMenusKey: () => ["purchased-menus"],
}));
vi.mock("@/hooks/useMenuLibrary", () => ({
  useMenuLibrary: () => ({ data: [], isPending: false, isError: false }),
  menuLibraryKey: () => ["menu-library"],
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: async () => ({ data: [], error: null }),
          then: (resolve: (value: unknown) => void) =>
            Promise.resolve({ data: [], error: null }).then(resolve),
        }),
      }),
    }),
  },
}));
describe("page language round trips", () => {
  let root: Root, container: HTMLDivElement, client: QueryClient;
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    client.clear();
    container.remove();
    vi.unstubAllGlobals();
  });
  const settle = async () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
  const LocationProbe = () =>
    createElement("output", { "data-testid": "location" }, useLocation().pathname);
  const mount = async (path: string, Page: React.ComponentType) => {
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(LanguageProvider, {
            children: createElement(
              MemoryRouter,
              { initialEntries: [path] },
              createElement(LocationProbe),
              createElement(
                Routes,
                {},
                createElement(Route, {
                  path: path.startsWith("/legal/") ? "/legal/:type" : path,
                  element: createElement(Page),
                }),
                !path.startsWith("/legal/") &&
                  createElement(Route, {
                    path: "/legal/:type",
                    element: createElement(LegalPage),
                  })
              )
            ),
          })
        )
      )
    );
    await settle();
  };
  const select = async (lang: string) => {
    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="Language"]');
    expect(trigger).not.toBeNull();
    await act(async () => trigger?.click());
    const item = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      (e) => e.textContent?.trim() === (lang === "en" ? "English" : "中文")
    );
    expect(item).toBeDefined();
    await act(async () => item?.click());
    await settle();
  };
  const pages = [
    ["/legal/terms", LegalPage],
    ["/legal/privacy", LegalPage],
    ["/legal/refund", LegalPage],
    ["/legal/cookies", LegalPage],
    ["/legal/ai-disclaimer", LegalPage],
    ["/pricing", Pricing],
    ["/account/billing", AccountBilling],
    ["/account/purchased-menus", AccountPurchasedMenus],
    ["/menu", MenuLibrary],
  ] as const;
  const pageText = () => {
    const clone = container.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('footer [role="menuitem"]').forEach((e) => e.remove());
    return clone.textContent || "";
  };
  for (const language of ["en", "zh"] as const)
    for (const cardIndex of [0, 1])
      it(`pricing ${language} paid card ${cardIndex + 1} refund link navigates and retains language`, async () => {
        localStorage.setItem("siteLang", language);
        await mount("/pricing", Pricing);
        const translations = await loadTranslations(language);
        const links = Array.from(
          container.querySelectorAll<HTMLAnchorElement>(
            'section[aria-labelledby="plans-heading"] a'
          )
        ).filter((link) => link.textContent === translations.pricing.view30DayRefundPolicy);
        expect(links).toHaveLength(2);
        for (const link of links) {
          expect(link.getAttribute("href")).toBe("/legal/refund");
          expect(link.target).toBe("");
        }
        const link = links[cardIndex];
        if (!link) throw new Error("Missing paid-card refund link");
        await act(async () => link.click());
        await settle();
        expect(container.querySelector('[data-testid="location"]')?.textContent).toBe(
          "/legal/refund"
        );
        expect(container.querySelector("article h1")?.textContent).toBe(
          legalContent.refund[language].content.title
        );
        expect(localStorage.getItem("siteLang")).toBe(language);
        expect(document.documentElement.lang).toBe(language === "zh" ? "zh-CN" : "en");
      });
  for (const [path, Page] of pages)
    for (const order of [
      ["en", "zh", "en"],
      ["zh", "en", "zh"],
    ])
      it(`${path} ${order.join(" → ")} with persisted reload`, async () => {
        localStorage.setItem("siteLang", order[0]);
        await mount(path, Page);
        for (const language of order) {
          await select(language);
          const text = pageText();
          if (language === "en") expect(text.replace("中文", "")).not.toMatch(/[\u3400-\u9fff]/);
          else {
            expect(text).toMatch(/[\u3400-\u9fff]/);
            expect(text).not.toContain("Last Updated");
            expect(text).not.toContain("Choose Your Plan");
            expect(text).not.toContain("Purchased Menus");
            expect(text).not.toContain("Back to Eatae");
            expect(text).not.toContain("(Latest)");
          }
        }
        expect(localStorage.getItem("siteLang")).toBe(order[2]);
        await act(async () => root.unmount());
        root = createRoot(container);
        await mount(path, Page);
        if (order[2] === "en") expect(pageText()).not.toMatch(/[\u3400-\u9fff]/);
        else expect(pageText()).toMatch(/[\u3400-\u9fff]/);
      }, 10000);
});
