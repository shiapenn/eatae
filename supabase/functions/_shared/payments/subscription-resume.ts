/**
 * ## Modification Guide
 * Policy: the signed-in owner may resume only the subscription stored on THEIR OWN row;
 * the request carries no subscription ID, and the Stripe subscription must belong to the
 * row's Stripe customer. Idempotent: nothing scheduled -> 200 with the current state.
 * Logic: runtime-independent; Stripe and database access are injected (see
 * resume-subscription/index.ts). The row is updated from Stripe's response directly so the
 * UI need not wait for the webhook; the webhook's own update stays idempotent.
 * Data: clears cancel_at_period_end and cancel_at; status/period come from Stripe.
 */
import {
  resolveSubscriptionState,
  stripeSubscriptionFields,
  type SubscriptionStateResult,
} from "./subscription-state.ts";

export interface OwnerSubscriptionRow {
  tier: string | null;
  stripe_subscription_id: string | null;
  stripe_customer_id: string | null;
}

export interface ResumeDeps {
  loadOwnRow(userId: string): Promise<OwnerSubscriptionRow | null>;
  retrieve(subscriptionId: string): Promise<Record<string, unknown>>;
  update(subscriptionId: string, params: Record<string, unknown>): Promise<Record<string, unknown>>;
  persist(userId: string, subscriptionId: string, fields: Record<string, unknown>): Promise<void>;
  /** True when the subscription has a refund record (refunded subscriptions never resume). */
  hasRefund?(subscriptionId: string): Promise<boolean>;
  now?: () => number;
}

export type ResumeOutcome =
  | {
      status: 200;
      body: { code: "resumed" | "not_scheduled"; subscription: SubscriptionStateResult };
    }
  | { status: 403 | 404 | 409; body: { code: string } };

function customerOf(sub: Record<string, unknown>): string | null {
  const c = sub.customer;
  if (typeof c === "string") return c;
  if (c && typeof c === "object" && typeof (c as { id?: unknown }).id === "string")
    return (c as { id: string }).id;
  return null;
}

function rowFields(sub: Record<string, unknown>) {
  const f = stripeSubscriptionFields(sub);
  return {
    fields: {
      cancel_at_period_end: f.cancelAtPeriodEnd,
      cancel_at: f.cancelAt,
      canceled_at: f.cancelAtPeriodEnd || f.cancelAt ? f.canceledAt : null,
      current_period_start: f.currentPeriodStart,
      current_period_end: f.currentPeriodEnd,
    },
    f,
  };
}

export async function resumeOwnSubscription(
  deps: ResumeDeps,
  userId: string
): Promise<ResumeOutcome> {
  const now = deps.now ?? Date.now;
  const row = await deps.loadOwnRow(userId);
  if (!row?.stripe_subscription_id || !row.stripe_customer_id)
    return { status: 404, body: { code: "no_subscription" } };
  if (deps.hasRefund && (await deps.hasRefund(row.stripe_subscription_id)))
    return { status: 409, body: { code: "subscription_refunded" } };
  let sub = await deps.retrieve(row.stripe_subscription_id);
  if (customerOf(sub) !== row.stripe_customer_id)
    return { status: 403, body: { code: "subscription_not_owned" } };
  const before = stripeSubscriptionFields(sub);
  const state = (s: Record<string, unknown>) => {
    const f = stripeSubscriptionFields(s);
    return resolveSubscriptionState(
      {
        tier: row.tier,
        status: f.status,
        cancelAtPeriodEnd: f.cancelAtPeriodEnd,
        cancelAt: f.cancelAt,
        currentPeriodEnd: f.currentPeriodEnd,
      },
      now()
    );
  };
  if (before.status === "canceled" || before.status === "incomplete_expired")
    return { status: 409, body: { code: "subscription_ended" } };
  if (!before.cancelAtPeriodEnd && !before.cancelAt) {
    await deps.persist(userId, row.stripe_subscription_id, rowFields(sub).fields);
    return { status: 200, body: { code: "not_scheduled", subscription: state(sub) } };
  }
  // Stripe accepts only one of the two fields per call; clear each that is set.
  if (before.cancelAtPeriodEnd)
    sub = await deps.update(row.stripe_subscription_id, { cancel_at_period_end: false });
  if (stripeSubscriptionFields(sub).cancelAt)
    sub = await deps.update(row.stripe_subscription_id, { cancel_at: "" });
  const { fields, f } = rowFields(sub);
  if (f.cancelAtPeriodEnd || f.cancelAt) return { status: 409, body: { code: "resume_failed" } };
  await deps.persist(userId, row.stripe_subscription_id, fields);
  return { status: 200, body: { code: "resumed", subscription: state(sub) } };
}
