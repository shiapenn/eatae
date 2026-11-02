/** ## Modification Guide: owner-only read of subscription refund records (RLS); failures
 * return an empty list and `error`, so the page falls back to the server check. */
import { useQuery } from "@tanstack/react-query";
import { pageQueryOptions } from "@/lib/pageData";
import { supabase } from "@/integrations/supabase/client";
import {
  SUBSCRIPTION_REFUND_SELECT,
  type SubscriptionRefundRecord,
} from "@/lib/subscriptionRefunds";

export const subscriptionRefundsOptions = (userId: string | undefined) =>
  pageQueryOptions(["subscription-refunds", userId], async () => {
    if (!userId) return [];
    const { data, error: readError } = await supabase
      .from("subscription_refunds")
      .select(SUBSCRIPTION_REFUND_SELECT)
      .eq("user_id", userId)
      .order("refunded_at", { ascending: false });
    if (readError) throw readError;
    return (data ?? []) as SubscriptionRefundRecord[];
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
