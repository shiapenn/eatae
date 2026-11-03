// @vitest-environment jsdom
/** ## Modification Guide: refund-eligibility client/server units with mocked transports; the decision itself is covered by test:db (refund-eligibility.sql). */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import {
  parseRefundEligibility,
  type SubscriptionRefundEligibility,
} from "@/lib/refundEligibility";
import { chargePdfExport, newExportJobKey } from "../../supabase/functions/_shared/export-log";
import { processPaymentEvent } from "../../supabase/functions/_shared/payments/fulfillment";
import { StripePaymentProvider } from "../../supabase/functions/_shared/payments/stripe-adapter";
import type { NormalizedWebhookEvent } from "../../supabase/functions/_shared/payments/types";

const mocks = vi.hoisted(() => ({
  language: "en" as "en" | "zh",
}));
vi.mock("@/i18n/LanguageContext", async () => {
  const enJson = (await import("@/i18n/locales/en.json")).default;
  const zhJson = (await import("@/i18n/locales/zh.json")).default;
  return {
    useLanguage: () => ({ t: mocks.language === "zh" ? zhJson : enJson, language: mocks.language }),
  };
});

const subscriptionResult = (
  over: Partial<SubscriptionRefundEligibility> = {}
): SubscriptionRefundEligibility => ({
  subscriptionId: "sub_1",
  startedAt: "2026-10-01T00:00:00Z",
  daysSinceStart: 24,
  inFirstCycle: true,
  exportsCounted: 0,
  eligible: true,
  reason: "eligible",
  ...over,
});

describe("parseRefundEligibility (fail closed)", () => {
  it("accepts the backend shape, including a missing subscription start", () => {
    const parsed = parseRefundEligibility({
      asOf: "2026-10-25T00:00:00Z",
      subscription: subscriptionResult(),
      menuPasses: [],
    });
    expect(parsed?.subscription?.eligible).toBe(true);
    expect(parseRefundEligibility({ subscription: null, menuPasses: [] })?.subscription).toBeNull();
  });
  it("rejects malformed results and never trusts eligible without the eligible reason", () => {
    expect(parseRefundEligibility(null)).toBeNull();
    expect(parseRefundEligibility({ subscription: { eligible: true }, menuPasses: [] })).toBeNull();
    expect(
      parseRefundEligibility({
        subscription: subscriptionResult({ reason: "renewal" }),
        menuPasses: [],
      })?.subscription?.eligible
    ).toBe(false);
  });
});

describe("atomic export charge", () => {
  it("uses one server-generated key per export and retries with the same key", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { code: "08006" } })
      .mockResolvedValueOnce({
        data: [{ allowed: true, used: 1, quota: 10, tier: "home_chef" }],
        error: null,
      });
    const result = await chargePdfExport(rpc, {
      userId: "u",
      menuId: "m",
      menuPass: false,
      consume: true,
      source: "export-menu",
    });
    expect(result.jobKey).toMatch(/^export-menu:[0-9a-f-]{36}$/);
    expect(result).toMatchObject({ allowed: true, used: 1, quota: 10 });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[0][1].p_export_key).toBe(rpc.mock.calls[1][1].p_export_key);
    expect(newExportJobKey("a")).not.toBe(newExportJobKey("a"));
  });
  it("throws after repeated failures so the export fails closed", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: "08006" } }));
    await expect(
      chargePdfExport(rpc, {
        userId: "u",
        menuId: "m",
        menuPass: true,
        consume: false,
        source: "export-menu",
      })
    ).rejects.toThrow("export_use_unavailable");
  });
});

