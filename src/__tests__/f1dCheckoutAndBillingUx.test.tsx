// @vitest-environment jsdom
/** ## Modification Guide: F1d frontend UX tests for CheckoutReturn (signed-out sign-in card & txn_ payment_not_found retry), Paddle overdue notice, and downgrade_too_close_to_renewal UI messaging. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  language: "en" as "en" | "zh",
  auth: { user: { id: "owner" } as { id: string } | null, loading: false },
  authModalProps: null as { open: boolean; defaultMode?: string; redirectUri?: string } | null,
  toastError: vi.fn(),
  toastInfo: vi.fn(),
  toastSuccess: vi.fn(),
  stripeStatus: {
    subscribed: true,
    tier: "pro_host",
    billingCycle: "monthly",
    subscriptionEnd: "2099-12-26T09:06:14Z",
    cancelAtPeriodEnd: false,
    cancelAt: null,
    state: "past_due",
    status: "past_due",
    provider: "paddle" as "paddle" | "stripe" | undefined,
    subscriptionId: "sub_01paddle",
  },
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
  supabase: {
    functions: { invoke: mocks.invoke },
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { access_token: "tok" } }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));
vi.mock("sonner", () => ({
  toast: {
    error: mocks.toastError,
    info: mocks.toastInfo,
    success: mocks.toastSuccess,
  },
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/AuthModal", () => ({
  AuthModal: (props: { open: boolean; defaultMode?: string; redirectUri?: string }) => {
    mocks.authModalProps = props;
    return props.open
      ? createElement("div", { "data-testid": "auth-modal" }, "auth-modal-open")
      : null;
  },
}));

import CheckoutReturn from "@/pages/CheckoutReturn";
import { useStripeSubscription } from "@/hooks/useStripeSubscription";

function makeErrorResponse(status: number, body: Record<string, unknown>) {
  return {
    data: body,
    error: {
      context: new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
    },
  };
}

describe("F1d CheckoutReturn signed-out card & txn_ payment_not_found retry", () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.language = "en";
    mocks.auth = { user: { id: "owner" }, loading: false };
    mocks.authModalProps = null;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await act(async () => root.unmount());
    container.remove();
  });

  for (const [language, bundle] of [
    ["en", en],
    ["zh", zh],
  ] as const) {
    it(`signed-out user (${language}) sees sign-in card without spinner or success claim and preserves return URL`, async () => {
      mocks.language = language;
      mocks.auth = { user: null, loading: false };
      window.history.replaceState(null, "", "/checkout/return?session_id=txn_01abc123");

      await act(async () =>
        root.render(
          createElement(
            MemoryRouter,
            { initialEntries: ["/checkout/return?session_id=txn_01abc123"] },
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

      expect(mocks.invoke).not.toHaveBeenCalled();
      expect(container.textContent).toContain(bundle.checkoutReturn.signInRequiredTitle);
      expect(container.textContent).toContain(bundle.checkoutReturn.signInRequiredBody);
      expect(container.textContent).not.toContain(bundle.checkoutReturn.confirmingTitle);
      expect(container.textContent).not.toContain(bundle.checkoutReturn.unlockedTitle);
      expect(container.textContent).not.toContain(bundle.checkoutReturn.subscriptionUnlockedTitle);

      const signInBtn = Array.from(container.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === bundle.checkoutReturn.signInButton
      );
      expect(signInBtn).toBeDefined();
      await act(async () => signInBtn!.click());

      expect(container.querySelector('[data-testid="auth-modal"]')).not.toBeNull();
      expect(mocks.authModalProps?.defaultMode).toBe("signin");
      expect(mocks.authModalProps?.redirectUri).toContain(
        "/checkout/return?session_id=txn_01abc123"
      );
    });
  }

  it("txn_ session retries payment_not_found during 15x2s window then shows processing with /account/billing link", async () => {
    vi.useFakeTimers();
    mocks.invoke.mockImplementation(async () =>
      makeErrorResponse(404, { code: "payment_not_found" })
    );

    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ["/checkout/return?session_id=txn_01slowwebhook0000000000"] },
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

    // First attempt ran; still confirming, not not_found
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain(en.checkoutReturn.confirmingTitle);
    expect(container.textContent).not.toContain(en.checkoutReturn.notFoundTitle);

    // Advance through all 14 remaining 2s intervals (total 15 attempts)
    for (let i = 0; i < 14; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
    }

    expect(mocks.invoke).toHaveBeenCalledTimes(15);
    expect(container.textContent).toContain(en.checkoutReturn.processingTitle);
    expect(container.textContent).not.toContain(en.checkoutReturn.notFoundTitle);
    const billingLink = Array.from(container.querySelectorAll("a")).find(
      (a) => a.getAttribute("href") === "/account/billing"
    );
    expect(billingLink).toBeDefined();
    expect(billingLink?.textContent).toBe(en.checkoutReturn.billingPurchases);
  });

  it("txn_ session unlocks if payment_not_found clears on a subsequent poll attempt", async () => {
    vi.useFakeTimers();
    mocks.invoke
      .mockResolvedValueOnce(makeErrorResponse(404, { code: "payment_not_found" }))
      .mockResolvedValueOnce(makeErrorResponse(404, { code: "payment_not_found" }))
      .mockResolvedValueOnce({
        data: { status: "paid", unlocked: true, purchaseType: "subscription" },
        error: null,
      });

    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ["/checkout/return?session_id=txn_01recovers0000000000000"] },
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
      await vi.advanceTimersByTimeAsync(2000);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(mocks.invoke).toHaveBeenCalledTimes(3);
    expect(container.textContent).toContain(en.checkoutReturn.subscriptionUnlockedTitle);
  });

  it("preserves immediate error handling for invalid_payment_id, non-txn_ not_found, 429, and 500", async () => {
    const cases = [
      {
        url: "/checkout/return?session_id=txn_01bad000000000000000000",
        response: makeErrorResponse(400, { code: "invalid_payment_id" }),
        expectedText: en.checkoutReturn.notFoundTitle,
      },
      {
        url: "/checkout/return?session_id=cs_test_12345",
        response: makeErrorResponse(404, { code: "payment_not_found" }),
        expectedText: en.checkoutReturn.notFoundTitle,
      },
      {
        url: "/checkout/return?session_id=txn_01ratelimit000000000000",
        response: makeErrorResponse(429, { code: "rate_limit_exceeded" }),
        expectedText: en.billing.errors.rate_limit_exceeded,
      },
      {
        url: "/checkout/return?session_id=txn_01servererr000000000000",
        response: makeErrorResponse(500, { code: "internal_error" }),
        expectedText: en.checkoutReturn.verifyFailed,
      },
    ];

    for (const c of cases) {
      mocks.invoke.mockReset();
      mocks.invoke.mockResolvedValueOnce(c.response);
      await act(async () => root.unmount());
      root = createRoot(container);

      await act(async () =>
        root.render(
          createElement(
            MemoryRouter,
            { initialEntries: [c.url] },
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
        await new Promise((r) => setTimeout(r, 10));
      });

      expect(mocks.invoke).toHaveBeenCalledTimes(1);
      expect(container.textContent).toContain(c.expectedText);
    }
  });
});

describe("F1d downgrade_too_close_to_renewal UI messaging (EN & ZH)", () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth = { user: { id: "owner" }, loading: false };
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  for (const [language, bundle] of [
    ["en", en],
    ["zh", zh],
  ] as const) {
    it(`surfaces downgrade_too_close_to_renewal in ${language} via toast.error and hook error`, async () => {
      mocks.language = language;
      mocks.invoke.mockResolvedValue(
        makeErrorResponse(409, {
          ok: false,
          code: "downgrade_too_close_to_renewal",
          error: "downgrade_too_close_to_renewal",
        })
      );

      let api: ReturnType<typeof useStripeSubscription> | null = null;
      function Harness() {
        api = useStripeSubscription({ id: "owner" } as never);
        return createElement("div", { "data-testid": "err" }, api.error ?? "");
      }

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      await act(async () =>
        root.render(createElement(QueryClientProvider, { client: qc }, createElement(Harness)))
      );

      let result: { ok: boolean; code?: string } | null = null;
      await act(async () => {
        result = await api!.openCustomerPortal("https://eatae.xyz/account/billing", {
          flowType: "subscription_update",
          tier: "home_chef",
          billingCycle: "monthly",
        });
      });

      expect(result).toEqual({ ok: false, code: "downgrade_too_close_to_renewal" });
      expect(mocks.toastError).toHaveBeenCalledWith(
        expect.stringContaining(bundle.billing.errors.downgrade_too_close_to_renewal)
      );
      expect(container.querySelector('[data-testid="err"]')?.textContent).toContain(
        bundle.billing.errors.downgrade_too_close_to_renewal
      );
    });

    it(`F1f (${language}): surfaces 409 scheduled_change_in_progress via toast.error and hook error`, async () => {
      mocks.language = language;
      mocks.invoke.mockResolvedValue(
        makeErrorResponse(409, {
          ok: false,
          code: "scheduled_change_in_progress",
          error: "scheduled_change_in_progress",
        })
      );

      let api: ReturnType<typeof useStripeSubscription> | null = null;
      function Harness() {
        api = useStripeSubscription({ id: "owner" } as never);
        return createElement("div", { "data-testid": "err" }, api.error ?? "");
      }

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      await act(async () =>
        root.render(createElement(QueryClientProvider, { client: qc }, createElement(Harness)))
      );

      let result: { ok: boolean; code?: string } | null = null;
      await act(async () => {
        result = await api!.openCustomerPortal("https://eatae.xyz/account/billing", {
          flowType: "subscription_update",
          tier: "home_chef",
          billingCycle: "monthly",
        });
      });

      expect(result).toEqual({ ok: false, code: "scheduled_change_in_progress" });
      expect(mocks.toastError).toHaveBeenCalledWith(
        expect.stringContaining(bundle.billing.errors.scheduled_change_in_progress)
      );
      expect(container.querySelector('[data-testid="err"]')?.textContent).toContain(
        bundle.billing.errors.scheduled_change_in_progress
      );
    });

    it(`F1f (${language}): clicking "Keep my current plan" surfaces 409 scheduled_change_in_progress via toast.error`, async () => {
      mocks.language = language;
      mocks.invoke.mockResolvedValue(
        makeErrorResponse(409, {
          ok: false,
          code: "scheduled_change_in_progress",
          error: "scheduled_change_in_progress",
        })
      );

      let result: { ok: boolean; code?: string } | null = null;
      function KeepPlanHarness() {
        const api = useStripeSubscription({ id: "owner" } as never);
        return createElement(
          "div",
          null,
          createElement(
            "button",
            {
              type: "button",
              onClick: async () => {
                result = await api.cancelScheduledChange();
              },
            },
            bundle.billing.keepCurrentPlan
          ),
          createElement("div", { "data-testid": "keep-err" }, api.error ?? "")
        );
      }

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      await act(async () =>
        root.render(
          createElement(QueryClientProvider, { client: qc }, createElement(KeepPlanHarness))
        )
      );

      const keepBtn = Array.from(container.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === bundle.billing.keepCurrentPlan
      );
      expect(keepBtn).toBeTruthy();

      await act(async () => {
        keepBtn!.click();
      });

      expect(mocks.invoke).toHaveBeenCalledWith("manage-subscription", {
        body: { action: "cancel_scheduled_change" },
      });
      expect(result).toEqual({ ok: false, code: "scheduled_change_in_progress" });
      expect(mocks.toastError).toHaveBeenCalledWith(
        expect.stringContaining(bundle.billing.errors.scheduled_change_in_progress)
      );
      expect(container.querySelector('[data-testid="keep-err"]')?.textContent).toContain(
        bundle.billing.errors.scheduled_change_in_progress
      );
    });
  }
});
