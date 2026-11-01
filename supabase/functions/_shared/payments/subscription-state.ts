/**
 * ## Modification Guide
 * Policy: the ONE mapping from stored/Stripe subscription fields to the display state.
 * Used by check-subscription, customer-portal, resume-subscription and the Billing page,
 * so backend decisions (e.g. "cancellation already scheduled") and the card always agree.
 * Logic: runtime-independent (no Deno/browser globals); `now` is injected for tests.
 * Data: Stripe `cancel_at_period_end` and `cancel_at` both mean "cancellation scheduled";
 * the end date is `cancel_at` when present, otherwise the current period end.
 * Entitlement itself stays in the database (paid limits until current_period_end).
 */
export type SubscriptionDisplayState =
  "free" | "renewing" | "cancel_scheduled" | "past_due" | "ended";

export interface SubscriptionStateInput {
  tier?: string | null;
  status?: string | null;
  cancelAtPeriodEnd?: boolean | null;
  /** ISO timestamp of Stripe cancel_at (scheduled cancellation), if any. */
  cancelAt?: string | null;
  currentPeriodEnd?: string | null;
}

export interface SubscriptionStateResult {
  state: SubscriptionDisplayState;
  /** Paid tier the state refers to (null for free). */
  tier: string | null;
  /** Next renewal (renewing / past_due only). */
  renewsAt: string | null;
  /** Date paid access ends (cancel_scheduled) or ended (ended), when known. */
  endsAt: string | null;
}

const PAID = new Set(["home_chef", "pro_host"]);
const ENDED_STATUSES = new Set(["canceled", "incomplete_expired"]);
const PAYMENT_ISSUE_STATUSES = new Set(["past_due", "unpaid", "incomplete"]);

function time(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function resolveSubscriptionState(
  input: SubscriptionStateInput | null | undefined,
  now: number = Date.now()
): SubscriptionStateResult {
  const tier = input?.tier && PAID.has(input.tier) ? input.tier : null;
  const status = input?.status ?? null;
  const periodEnd = input?.currentPeriodEnd ?? null;
  const cancelAt = input?.cancelAt ?? null;
  const scheduled = input?.cancelAtPeriodEnd === true || time(cancelAt) !== null;
  const endsAt = time(cancelAt) !== null ? cancelAt : periodEnd;

  if (status && ENDED_STATUSES.has(status))
    return { state: "ended", tier, renewsAt: null, endsAt: tier ? endsAt : null };
  if (!tier) return { state: "free", tier: null, renewsAt: null, endsAt: null };

  // Paid access ends at the period end (or the scheduled cancel time), matching the
  // database entitlement rule; a passed date is never shown as an upcoming renewal.
  const periodMs = time(periodEnd);
  const endMs = time(endsAt);
  if ((periodMs !== null && periodMs <= now) || (scheduled && endMs !== null && endMs <= now))
    return { state: "ended", tier, renewsAt: null, endsAt: scheduled ? endsAt : periodEnd };

  if (status && PAYMENT_ISSUE_STATUSES.has(status))
    return { state: "past_due", tier, renewsAt: null, endsAt: scheduled ? endsAt : null };
  if (scheduled) return { state: "cancel_scheduled", tier, renewsAt: null, endsAt };
  return { state: "renewing", tier, renewsAt: periodEnd, endsAt: null };
}

/** Converts a Stripe unix timestamp (seconds) to ISO, or null. */
export function isoFromStripeTime(value: unknown): string | null {
  return typeof value === "number" && Number.isFinite(value)
    ? new Date(value * 1000).toISOString()
    : null;
}

/** Reads the cancellation-related fields from a Stripe subscription object (any API version:
 * the current period lives on the subscription in older versions and on items in newer ones). */
export function stripeSubscriptionFields(sub: Record<string, unknown>): {
  status: string | null;
  cancelAtPeriodEnd: boolean;
  cancelAt: string | null;
  canceledAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
} {
  const items = (sub.items as { data?: Array<Record<string, unknown>> } | undefined)?.data;
  const item = items?.[0];
  return {
    status: typeof sub.status === "string" ? sub.status : null,
    cancelAtPeriodEnd: sub.cancel_at_period_end === true,
    cancelAt: isoFromStripeTime(sub.cancel_at),
    canceledAt: isoFromStripeTime(sub.canceled_at),
    currentPeriodStart: isoFromStripeTime(sub.current_period_start ?? item?.current_period_start),
    currentPeriodEnd: isoFromStripeTime(sub.current_period_end ?? item?.current_period_end),
  };
}