describe("subscription start from existing Stripe events", () => {
  const db = (rpcError: unknown = null) => {
    const updates: Record<string, unknown>[] = [];
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "order", "limit"]) chain[m] = () => chain;
    chain.then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve({
        data: [{ id: "row", user_id: "owner", tier: "free", status: "active" }],
        error: null,
      }).then(resolve);
    const updateChain = { eq: async () => ({ error: null }) };
    return {
      updates,
      rpc: vi.fn(async () => ({ data: true, error: rpcError })),
      from: (table?: string) =>
        table === "subscription_refunds"
          ? { select: () => ({ eq: () => ({ limit: async () => ({ data: [], error: null }) }) }) }
          : {
              ...chain,
              update: (values: Record<string, unknown>) => {
                updates.push(values);
                return updateChain;
              },
              insert: () => chain,
              delete: () => chain,
            },
    };
  };
  const event = (
    over: Partial<NormalizedWebhookEvent["data"]> = {},
    type = "subscription.updated"
  ) =>
    ({
      id: "evt_1",
      type,
      rawType: "customer.subscription.created",
      data: {
        customerId: "cus_1",
        subscriptionId: "sub_1",
        subscriptionStatus: "active",
        subscriptionTier: "home_chef",
        subscriptionStartedAt: "2026-10-01T00:00:00.000Z",
        periodStart: "2026-10-01T00:00:00.000Z",
        periodEnd: "2026-11-01T00:00:00.000Z",
        metadata: { userId: "owner" },
        ...over,
      },
    }) as NormalizedWebhookEvent;

  it("records the start once per subscription after the unchanged plan update", async () => {
    const mock = db();
    expect((await processPaymentEvent(mock as never, event())).status).toBe("processed");
    expect(mock.updates[0]).toMatchObject({ tier: "home_chef", status: "active" });
    expect(mock.rpc).toHaveBeenCalledWith("record_subscription_start", {
      p_user: "owner",
      p_subscription: "sub_1",
      p_started_at: "2026-10-01T00:00:00.000Z",
      p_period_start: "2026-10-01T00:00:00.000Z",
      p_period_end: "2026-11-01T00:00:00.000Z",
    });
  });
  it("does not record a start for deletions or unpaid states", async () => {
    for (const e of [
      event({}, "subscription.deleted"),
      event({ subscriptionStatus: "incomplete" }),
    ]) {
      const mock = db();
      await processPaymentEvent(mock as never, e);
      expect(mock.rpc).not.toHaveBeenCalledWith("record_subscription_start", expect.anything());
    }
  });
  it("a start write failure asks Stripe to retry instead of dropping the event", async () => {
    const mock = db({ code: "08006" });
    expect((await processPaymentEvent(mock as never, event())).status).toBe("failed");
    expect(mock.updates).toHaveLength(1);
  });
  it("normalizes start_date and item-level periods (current Stripe API)", async () => {
    const provider = new StripePaymentProvider({
      checkout: { sessions: { create: vi.fn() } },
      webhooks: {
        constructEventAsync: async () => ({
          id: "evt",
          type: "customer.subscription.created",
          data: {
            object: {
              id: "sub_9",
              status: "active",
              customer: "cus_9",
              start_date: 1790000000,
              metadata: {},
              items: {
                data: [
                  {
                    current_period_start: 1790000000,
                    current_period_end: 1792678400,
                    price: { recurring: { interval: "month" }, metadata: { tier: "home_chef" } },
                  },
                ],
              },
            },
          },
        }),
      },
    });
    const normalized = await provider.parseWebhook("{}", "sig", "whsec_test");
    expect(normalized.data.subscriptionId).toBe("sub_9");
    expect(normalized.data.subscriptionStartedAt).toBe(new Date(1790000000 * 1000).toISOString());
    expect(normalized.data.periodEnd).toBe(new Date(1792678400 * 1000).toISOString());
  });
});

describe("CancellationModal refund section (backend result)", () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    mocks.language = "en";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    document.body.innerHTML = "";
  });
  const show = async (
    refund: SubscriptionRefundEligibility | null,
    refundStatus: "loading" | "ready" | "error" = "ready"
  ) => {
    const { CancellationModal } = await import("@/components/pricing/CancellationModal");
    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          {},
          createElement(CancellationModal, {
            open: true,
            onOpenChange: () => {},
            subscription: {
              tier: "home_chef",
              billingCycle: "monthly",
              status: "active",
              currentPeriodEnd: "2026-11-01T00:00:00Z",
            } as never,
            refund,
            refundStatus,
            onConfirmCancel: async () => {},
          })
        )
      )
    );
    const result = document.querySelector('[data-testid="refund-result"]');
    return { result, text: document.body.textContent ?? "" };
  };

  it("eligible: zero counted exports inside the first cycle and 30 days", async () => {
    const { result, text } = await show(subscriptionResult());
    expect(result?.getAttribute("data-eligible")).toBe("true");
    expect(text).toContain(en.cancellation.eligibleForRefund);
    expect(text).toContain(en.cancellation.pdfExportsUsed.replace("{{used}}", "0"));
  });
  for (const [reason, over] of [
    ["exports_used", { exportsCounted: 1 }],
    ["renewal", { inFirstCycle: false, daysSinceStart: 40 }],
    ["outside_30_days", { daysSinceStart: 31 }],
  ] as const)
    it(`not eligible with the reason for ${reason}`, async () => {
      const { result, text } = await show(subscriptionResult({ ...over, eligible: false, reason }));
      expect(result?.getAttribute("data-eligible")).toBe("false");
      expect(text).toContain(en.cancellation.refundReasons[reason]);
    });
  it("one export shows the exported count and is never eligible", async () => {
    const { text } = await show(
      subscriptionResult({ exportsCounted: 1, eligible: false, reason: "exports_used" })
    );
    expect(text).toContain(en.cancellation.pdfExportsUsed.replace("{{used}}", "1"));
  });
  it("missing start record or backend failure is never shown as eligible", async () => {
    for (const [refund, status] of [
      [null, "ready"],
      [subscriptionResult(), "error"],
    ] as const) {
      const { result, text } = await show(refund, status);
      expect(result?.getAttribute("data-eligible")).toBe("false");
      expect(text).toContain(en.cancellation.refundReasons.unavailable);
    }
  });
  it("tells the user to email info@eatae.xyz, links the policy and offers no refund button", async () => {
    await show(subscriptionResult());
    expect(document.querySelector('a[href="mailto:info@eatae.xyz"]')).not.toBeNull();
    expect(document.querySelector('a[href="/legal/refund"]')).not.toBeNull();
    const buttons = Array.from(document.querySelectorAll("button")).map((b) => b.textContent ?? "");
    expect(buttons.some((label) => /refund/i.test(label))).toBe(false);
  });
  it("Chinese copy uses 菜单通行证 for the Menu Pass", async () => {
    mocks.language = "zh";
    const { text } = await show(
      subscriptionResult({ exportsCounted: 2, eligible: false, reason: "exports_used" })
    );
    expect(zh.cancellation.pdfExportsUsed).toContain("菜单通行证");
    expect(text).toContain(zh.cancellation.pdfExportsUsed.replace("{{used}}", "2"));
    expect(text).toContain(zh.cancellation.refundReasons.exports_used);
  });
});
