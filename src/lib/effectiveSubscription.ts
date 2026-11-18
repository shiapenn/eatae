import {
  resolveSubscriptionState,
  type SubscriptionStateInput,
  type SubscriptionStateResult,
} from "../../supabase/functions/_shared/payments/subscription-state";
import { isRefundedSubscription, type SubscriptionRefundRecord } from "@/lib/subscriptionRefunds";
import type { Subscription, SubscriptionTier } from "@/types/subscription";

export interface EffectiveStripeStatus {
  subscribed?: boolean;
  refunded?: boolean;
  tier?: string | null;
  status?: string | null;
  billingCycle?: "monthly" | "annual" | null;
  cancelAtPeriodEnd?: boolean;
  cancelAt?: string | null;
  subscriptionEnd?: string | null;
  subscriptionId?: string | null;
}

export interface EffectiveSubscriptionResult {
  display: SubscriptionStateResult;
  effectiveTier: SubscriptionTier;
  billingCycle: "monthly" | "annual" | null;
  refundedStored: boolean;
}

/**
 * Shared effective subscription derivation for Billing and Pricing.
 * A canceled, refunded, ended, or past-end subscription resolves to Free;
 * cancel_scheduled remains on the paid tier until period end.
 */
export function resolveEffectiveSubscription(params: {
  stripeStatus: EffectiveStripeStatus | null | undefined;
  subscription: Subscription | null | undefined;
  refunds?: SubscriptionRefundRecord[];
}): EffectiveSubscriptionResult {
  const { stripeStatus, subscription, refunds = [] } = params;
  const refundedStored =
    !stripeStatus?.subscribed &&
    (stripeStatus?.refunded === true ||
      isRefundedSubscription(subscription?.stripeSubscriptionId, refunds));

  const stateInput: SubscriptionStateInput | null = refundedStored
    ? { tier: "free", status: "canceled" }
    : stripeStatus
      ? {
          tier: stripeStatus.tier,
          status: stripeStatus.status ?? (stripeStatus.subscribed ? "active" : null),
          cancelAtPeriodEnd: stripeStatus.cancelAtPeriodEnd,
          cancelAt: stripeStatus.cancelAt ?? null,
          currentPeriodEnd: stripeStatus.subscriptionEnd,
        }
      : subscription
        ? {
            tier: subscription.tier,
            status: subscription.status,
            cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
            cancelAt: subscription.cancelAt ?? null,
            currentPeriodEnd: subscription.currentPeriodEnd,
          }
        : null;

  const display = resolveSubscriptionState(stateInput);
  const effectiveTier: SubscriptionTier =
    display.state === "renewing" ||
    display.state === "cancel_scheduled" ||
    display.state === "past_due"
      ? ((display.tier as SubscriptionTier | null) ?? "free")
      : "free";
  const billingCycle = stripeStatus?.billingCycle ?? subscription?.billingCycle ?? null;

  return { display, effectiveTier, billingCycle, refundedStored };
}
