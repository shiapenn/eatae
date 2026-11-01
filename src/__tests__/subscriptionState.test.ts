/** ## Modification Guide: the shared subscription state mapper (backend + Billing page), the
 * resume core and the webhook's cancellation-field persistence; no Stripe or hosted calls. */
import { describe, expect, it, vi } from "vitest";
import {
  resolveSubscriptionState,
  stripeSubscriptionFields,
} from "../../supabase/functions/_shared/payments/subscription-state";
import {
  resumeOwnSubscription,
  type ResumeDeps,
} from "../../supabase/functions/_shared/payments/subscription-resume";
import { StripePaymentProvider } from "../../supabase/functions/_shared/payments/stripe-adapter";
import { processPaymentEvent } from "../../supabase/functions/_shared/payments/fulfillment";

const NOW = Date.parse("2026-11-01T08:00:00Z");
const END = "2026-12-01T06:55:49.000Z";
const base = { tier: "home_chef", status: "active", currentPeriodEnd: END };

describe("resolveSubscriptionState", () => {
  it("neither flag: renewing with the period end as next renewal", () => {
    expect(resolveSubscriptionState({ ...base, cancelAtPeriodEnd: false }, NOW)).toEqual({
      state: "renewing",
      tier: "home_chef",
      renewsAt: END,
      endsAt: null,
    });
  });
  it("cancel_at_period_end only: cancellation scheduled, ends at period end, no renewal", () => {
    const r = resolveSubscriptionState({ ...base, cancelAtPeriodEnd: true }, NOW);
    expect(r).toMatchObject({ state: "cancel_scheduled", endsAt: END, renewsAt: null });
  });
  it("cancel_at only: cancellation scheduled at that date", () => {
    const at = "2026-11-20T00:00:00.000Z";
    const r = resolveSubscriptionState({ ...base, cancelAtPeriodEnd: false, cancelAt: at }, NOW);
    expect(r).toMatchObject({ state: "cancel_scheduled", endsAt: at, renewsAt: null });
  });
  it("both set (what the Stripe portal does): scheduled, cancel_at wins", () => {
    const r = resolveSubscriptionState({ ...base, cancelAtPeriodEnd: true, cancelAt: END }, NOW);
    expect(r).toMatchObject({ state: "cancel_scheduled", endsAt: END });
  });
  it("past_due: payment issue state without a renewal date", () => {
    expect(resolveSubscriptionState({ ...base, status: "past_due" }, NOW)).toMatchObject({
      state: "past_due",
      renewsAt: null,
    });
  });
  it("ended: deleted subscription (status canceled) and passed end dates", () => {
    expect(resolveSubscriptionState({ tier: "free", status: "canceled" }, NOW).state).toBe("ended");
    const after = Date.parse(END) + 1;
    expect(resolveSubscriptionState({ ...base, cancelAtPeriodEnd: true }, after)).toMatchObject({
      state: "ended",
      tier: "home_chef",
      endsAt: END,
    });
    // A passed period is never shown as an upcoming renewal.
    expect(resolveSubscriptionState(base, after).renewsAt).toBeNull();
  });
  it("free and missing input", () => {
    expect(resolveSubscriptionState({ tier: "free", status: "active" }, NOW).state).toBe("free");
    expect(resolveSubscriptionState(null, NOW).state).toBe("free");
  });
  it("reads the period from items for newer Stripe API versions", () => {
    const f = stripeSubscriptionFields({
      status: "active",
      cancel_at_period_end: true,
      cancel_at: 1796108149,
      items: { data: [{ current_period_end: 1796108149, current_period_start: 1793516149 }] },
    });
    expect(f).toMatchObject({
      cancelAtPeriodEnd: true,
      cancelAt: "2026-12-01T06:55:49.000Z",
      currentPeriodEnd: "2026-12-01T06:55:49.000Z",
    });
  });
});

