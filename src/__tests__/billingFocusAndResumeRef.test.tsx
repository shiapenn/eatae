// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import AccountBilling from "@/pages/AccountBilling";
import { useStripeSubscription } from "@/hooks/useStripeSubscription";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  user: { id: "user-b", email: "b@example.com" },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.user, loading: false }),
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: en, language: "en" as const }),
}));

vi.mock("sonner", () => ({
  toast: {
    error: mocks.toastError,
    success: mocks.toastSuccess,
    info: vi.fn(),
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "jwt-1" } } }),
    },
    functions: { invoke: mocks.invoke },
    rpc: vi.fn().mockResolvedValue({
      data: [
        {
          weekly_menu_limit: 5,
          weekly_pdf_limit: 5,
          saved_menu_limit: -1,
          can_view_full_recipes: true,
          pdf_watermarked: false,
        },
      ],
      error: null,
    }),
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            in: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
            }),
          }),
          order: () => ({
            limit: () => ({
              maybeSingle: () => Promise.resolve({ data: null, error: null }),
            }),
          }),
          maybeSingle: () => Promise.resolve({ data: null, error: null }),
        }),
      }),
    })),
  },
}));

vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/hooks/useEndNoticeDismissal", () => ({
  useEndNoticeDismissal: () => ({ loaded: true, error: false, dismissed: false, dismiss: vi.fn() }),
}));
vi.mock("@/hooks/useRefundEligibility", () => ({
  useRefundEligibility: () => ({ data: null, isLoading: false }),
}));
vi.mock("@/hooks/useSubscriptionRefunds", () => ({
  useSubscriptionRefunds: () => ({ refunds: [], loading: false, error: false, reload: vi.fn() }),
}));

function ResumeHarness({ onReady }: { onReady: (fn: () => Promise<unknown>) => void }) {
  const { resumeSubscription } = useStripeSubscription(mocks.user as never);
  onReady(resumeSubscription);
  return null;
}

describe("BA1 & BA2: server reference display & debounced focus without double load or skeleton", () => {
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

  it("BA1: resume 502 JSON surfaces exact server reference 54DEC3673A verbatim", async () => {
    mocks.invoke.mockImplementation((fnName: string) => {
      if (fnName === "get-billing-status") {
        return Promise.resolve({
          data: { subscribed: true, tier: "home_chef", status: "active" },
          error: null,
        });
      }
      if (fnName === "manage-subscription") {
        const res = new Response(
          JSON.stringify({ code: "subscription_manage_failed", reference: "54DEC3673A" }),
          { status: 502, headers: { "Content-Type": "application/json" } }
        );
        return Promise.resolve({
          data: null,
          error: { message: "Edge Function returned a non-2xx status code", context: res },
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    let triggerResume: (() => Promise<unknown>) | null = null;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: qc },
          createElement(ResumeHarness, {
            onReady: (fn) => {
              triggerResume = fn;
            },
          })
        )
      );
    });
    await act(async () => {
      await triggerResume!();
    });

    expect(mocks.toastError).toHaveBeenCalledTimes(1);
    const msg = String(mocks.toastError.mock.calls[0][0]);
    expect(msg).toContain("54DEC3673A");
    expect(msg).not.toMatch(/\bL-[A-Z0-9]{8}\b/);
  });

  it("BA2: simultaneous focus + visibilitychange triggers one debounced refetch with no skeleton flash", async () => {
    let statusCalls = 0;
    mocks.invoke.mockImplementation((fnName: string) => {
      if (fnName === "get-billing-status") {
        statusCalls++;
        return Promise.resolve({
          data: {
            subscribed: true,
            tier: "home_chef",
            billing_cycle: "monthly",
            status: "active",
            current_period_end: "2099-12-18T07:38:00.000Z",
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: qc },
          createElement(MemoryRouter, {}, createElement(AccountBilling))
        )
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(statusCalls).toBe(1);
    expect(container.textContent).toContain("Home Chef");

    // Fire focus + visibilitychange together; only ONE debounced background refetch should run
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise((r) => setTimeout(r, 220));
    });

    expect(statusCalls).toBe(2);
    expect(container.textContent).toContain("Home Chef");
  });

  it("CA1(b): renders cancel_scheduled, end date, and Resume only for cancel_at with cancel_at_period_end=false (a2a2bef5) and monthly cancel_at_period_end=true", async () => {
    for (const payload of [
      {
        subscribed: true,
        tier: "home_chef",
        billing_cycle: "annual",
        status: "active",
        cancel_at_period_end: false,
        cancel_at: "2027-11-18T08:54:17Z",
        current_period_end: "2027-11-18T08:54:17Z",
      },
      {
        subscribed: true,
        tier: "home_chef",
        billing_cycle: "monthly",
        status: "active",
        cancel_at_period_end: true,
        cancel_at: "2099-12-18T07:38:00Z",
        current_period_end: "2099-12-18T07:38:00Z",
      },
    ]) {
      mocks.invoke.mockImplementation((fnName: string) => {
        if (fnName === "get-billing-status") {
          return Promise.resolve({ data: payload, error: null });
        }
        return Promise.resolve({ data: null, error: null });
      });

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      await act(async () => {
        root.render(
          createElement(
            QueryClientProvider,
            { client: qc },
            createElement(MemoryRouter, {}, createElement(AccountBilling))
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });

      const planCard = container.querySelector('[data-testid="plan-card"]');
      expect(planCard?.getAttribute("data-state")).toBe("cancel_scheduled");
      expect(container.textContent).toContain("Resume");
      expect(container.textContent).not.toContain("Cancel subscription");
      expect(container.textContent).not.toContain("Change plan");
    }
  });

  it("EA3: /pricing triggers one debounced focus/visibility background refetch with no skeleton flash", async () => {
    let statusCalls = 0;
    mocks.invoke.mockImplementation((fnName: string) => {
      if (fnName === "get-billing-status") {
        statusCalls += 1;
        return Promise.resolve({
          data: {
            subscribed: true,
            tier: "home_chef",
            billing_cycle: "monthly",
            status: "active",
            cancel_at_period_end: false,
            current_period_end: "2099-12-18T07:38:00Z",
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    const { default: Pricing } = await import("@/pages/Pricing");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: qc },
          createElement(MemoryRouter, {}, createElement(Pricing))
        )
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(statusCalls).toBe(1);

    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise((r) => setTimeout(r, 220));
    });
    expect(statusCalls).toBe(2);
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });
});
