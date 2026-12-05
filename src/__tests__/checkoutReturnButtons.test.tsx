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
          {
            initialEntries: [
              "/checkout/return?payment_id=00000000-0000-4000-8000-000000000001&menu_id=menu-1",
            ],
          },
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
    it(`Subscription (${language}): Successfully subscribed + View menus (/menu) + Billing & Purchases routing to Billing`, async () => {
      mocks.language = language;
      await render({ status: "paid", unlocked: true, purchaseType: "subscription" });
      expect(container.textContent).toContain(bundle.checkoutReturn.subscriptionUnlockedTitle);
      expect(button(bundle.checkoutReturn.viewMenus)).toBeDefined();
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
  it("type comes from the server response, with kind or a purchase record meaning Menu Pass", () => {
    expect(readPurchaseType({ purchaseType: "subscription", purchaseId: "p" })).toBe(
      "subscription"
    );
    expect(readPurchaseType({ kind: "menu_pass", paymentId: "p" })).toBe("menu_pass");
    expect(readPurchaseType({ kind: "subscription", paymentId: "p" })).toBe("subscription");
    expect(readPurchaseType({ purchaseId: "p" })).toBe("menu_pass");
    expect(readPurchaseType({})).toBeNull();
    expect(successSecondaryTarget(null).route).toBe("/account/billing");
  });

  it("AY1: get-payment-status kind=menu_pass routes secondary button to Purchased Menus (not Billing)", async () => {
    mocks.language = "en";
    await render({ status: "paid", kind: "menu_pass", paymentId: "p1" });
    const link = links().find((a) => a.textContent === en.checkoutReturn.purchasedMenus);
    expect(link?.getAttribute("href")).toBe("/account/purchased-menus");
    expect(links().some((a) => a.getAttribute("href") === "/account/billing")).toBe(false);
  });

  for (const [language, bundle] of [
    ["en", en],
    ["zh", zh],
  ] as const) {
    it(`AY1 (${language}): disputed renders final review state immediately without polling or still processing`, async () => {
      mocks.language = language;
      await render({ status: "disputed", kind: "menu_pass", paymentId: "8d5d9ca7" });
      expect(mocks.invoke).toHaveBeenCalledTimes(1);
      expect(container.textContent).toContain(bundle.checkoutReturn.disputedTitle);
      expect(container.textContent).toContain(bundle.checkoutReturn.disputedBody);
      expect(container.textContent).not.toContain(bundle.checkoutReturn.processingTitle);
    });

    for (const status of ["refunded", "partially_refunded"] as const) {
      it(`AY1 (${language}): ${status} renders final refunded state immediately`, async () => {
        mocks.language = language;
        await render({ status, kind: "menu_pass", paymentId: "b251dc0b" });
        expect(mocks.invoke).toHaveBeenCalledTimes(1);
        expect(container.textContent).toContain(bundle.checkoutReturn.refundedTitle);
        expect(container.textContent).toContain(bundle.checkoutReturn.refundedBody);
        expect(container.textContent).not.toContain(bundle.checkoutReturn.processingTitle);
      });
    }

    for (const status of ["failed", "expired", "canceled"] as const) {
      it(`AY1 (${language}): ${status} renders failed state with retry immediately`, async () => {
        mocks.language = language;
        await render({ status, kind: "menu_pass", paymentId: "p-fail" });
        expect(mocks.invoke).toHaveBeenCalledTimes(1);
        expect(container.textContent).toContain(bundle.checkoutReturn.failedTitle);
        expect(container.textContent).toContain(bundle.checkoutReturn.paymentNotCompleted);
        expect(button(bundle.checkoutReturn.retryVerification)).toBeDefined();
        expect(container.textContent).not.toContain(bundle.checkoutReturn.processingTitle);
      });
    }
  }

  it("failure state: one h1, and the title is announced once (visible notice title hidden from AT)", async () => {
    mocks.language = "en";
    mocks.invoke.mockResolvedValue({ data: null, error: new Error("network") });
    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          {
            initialEntries: [
              "/checkout/return?payment_id=00000000-0000-4000-8000-000000000001&menu_id=menu-1",
            ],
          },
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

  it("EA1: malformed 8-char prefix or 404 payment_not_found shows not-found message with Purchased Menus and Billing links", async () => {
    mocks.language = "en";
    // 1) Malformed 8-char prefix never calls get-payment-status
    mocks.invoke.mockClear();
    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ["/checkout/return?payment_id=d463878a"] },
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
    expect(mocks.invoke).not.toHaveBeenCalled();
    expect(container.textContent).toContain(en.checkoutReturn.notFoundTitle);
    expect(container.textContent).not.toContain(en.checkoutReturn.failedTitle);
    const links = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(links).toContain("/account/purchased-menus");
    expect(links).toContain("/account/billing");

    // 2) Valid unknown/foreign UUID returning 404 payment_not_found shows not-found message + links
    await act(async () => root.unmount());
    root = createRoot(container);
    mocks.invoke.mockResolvedValueOnce({
      data: { code: "payment_not_found" },
      error: {
        context: new Response(JSON.stringify({ code: "payment_not_found" }), { status: 404 }),
      },
    });
    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          {
            initialEntries: ["/checkout/return?payment_id=d463878a-c2f5-40ed-af60-2fcfef0e50e7"],
          },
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
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain(en.checkoutReturn.notFoundTitle);
    expect(container.textContent).not.toContain(en.checkoutReturn.failedTitle);
  });

  it("EA1: accepts all 7 full UUID return shapes and renders their respective states", async () => {
    mocks.language = "en";
    const cases = [
      {
        id: "d463878a-c2f5-40ed-af60-2fcfef0e50e7",
        response: { status: "paid", unlocked: true, kind: "subscription" },
        expectedText: en.checkoutReturn.subscriptionUnlockedTitle,
      },
      {
        id: "443b0ed5-9314-4362-8284-52933ef90c8a",
        response: { status: "paid", unlocked: true, kind: "menu_pass" },
        expectedText: en.checkoutReturn.unlockedTitle,
      },
      {
        id: "b251dc0b-12f5-4a25-893f-d785d04b0e0b",
        response: { status: "refunded", unlocked: false, kind: "menu_pass" },
        expectedText: en.checkoutReturn.refundedTitle,
      },
      {
        id: "105a481a-90be-4687-8708-4182d474d88a",
        response: { status: "refunded", unlocked: false, kind: "subscription" },
        expectedText: en.checkoutReturn.refundedTitle,
      },
      {
        id: "8d5d9ca7-4848-434e-874c-e392dbc3ce8c",
        response: { status: "disputed", unlocked: false, kind: "menu_pass" },
        expectedText: en.checkoutReturn.disputedTitle,
      },
      {
        id: "69e726c5-2a66-4444-a4b5-97ed48f3c068",
        response: { status: "expired", unlocked: false, kind: "menu_pass" },
        expectedText: en.checkoutReturn.paymentNotCompleted,
      },
      {
        id: "7a1aac4c-8b1e-4839-ad6a-07a309b8e505",
        response: { status: "expired", unlocked: false, kind: "menu_pass" },
        expectedText: en.checkoutReturn.paymentNotCompleted,
      },
    ];
    for (const c of cases) {
      await act(async () => root.unmount());
      root = createRoot(container);
      mocks.invoke.mockResolvedValueOnce({ data: c.response, error: null });
      await act(async () =>
        root.render(
          createElement(
            MemoryRouter,
            { initialEntries: [`/checkout/return?payment_id=${c.id}`] },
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
      expect(container.textContent).toContain(c.expectedText);
    }
  });

  it("Task Y: Paddle Menu Pass return without menu_id in URL uses get-payment-status menuId and renders all navigation buttons as real links", async () => {
    const menuId = "a489c458-114d-4692-950d-aa5c7adfeeb7";
    for (const [language, bundle] of [
      ["en", en],
      ["zh", zh],
    ] as const) {
      await act(async () => root.unmount());
      root = createRoot(container);
      mocks.language = language;
      mocks.invoke.mockResolvedValueOnce({
        data: {
          status: "paid",
          kind: "menu_pass",
          purchaseType: "menu_pass",
          paymentId: "00000000-0000-4000-8000-000000000001",
          menuId,
        },
        error: null,
      });
      await act(async () =>
        root.render(
          createElement(
            MemoryRouter,
            { initialEntries: ["/checkout/return?session_id=txn_01test123"] },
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
      const primaryLink = links().find((a) =>
        a.textContent?.includes(bundle.checkoutReturn.viewFullMenu)
      );
      expect(primaryLink?.tagName).toBe("A");
      expect(primaryLink?.getAttribute("href")).toBe(`/menu/${menuId}`);
      expect(container.textContent).not.toContain(bundle.checkoutReturn.viewMyPurchases);

      const secondaryLink = links().find(
        (a) => a.textContent === bundle.checkoutReturn.purchasedMenus
      );
      expect(secondaryLink?.tagName).toBe("A");
      expect(secondaryLink?.getAttribute("href")).toBe("/account/purchased-menus");
      expect(container.querySelectorAll("button")).toHaveLength(0);
    }
  });

  it("Task Y: Subscription success, refunded, disputed, and failed navigation buttons are real <a href> links", async () => {
    const menuId = "a489c458-114d-4692-950d-aa5c7adfeeb7";
    for (const [language, bundle] of [
      ["en", en],
      ["zh", zh],
    ] as const) {
      // Subscription success
      await act(async () => root.unmount());
      root = createRoot(container);
      mocks.language = language;
      mocks.invoke.mockResolvedValueOnce({
        data: { status: "paid", unlocked: true, purchaseType: "subscription" },
        error: null,
      });
      await act(async () =>
        root.render(
          createElement(
            MemoryRouter,
            { initialEntries: ["/checkout/return?session_id=txn_01sub123"] },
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
      const viewMenusLink = links().find((a) =>
        a.textContent?.includes(bundle.checkoutReturn.viewMenus)
      );
      expect(viewMenusLink?.tagName).toBe("A");
      expect(viewMenusLink?.getAttribute("href")).toBe("/menu");
      const billingLink = links().find(
        (a) => a.textContent === bundle.checkoutReturn.billingPurchases
      );
      expect(billingLink?.tagName).toBe("A");
      expect(billingLink?.getAttribute("href")).toBe("/account/billing");
      expect(container.querySelectorAll("button")).toHaveLength(0);

      // Refunded / disputed / failed with server menuId -> Back to menu is a real link
      for (const status of ["refunded", "disputed", "failed"] as const) {
        await act(async () => root.unmount());
        root = createRoot(container);
        mocks.invoke.mockResolvedValueOnce({
          data: { status, kind: "menu_pass", paymentId: "p1", menuId },
          error: null,
        });
        await act(async () =>
          root.render(
            createElement(
              MemoryRouter,
              { initialEntries: ["/checkout/return?session_id=txn_01state123"] },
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
        const backLink = links().find((a) => a.textContent === bundle.checkoutReturn.backToMenu);
        expect(backLink?.tagName).toBe("A");
        expect(backLink?.getAttribute("href")).toBe(`/menu/${menuId}`);
      }
    }
  });
});
