/** ## Modification Guide: owner-only read of subscription payment/refund records (RLS); failures
 * return an empty list and `error`, so the page falls back to the server check. */
import { useQuery } from "@tanstack/react-query";
import { pageQueryOptions } from "@/lib/pageData";
import { supabase } from "@/integrations/supabase/client";
import {
  SUBSCRIPTION_PAYMENT_SELECT,
  type SubscriptionRefundRecord,
} from "@/lib/subscriptionRefunds";

interface SubscriptionPaymentRow {
  id: string;
  provider_payment_ref: string | null;
  provider_subscription_id: string | null;
  amount_cents: number;
  refunded_amount_cents: number;
  currency: string;
  status: string;
  created_at: string;
  refunded_at: string | null;
  receipt_url: string | null;
  metadata: Record<string, unknown> | null;
}

interface BillingSubMeta {
  provider_subscription_id: string | null;
  tier: string;
  billing_cycle: string | null;
  status: string;
}

const ACTIVE_SUB_STATUSES = new Set(["active", "trialing", "past_due"]);

export const subscriptionRefundsOptions = (userId: string | undefined) =>
  pageQueryOptions(["subscription-refunds", userId], async () => {
    if (!userId) return [];
    const [paymentsRes, subsRes] = await Promise.all([
      supabase
        .from("payments")
        .select(SUBSCRIPTION_PAYMENT_SELECT)
        .eq("user_id", userId)
        .eq("kind", "subscription")
        .in("status", ["paid", "refunded", "partially_refunded", "disputed"])
        .order("created_at", { ascending: false }),
      supabase
        .from("billing_subscriptions")
        .select("provider_subscription_id, tier, billing_cycle, status")
        .eq("user_id", userId),
    ]);
    if (paymentsRes.error) throw paymentsRes.error;
    const subMap = new Map<string, BillingSubMeta>();
    for (const row of (subsRes.data ?? []) as BillingSubMeta[]) {
      if (row.provider_subscription_id) {
        subMap.set(row.provider_subscription_id, row);
      }
    }
    return ((paymentsRes.data ?? []) as SubscriptionPaymentRow[]).map((row) => {
      const sub = row.provider_subscription_id
        ? subMap.get(row.provider_subscription_id)
        : undefined;
      const meta = row.metadata ?? {};
      const tier = sub?.tier ?? (typeof meta.tier === "string" ? meta.tier : null);
      const billingCycle =
        sub?.billing_cycle ?? (typeof meta.billing_cycle === "string" ? meta.billing_cycle : null);
      const isRefunded = row.status === "refunded" || row.status === "partially_refunded";
      const status: SubscriptionRefundRecord["status"] = isRefunded
        ? (row.status as "refunded" | "partially_refunded")
        : row.status === "disputed"
          ? "disputed"
          : sub && ACTIVE_SUB_STATUSES.has(sub.status)
            ? "subscribed"
            : "paid";
      return {
        payment_id: row.id,
        charge_id: row.provider_payment_ref || row.id,
        stripe_subscription_id: row.provider_subscription_id || "",
        tier,
        billing_cycle: billingCycle,
        amount_paid_cents: row.amount_cents,
        amount_refunded_cents: row.refunded_amount_cents ?? 0,
        currency: row.currency,
        paid_at: row.created_at,
        refunded_at: row.refunded_at ?? "",
        receipt_url: row.receipt_url,
        status,
      } satisfies SubscriptionRefundRecord;
    });
  });
export function useSubscriptionRefunds(userId: string | undefined) {
  const query = useQuery({ ...subscriptionRefundsOptions(userId), enabled: Boolean(userId) });
  return {
    refunds: query.data ?? [],
    error: query.isError,
    loading: Boolean(userId) && (query.isPending || query.isFetching),
    reload: query.refetch,
  };
}
