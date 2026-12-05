// @vitest-environment jsdom
/** ## Modification Guide: Billing plan card per subscription state (EN/ZH, phone and desktop
 * widths) with mocked hooks, plus the portal hook's coded-error toasts; no network. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import { fillCopy } from "@/lib/localeFormat";
import { USAGE_LIMITS } from "@/config/usageLimits";

const mocks = vi.hoisted(() => ({
  language: "en" as "en" | "zh",
  subscription: null as Record<string, unknown> | null,
  stripeStatus: null as Record<string, unknown> | null,
  refunds: [] as Array<Record<string, unknown>>,
  dismissedKey: null as string | null,
  rpc: vi.fn(async () => ({ data: true, error: null })),
  openCustomerPortal: vi.fn(),
  resumeSubscription: vi.fn(),
  checkSubscription: vi.fn(),
  invoke: vi.fn(),
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}));
vi.mock("@/i18n/LanguageContext", async () => {
  const enT = (await import("@/i18n/locales/en.json")).default;
  const zhT = (await import("@/i18n/locales/zh.json")).default;
  return {
    useLanguage: () => ({ t: mocks.language === "zh" ? zhT : enT, language: mocks.language }),
  };
});
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "owner" }, loading: false }) }));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({
    subscription: mocks.subscription,
    usage: { weeklyMenus: 1, weeklyPdfs: 1 },
    limits: { weeklyMenuLimit: 20, weeklyPdfLimit: 10 },
    refreshUsage: vi.fn(async () => undefined),
    loading: false,
  }),
}));
vi.mock("@/hooks/useRefundEligibility", () => ({
  useRefundEligibility: () => ({ data: null, isError: false }),
}));
vi.mock("@/hooks/useSubscriptionRefunds", () => ({
  useSubscriptionRefunds: () => ({ refunds: mocks.refunds, error: false, reload: vi.fn() }),
}));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/pricing", () => ({
  ChangePlanModal: () => null,
  UsageDisplay: () => null,
  CancellationModal: (props: { open: boolean; onConfirmCancel: () => Promise<void> }) =>
    props.open
      ? createElement("button", { "data-testid": "confirm-cancel", onClick: props.onConfirmCancel })
      : null,
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { subscription_end_notice_dismissed: mocks.dismissedKey },
            error: null,
          }),
        }),
      }),
    }),
    functions: { invoke: mocks.invoke },
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { access_token: "token" } } })),
    },
  },
}));

const END = "2099-12-01T06:55:49.000Z";
const paidRow = {
  tier: "home_chef",
  status: "active",
  billingCycle: "monthly",
  currentPeriodEnd: END,
  cancelAtPeriodEnd: false,
  cancelAt: null,
  stripeSubscriptionId: "sub_1",
};
const STATES = {
  renewing: { row: paidRow, stripe: null },
  cancel_scheduled: {
    row: paidRow,
    stripe: {
      subscribed: true,
      tier: "home_chef",
      billingCycle: "monthly",
      subscriptionEnd: END,
      cancelAtPeriodEnd: true,
      cancelAt: END,
      status: "active",
      state: "cancel_scheduled",
      subscriptionId: "sub_1",
    },
  },
  past_due: { row: { ...paidRow, status: "past_due" }, stripe: null },
  ended: { row: { ...paidRow, tier: "free", status: "canceled" }, stripe: null },
  free: { row: { ...paidRow, tier: "free", currentPeriodEnd: null }, stripe: null },
} as const;
const REFUND = {
  charge_id: "ch_1",
  stripe_subscription_id: "sub_1",
  tier: "home_chef",
  billing_cycle: "monthly",
  amount_paid_cents: 799,
  amount_refunded_cents: 400,
  currency: "USD",
  paid_at: "2026-11-01T06:55:49.000Z",
  refunded_at: "2026-11-01T10:00:00.000Z",
  receipt_url: "https://pay.stripe.com/receipts/x",
};

describe("Billing plan card by subscription state", () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
    sessionStorage.clear();
    mocks.openCustomerPortal.mockResolvedValue({
      ok: false,
      code: "cancellation_already_scheduled",
    });
    mocks.resumeSubscription.mockResolvedValue({ ok: true, code: "resumed" });
    mocks.checkSubscription.mockResolvedValue(null);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  async function render() {
    vi.doMock("@/hooks/useStripeSubscription", () => ({
      useStripeSubscription: () => ({
        createCheckout: vi.fn(),
        checkSubscription: mocks.checkSubscription,
        openCustomerPortal: mocks.openCustomerPortal,
        resumeSubscription: mocks.resumeSubscription,
        stripeStatus: mocks.stripeStatus,
        isLoading: false,
      }),
    }));
    const { default: AccountBilling } = await import("@/pages/AccountBilling");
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
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
    });
  }
  const card = () => container.querySelector('[data-testid="plan-card"]') as HTMLElement;
  const button = (label: string) =>
    Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.includes(label));

  for (const language of ["en", "zh"] as const)
    for (const width of [375, 1280])
      for (const name of Object.keys(STATES) as Array<keyof typeof STATES>)
        it(`${language} ${width}px: ${name}`, async () => {
          Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
          mocks.language = language;
          mocks.subscription = STATES[name].row;
          mocks.stripeStatus = STATES[name].stripe;
          const t = language === "zh" ? zh : en;
          await render();
          expect(card().dataset.state).toBe(name);
          const status = container.querySelector('[data-testid="plan-status"]')?.textContent ?? "";
          const cancel = button(t.accountActions.cancelSubscription);
          const change = button(t.accountActions.changePlan);
          const resume = button(t.billing.resume);
          expect(card().textContent).not.toMatch(/\{\w+\}/);
          if (name === "renewing") {
            expect(status).toContain(t.billing.nextRenewal);
            expect(container.textContent).not.toContain(t.billing.resumeToChangePlan);
            expect(cancel).toBeDefined();
            expect(change?.disabled).toBe(false);
            expect(resume).toBeUndefined();
          } else if (name === "cancel_scheduled") {
            expect(status).not.toContain(t.billing.nextRenewal);
            expect(status).toContain(t.billing.cancelScheduled.split("{tier}")[0].trim());
            expect(status).toContain(t.pricing.tiers.homeChef);
            // Resume is the only action; no disabled Change Plan; the hint appears once.
            expect(resume).toBeDefined();
            expect(cancel).toBeUndefined();
            expect(change).toBeUndefined();
            expect(container.querySelectorAll("button")).toHaveLength(1);
            expect(container.textContent!.split(t.billing.resumeToChangePlan)).toHaveLength(2);
            // Shared black primary (hero) variant, never the gold default or inline color.
            expect(resume?.className).toContain("bg-hero");
            expect(resume?.className).toContain("text-hero-foreground");
            expect(resume!.className).not.toContain("bg-primary");
            expect(resume!.getAttribute("style")).toBeNull();
            // Plan details unchanged (limits filled from plan data); no refund sentence.
            const features = fillCopy(t.billing.homeChefFeatures, {
              menus: USAGE_LIMITS.home_chef.weeklyMenuLimit,
              pdfs: USAGE_LIMITS.home_chef.weeklyPdfLimit,
            });
            expect(features).not.toMatch(/\{\w+\}/);
            expect(card().textContent).toContain(features);
            expect(card().textContent).not.toMatch(/refund|退款/i);
            expect(container.querySelector('a[href="/legal/refund"]')).toBeNull();
          } else if (name === "past_due") {
            expect(container.textContent).toContain(t.billing.pastDueTitle);
            expect(button(t.billing.updatePaymentMethod)).toBeDefined();
            expect(status).not.toContain(t.billing.nextRenewal);
          } else {
            expect(card().textContent).toContain(t.pricing.tiers.free);
            expect(status).not.toContain(t.billing.nextRenewal);
            expect(cancel).toBeUndefined();
            // Free plan: "Choose a plan" is the only plan action, in the black primary style.
            const choose = button(t.billing.reactivate);
            expect(choose?.disabled).toBe(false);
            expect(choose?.className).toContain("bg-hero");
            if (name === "ended") expect(container.textContent).toContain(t.billing.canceledTitle);
          }
        });

  // Refund: Stripe still reports the subscription active and the stored row is stale (missed
  // webhook) -> the card still shows Free, with no renewal/Cancel/Resume/Change Plan.
  for (const language of ["en", "zh"] as const)
    for (const width of [375, 1280])
      it(`${language} ${width}px: refunded subscription shows Free plus the refund record`, async () => {
        Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
        mocks.language = language;
        mocks.subscription = paidRow;
        mocks.stripeStatus = null;
        mocks.refunds = [REFUND];
        const t = language === "zh" ? zh : en;
        try {
          await render();
          expect(card().dataset.state).toBe("ended");
          expect(card().textContent).toContain(t.pricing.tiers.free);
          expect(container.querySelector('[data-testid="plan-status"]')).toBeNull();
          expect(button(t.accountActions.cancelSubscription)).toBeUndefined();
          expect(button(t.billing.resume)).toBeUndefined();
          expect(button(t.accountActions.changePlan)).toBeUndefined();
          expect(button(t.billing.reactivate)?.disabled).toBe(false);
          const record = container.querySelector(
            '[data-testid="subscription-refund-record"]'
          ) as HTMLElement;
          expect(record).not.toBeNull();
          const money = (cents: number) =>
            new Intl.NumberFormat(language === "zh" ? "zh-CN" : "en-US", {
              style: "currency",
              currency: "USD",
            }).format(cents / 100);
          expect(record.textContent).toContain(
            fillCopy(t.billing.refundAmount, { refunded: money(400), paid: money(799) })
          );
          expect(record.textContent).toContain(t.billing.refundStatus);
          expect(record.textContent).toContain(t.pricing.tiers.homeChef);
          expect(record.textContent).toContain(t.billing.cycleMonthly);
          expect(record.textContent).toContain(
            language === "zh" ? "2026年11月1日" : "November 1, 2026"
          );
          expect(record.textContent).not.toMatch(/\{\w+\}/);
          expect(record.querySelector('a[href^="https://pay.stripe.com/"]')).not.toBeNull();
        } finally {
          mocks.refunds = [];
        }
      });

  it("Resume calls the resume action and re-reads the state", async () => {
    mocks.language = "en";
    mocks.subscription = STATES.cancel_scheduled.row;
    mocks.stripeStatus = STATES.cancel_scheduled.stripe;
    await render();
    await act(async () => button(en.billing.resume)!.click());
    expect(mocks.resumeSubscription).toHaveBeenCalledTimes(1);
  });

  it("a Cancel answered with cancellation_already_scheduled refreshes instead of erroring", async () => {
    mocks.language = "en";
    mocks.subscription = STATES.renewing.row;
    mocks.stripeStatus = null;
    await render();
    await act(async () => button(en.accountActions.cancelSubscription)!.click());
    await act(async () =>
      (container.querySelector('[data-testid="confirm-cancel"]') as HTMLButtonElement).click()
    );
    expect(mocks.openCustomerPortal).toHaveBeenCalledTimes(1);
    expect(mocks.checkSubscription).toHaveBeenCalled();
    expect(sessionStorage.getItem("billing_portal_active")).toBeNull();
  });

  it("after a portal return shows 'Updating your subscription…' and never a stale renewal", async () => {
    mocks.language = "en";
    mocks.subscription = STATES.renewing.row;
    mocks.stripeStatus = null;
    mocks.checkSubscription.mockImplementation(() => new Promise(() => undefined));
    sessionStorage.setItem("billing_portal_active", JSON.stringify({ at: 1, intent: "cancel" }));
    await render();
    const status = container.querySelector('[data-testid="plan-status"]')?.textContent ?? "";
    expect(status).toContain(en.billing.updating);
    expect(status).not.toContain(en.billing.nextRenewal);
    expect(button(en.accountActions.cancelSubscription)).toBeUndefined();
  });
  // Card order in every state: notices, Current plan, Usage this week, Refund records.
  const ORDER_STATES = ["renewing", "cancel_scheduled", "ended", "past_due", "refunded"] as const;
  for (const name of ORDER_STATES)
    it(`card order: ${name}`, async () => {
      mocks.language = "en";
      const base = name === "refunded" ? STATES.renewing : STATES[name];
      mocks.subscription = base.row;
      mocks.stripeStatus = base.stripe;
      mocks.refunds = [REFUND];
      try {
        await render();
        const order = Array.from(
          container.querySelectorAll('[data-testid="billing-cards"] > [data-card]')
        ).map((el) => (el as HTMLElement).dataset.card);
        const cards = order.filter((c) => c !== "notice");
        // Refunds only attach to the refunded subscription in the refunded state; the record
        // card still lists history last in every state.
        expect(cards).toEqual(["current-plan", "usage", "refund-records"]);
        expect(order.lastIndexOf("notice")).toBeLessThan(order.indexOf("current-plan"));
        if (name === "past_due" || name === "ended" || name === "refunded")
          expect(order[0]).toBe("notice");
      } finally {
        mocks.refunds = [];
      }
    });

  // "Subscription ended" is a dismissible notice (no "Choose a plan" inside); the dismissal is
  // stored on the owner's profile and only hides the same ending.
  for (const language of ["en", "zh"] as const)
    for (const reason of ["ended", "refunded"] as const)
      it(`ended notice dismiss + persistence (${language}, ${reason})`, async () => {
        mocks.language = language;
        const t = language === "zh" ? zh : en;
        mocks.subscription = reason === "ended" ? STATES.ended.row : paidRow;
        mocks.stripeStatus = null;
        mocks.refunds = reason === "refunded" ? [REFUND] : [];
        mocks.dismissedKey = null;
        try {
          await render();
          const notice = () =>
            container.querySelector('[data-testid="subscription-ended-notice"]') as HTMLElement;
          expect(notice()).not.toBeNull();
          expect(notice().textContent).toContain(t.billing.canceledTitle);
          expect(notice().textContent).not.toContain(t.billing.reactivate);
          const close = notice().querySelector(
            `button[aria-label="${t.billing.dismissNotice}"]`
          ) as HTMLButtonElement;
          await act(async () => close.click());
          expect(notice()).toBeNull();
          expect(mocks.rpc).toHaveBeenCalledWith("dismiss_subscription_end_notice", {
            p_key: expect.any(String),
          });
          const key = (mocks.rpc.mock.calls.at(-1) as unknown as [string, { p_key: string }])[1]
            .p_key;
          expect(window.localStorage.length).toBe(0);
          // Next visit with the stored key: stays hidden.
          act(() => root.unmount());
          root = createRoot(container);
          mocks.dismissedKey = key;
          await render();
          expect(notice()).toBeNull();
          // A later, different ending: shows again.
          act(() => root.unmount());
          root = createRoot(container);
          mocks.dismissedKey = `${key}-older`;
          await render();
          expect(notice()).not.toBeNull();
        } finally {
          mocks.refunds = [];
          mocks.dismissedKey = null;
        }
      });
});

describe("portal hook: a repeated Cancel never surfaces a raw non-2xx", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.doUnmock("@/hooks/useStripeSubscription");
  });
  async function callPortal(error: unknown) {
    mocks.invoke.mockResolvedValue({ data: null, error });
    const { useStripeSubscription } = await vi.importActual<
      typeof import("@/hooks/useStripeSubscription")
    >("@/hooks/useStripeSubscription");
    let hook: ReturnType<typeof useStripeSubscription> | undefined;
    const user = { id: "owner" };
    function Probe() {
      hook = useStripeSubscription(user as never);
      return null;
    }
    const container = document.createElement("div");
    const root = createRoot(container);
    mocks.invoke.mockResolvedValueOnce({ data: { subscribed: false, tier: "free" }, error: null });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () =>
      root.render(createElement(QueryClientProvider, { client }, createElement(Probe)))
    );
    mocks.invoke.mockResolvedValue({ data: null, error });
    let result: unknown;
    await act(async () => {
      if (!hook) throw new Error("hook not mounted");
      result = await hook.openCustomerPortal("https://eatae.xyz/account/billing", {
        flowType: "subscription_cancel",
        subscriptionId: "sub_1",
      });
    });
    act(() => root.unmount());
    client.clear();
    return result;
  }
  const allToasts = () =>
    [...mocks.toast.info.mock.calls, ...mocks.toast.error.mock.calls].map((c) => String(c[0]));
  it("409 cancellation_already_scheduled shows the friendly message", async () => {
    mocks.language = "en";
    const result = await callPortal({
      message: "Edge Function returned a non-2xx status code",
      context: new Response(JSON.stringify({ code: "cancellation_already_scheduled" }), {
        status: 409,
      }),
    });
    expect(result).toEqual({ ok: false, code: "cancellation_already_scheduled" });
    expect(mocks.toast.info).toHaveBeenCalledTimes(1);
    expect(allToasts()[0]).toContain(en.billing.errors.cancellation_already_scheduled);
    expect(allToasts()[0]).toMatch(/Ref: L-[A-F0-9]{8}/);
    expect(allToasts().join(" ")).not.toMatch(/non-2xx/);
  });
  it("an unreadable error falls back to the billing_unavailable translated message with L- reference (ZH)", async () => {
    mocks.language = "zh";
    await callPortal({ message: "Edge Function returned a non-2xx status code" });
    expect(mocks.toast.error).toHaveBeenCalledTimes(1);
    expect(allToasts()[0]).toContain(zh.billing.errors.billing_unavailable);
    expect(allToasts()[0]).toMatch(/参考编号: L-[A-F0-9]{8}/);
    expect(allToasts().join(" ")).not.toMatch(/non-2xx/);
  });
});