function resumeDeps(
  sub: Record<string, unknown>,
  row = { tier: "home_chef", stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1" } as
    Parameters<ResumeDeps["persist"]>[2] | null
) {
  let current = { ...sub };
  const update = vi.fn(async (_id: string, params: Record<string, unknown>) => {
    if ("cancel_at_period_end" in params)
      current.cancel_at_period_end = params.cancel_at_period_end;
    if (params.cancel_at === "") current.cancel_at = null;
    current = { ...current };
    return current;
  });
  const persist = vi.fn(async () => undefined);
  const deps: ResumeDeps = {
    loadOwnRow: vi.fn(async () => row as never),
    retrieve: vi.fn(async () => current),
    update,
    persist,
    now: () => NOW,
  };
  return { deps, update, persist };
}
const scheduled = {
  customer: "cus_1",
  status: "active",
  cancel_at_period_end: true,
  cancel_at: 1796108149,
  canceled_at: 1793519110,
  items: { data: [{ current_period_end: 1796108149 }] },
};

describe("resume-subscription core", () => {
  it("resumes the owner's own scheduled cancellation and clears both fields", async () => {
    const { deps, update, persist } = resumeDeps(scheduled);
    const out = await resumeOwnSubscription(deps, "owner");
    expect(out).toMatchObject({
      status: 200,
      body: { code: "resumed", subscription: { state: "renewing" } },
    });
    expect(update).toHaveBeenCalledWith("sub_1", { cancel_at_period_end: false });
    expect(update).toHaveBeenCalledWith("sub_1", { cancel_at: "" });
    expect(persist).toHaveBeenCalledWith(
      "owner",
      "sub_1",
      expect.objectContaining({ cancel_at_period_end: false, cancel_at: null, canceled_at: null })
    );
  });
  it("is idempotent: a second call finds nothing scheduled and changes nothing in Stripe", async () => {
    const { deps, update } = resumeDeps(scheduled);
    await resumeOwnSubscription(deps, "owner");
    update.mockClear();
    const again = await resumeOwnSubscription(deps, "owner");
    expect(again).toMatchObject({ status: 200, body: { code: "not_scheduled" } });
    expect(update).not.toHaveBeenCalled();
  });
  it("not scheduled: 200 with the current state, no Stripe update", async () => {
    const { deps, update } = resumeDeps({
      ...scheduled,
      cancel_at_period_end: false,
      cancel_at: null,
    });
    const out = await resumeOwnSubscription(deps, "owner");
    expect(out).toMatchObject({
      status: 200,
      body: { code: "not_scheduled", subscription: { state: "renewing" } },
    });
    expect(update).not.toHaveBeenCalled();
  });
  it("refuses a subscription that belongs to another Stripe customer", async () => {
    const { deps, update, persist } = resumeDeps({ ...scheduled, customer: "cus_other" });
    expect(await resumeOwnSubscription(deps, "owner")).toEqual({
      status: 403,
      body: { code: "subscription_not_owned" },
    });
    expect(update).not.toHaveBeenCalled();
    expect(persist).not.toHaveBeenCalled();
  });
  it("no subscription on the caller's own row: 404 no_subscription", async () => {
    const { deps } = resumeDeps(scheduled, null);
    expect(await resumeOwnSubscription(deps, "owner")).toEqual({
      status: 404,
      body: { code: "no_subscription" },
    });
  });
  it("an ended subscription cannot be resumed", async () => {
    const { deps, update } = resumeDeps({ ...scheduled, status: "canceled" });
    expect((await resumeOwnSubscription(deps, "owner")).status).toBe(409);
    expect(update).not.toHaveBeenCalled();
  });
});

describe("webhook persists Stripe cancellation fields (additive, idempotent)", () => {
  it("stores cancel flag, cancel_at, canceled_at and the item period end; replay writes the same", async () => {
    const event = {
      id: "evt_cancel",
      type: "customer.subscription.updated",
      data: {
        object: { ...scheduled, id: "sub_1", customer: "cus_1", metadata: { userId: "owner" } },
      },
    };
    const provider = new StripePaymentProvider({
      webhooks: { constructEventAsync: vi.fn(async () => event) },
    } as never);
    const normalized = await provider.parseWebhook("{}", "sig", "whsec");
    const updates: Record<string, unknown>[] = [];
    const chain = {
      select: () => chain,
      eq: () => chain,
      then: (resolve: (v: unknown) => void) =>
        resolve({
          data: [
            {
              id: "row",
              user_id: "owner",
              tier: "home_chef",
              status: "active",
              billing_cycle: "monthly",
            },
          ],
          error: null,
        }),
    };
    const db = {
      from: (table?: string) =>
        table === "subscription_refunds"
          ? { select: () => ({ eq: () => ({ limit: async () => ({ data: [], error: null }) }) }) }
          : {
              select: () => chain,
              update: (values: Record<string, unknown>) => {
                updates.push(values);
                return { eq: async () => ({ error: null }) };
              },
            },
      rpc: vi.fn(async () => ({ data: true, error: null })),
    };
    await processPaymentEvent(db as never, normalized);
    await processPaymentEvent(db as never, normalized);
    expect(updates).toHaveLength(2);
    const strip = ({ updated_at: _u, ...rest }: Record<string, unknown>) => rest;
    expect(strip(updates[0])).toEqual(strip(updates[1]));
    expect(updates[0]).toMatchObject({
      status: "active",
      cancel_at_period_end: true,
      cancel_at: "2026-12-01T06:55:49.000Z",
      canceled_at: new Date(1793519110 * 1000).toISOString(),
      current_period_end: "2026-12-01T06:55:49.000Z",
    });
  });
  it("non-subscription events never touch the cancellation fields", async () => {
    const provider = new StripePaymentProvider({
      webhooks: {
        constructEventAsync: vi.fn(async () => ({
          id: "evt_cs",
          type: "checkout.session.completed",
          data: { object: { id: "cs_1", payment_status: "paid" } },
        })),
      },
    } as never);
    const normalized = await provider.parseWebhook("{}", "sig", "whsec");
    expect(normalized.data.cancelAtPeriodEnd).toBeUndefined();
    expect(normalized.data.cancelAt).toBeUndefined();
  });
});
