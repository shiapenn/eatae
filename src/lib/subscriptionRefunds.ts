/** ## Modification Guide
 * Policy: a subscription refund record (server-written, owner-readable) ends paid access for
 * its Stripe subscription for good; the Billing page and account deletion read it here.
 * Logic: pure helpers; the record itself comes from public.subscription_refunds via RLS.
 * Data: amounts are integer cents in the record's currency. */
import { fillCopy, formatDate } from "@/lib/localeFormat";
import { purchaseAmount } from "@/lib/purchasedMenus";

export interface SubscriptionRefundRecord {
  charge_id: string;
  stripe_subscription_id: string;
  tier: string | null;
  billing_cycle: string | null;
  amount_paid_cents: number;
  amount_refunded_cents: number;
  currency: string;
  paid_at: string | null;
  refunded_at: string;
  receipt_url: string | null;
}

export const SUBSCRIPTION_REFUND_SELECT =
  "charge_id, stripe_subscription_id, tier, billing_cycle, amount_paid_cents, amount_refunded_cents, currency, paid_at, refunded_at, receipt_url";

/** True when the stored subscription was refunded (never shown as a paid plan again). */
export function isRefundedSubscription(
  subscriptionId: string | null | undefined,
  refunds: Pick<SubscriptionRefundRecord, "stripe_subscription_id">[]
): boolean {
  return Boolean(
    subscriptionId && refunds.some((r) => r.stripe_subscription_id === subscriptionId)
  );
}

/** Always shows minor units, so "Refunded $4.00 of $7.99" reads consistently. */
export function centsToMoney(cents: number, currency: string, language: string): string {
  return purchaseAmount(cents, currency || "USD", language);
}

/** "Refunded $X of $Y" (template placeholders {refunded} and {paid}). */
export function refundAmountLine(
  template: string,
  record: Pick<
    SubscriptionRefundRecord,
    "amount_paid_cents" | "amount_refunded_cents" | "currency"
  >,
  language: string
): string {
  return fillCopy(template, {
    refunded: centsToMoney(record.amount_refunded_cents, record.currency, language),
    paid: centsToMoney(record.amount_paid_cents, record.currency, language),
  });
}

export function refundDate(value: string | null, language: string): string {
  return formatDate(value, language) ?? "";
}
