// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { resolveEffectiveSubscription } from "@/lib/effectiveSubscription";
import type { Subscription } from "@/types/subscription";

const baseSub: Subscription = {
  id: "03acca86-34b1-4e45-b183-0c5f45c0b798",
  userId: "user-b",
  tier: "home_chef",
  billingCycle: "monthly",
  status: "active",
  stripeSubscriptionId: "sub_1Ud3ROFuRDRxvkau2fluO6E2",
  stripeCustomerId: "cus_VduE0hjK5gJm6w",
  currentPeriodStart: "2026-11-18T07:38:00.000Z",
  currentPeriodEnd: "2099-12-18T07:38:00.000Z",
  cancelAtPeriodEnd: false,
  cancelAt: null,
  canceledAt: null,
  pdfExportsAtCancel: null,
};

describe("AZ3 shared effective subscription derivation (Billing & Pricing)", () => {
  it("a641b8ac canceled + refunded resolves to Free on both Billing and Pricing", () => {
    const canceledSub: Subscription = {
      ...baseSub,
      id: "a641b8ac",
      status: "canceled",
      stripeSubscriptionId: "sub_1UckwMFuRDRxvkau9y3ZBYO0",
      currentPeriodEnd: null,
    };
    const res = resolveEffectiveSubscription({
      stripeStatus: { subscribed: false, refunded: true, tier: "free", status: "canceled" },
      subscription: canceledSub,
      refunds: [
        {
          payment_id: "a2d5494d",
          charge_id: "ch_1",
          stripe_subscription_id: "sub_1UckwMFuRDRxvkau9y3ZBYO0",
          tier: "home_chef",
          billing_cycle: "annual",
          amount_paid_cents: 9900,
          amount_refunded_cents: 9900,
          currency: "USD",
          paid_at: "2026-11-17T11:52:45Z",
          refunded_at: "2026-11-18T01:00:00Z",
          receipt_url: null,
          status: "refunded",
        },
      ],
    });
    expect(res.effectiveTier).toBe("free");
    expect(res.display.state).toBe("ended");
  });

  it("03acca86 active resolves to home_chef (Home Chef current, Free downgrade, Pro Host upgrade)", () => {
    const res = resolveEffectiveSubscription({
      stripeStatus: {
        subscribed: true,
        tier: "home_chef",
        billingCycle: "monthly",
        status: "active",
        subscriptionEnd: "2099-12-18T07:38:00.000Z",
      },
      subscription: baseSub,
    });
    expect(res.effectiveTier).toBe("home_chef");
    expect(res.billingCycle).toBe("monthly");
    expect(res.display.state).toBe("renewing");
  });

  it("03acca86 cancel_scheduled remains home_chef until period end", () => {
    const res = resolveEffectiveSubscription({
      stripeStatus: {
        subscribed: true,
        tier: "home_chef",
        billingCycle: "monthly",
        status: "active",
        cancelAtPeriodEnd: true,
        cancelAt: "2099-12-18T07:38:00.000Z",
        subscriptionEnd: "2099-12-18T07:38:00.000Z",
      },
      subscription: { ...baseSub, cancelAtPeriodEnd: true, cancelAt: "2099-12-18T07:38:00.000Z" },
    });
    expect(res.effectiveTier).toBe("home_chef");
    expect(res.display.state).toBe("cancel_scheduled");
  });
});
