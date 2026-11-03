// @vitest-environment jsdom
/** ## Modification Guide: real success page with mocked verifier; the purchase type comes from the server response, never guessed. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import CheckoutReturn from "@/pages/CheckoutReturn";
import { readPurchaseType, successSecondaryTarget } from "@/lib/checkoutReturn";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  language: "en" as "en" | "zh",
  auth: { user: { id: "owner" }, loading: false },
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => mocks.auth }));
vi.mock("@/i18n/LanguageContext", async () => {
  const enBundle = (await import("@/i18n/locales/en.json")).default;
  const zhBundle = (await import("@/i18n/locales/zh.json")).default;
  return {
    useLanguage: () => ({
      t: mocks.language === "zh" ? zhBundle : enBundle,
      language: mocks.language,
    }),
  };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: mocks.invoke } },
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));

describe("Checkout success page second button", () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  const render = async (response: Record<string, unknown>) => {
    mocks.invoke.mockResolvedValue({ data: response, error: null });
    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ["/checkout/return?session_id=cs_test_1&menu_id=menu-1"] },
          createElement(
            Routes,
            {},
            createElement(Route, {
              path: "/checkout/return",
              element: createElement(CheckoutReturn),
            }),
            createElement(Route, {
              path: "/account/purchased-menus",
              element: createElement("p", {}, "purchased-menus-page"),
            }),
            createElement(Route, {
              path: "/account/billing",
              element: createElement("p", {}, "billing-page"),
            })
          )
        )
      )
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  };
  const links = () => Array.from(container.querySelectorAll("a"));
  const button = (label: string) =>
    Array.from(container.querySelectorAll("button, a")).find((n) => n.textContent?.includes(label));

  for (const [language, bundle] of [
    ["en", en],
    ["zh", zh],
  ] as const) {
    it(`Menu Pass (${language}): View Full Menu + Purchased Menus routing to the Purchased Menus page`, async () => {
      mocks.language = language;
      await render({ status: "paid", unlocked: true, purchaseId: "p1", purchaseType: "menu_pass" });
      expect(button(bundle.checkoutReturn.viewFullMenu)).toBeDefined();
      const link = links().find((a) => a.textContent === bundle.checkoutReturn.purchasedMenus);
      expect(link?.getAttribute("href")).toBe("/account/purchased-menus");
      expect(links().some((a) => a.getAttribute("href") === "/account/billing")).toBe(false);
      await act(async () => link?.click());
      expect(container.textContent).toContain("purchased-menus-page");
    });
    it(`Subscription (${language}): View Full Menu + Billing & Purchases routing to Billing`, async () => {
      mocks.language = language;
      await render({ status: "paid", unlocked: true, purchaseType: "subscription" });
      expect(button(bundle.checkoutReturn.viewFullMenu)).toBeDefined();
      const link = links().find((a) => a.textContent === bundle.checkoutReturn.billingPurchases);
      expect(link?.getAttribute("href")).toBe("/account/billing");
      await act(async () => link?.click());
      expect(container.textContent).toContain("billing-page");
    });
  }

  it("labels match the requested copy", () => {
    expect(en.checkoutReturn.purchasedMenus).toBe("Purchased Menus");
    expect(en.checkoutReturn.billingPurchases).toBe("Billing & Purchases");
    expect(en.checkoutReturn.viewFullMenu).toBe("View full menu");
    expect(zh.checkoutReturn.purchasedMenus).toBe("已购菜单");
  });
  it("type comes from the server response, with a purchase record meaning Menu Pass", () => {
    expect(readPurchaseType({ purchaseType: "subscription", purchaseId: "p" })).toBe(
      "subscription"
    );
    expect(readPurchaseType({ purchaseId: "p" })).toBe("menu_pass");
    expect(readPurchaseType({})).toBeNull();
    expect(successSecondaryTarget(null).route).toBe("/account/billing");
  });

  it("failure state: one h1, and the title is announced once (visible notice title hidden from AT)", async () => {
    mocks.language = "en";
    mocks.invoke.mockResolvedValue({ data: null, error: new Error("network") });
    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ["/checkout/return?session_id=cs_test_1&menu_id=menu-1"] },
          createElement(
            Routes,
            {},
            createElement(Route, {
              path: "/checkout/return",
              element: createElement(CheckoutReturn),
            })
          )
        )
      )
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const headings = container.querySelectorAll("h1");
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toBe(en.checkoutReturn.failedTitle);
    // Every other occurrence of the title text must be hidden from assistive technology.
    const exposed = Array.from(container.querySelectorAll("*")).filter(
      (n) =>
        n.children.length === 0 &&
        n.textContent === en.checkoutReturn.failedTitle &&
        !n.closest("[aria-hidden='true']")
    );
    expect(exposed).toEqual([headings[0]]);
  });
});
