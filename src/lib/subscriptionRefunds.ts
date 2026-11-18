/** ## Modification Guide
 * Policy: a subscription refund record (server-written, owner-readable) ends paid access for
 * its Stripe subscription for good; the Billing page and account deletion read it here.
 * Logic: pure helpers; the record itself comes from public.subscription_refunds via RLS.
 * Data: amounts are integer cents in the record's currency. */
import { fillCopy, formatDate } from "@/lib/localeFormat";
import { purchaseAmount } from "@/lib/purchasedMenus";

export interface SubscriptionRefundRecord {
  payment_id?: string;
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
  status?: "subscribed" | "paid" | "plan_change" | "refunded" | "partially_refunded" | "disputed";
}

export const SUBSCRIPTION_PAYMENT_SELECT =
  "id, provider_payment_ref, provider_subscription_id, amount_cents, refunded_amount_cents, currency, status, created_at, paid_at, refunded_at, receipt_url";

/** True when the stored subscription was refunded (never shown as a paid plan again). */
export function isRefundedSubscription(
  subscriptionId: string | null | undefined,
  refunds: Array<
    Pick<SubscriptionRefundRecord, "stripe_subscription_id"> &
      Partial<Pick<SubscriptionRefundRecord, "status" | "amount_refunded_cents" | "refunded_at">>
  >
): boolean {
  return Boolean(
    subscriptionId &&
    refunds.some(
      (r) =>
        r.stripe_subscription_id === subscriptionId &&
        r.status !== "subscribed" &&
        r.status !== "paid" &&
        r.status !== "plan_change" &&
        r.status !== "disputed"
    )
  );
}

/** Always shows minor units, so refunded and paid amounts read consistently. */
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
