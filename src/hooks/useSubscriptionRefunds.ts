/** ## Modification Guide: owner-only read of subscription refund records (RLS); failures
 * return an empty list and `error`, so the page falls back to the server check. */
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  SUBSCRIPTION_REFUND_SELECT,
  type SubscriptionRefundRecord,
} from "@/lib/subscriptionRefunds";

export function useSubscriptionRefunds(userId: string | undefined) {
  const [refunds, setRefunds] = useState<SubscriptionRefundRecord[]>([]);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    if (!userId) {
      setRefunds([]);
      return;
    }
    try {
      const { data, error: readError } = await supabase
        .from("subscription_refunds")
        .select(SUBSCRIPTION_REFUND_SELECT)
        .eq("user_id", userId)
        .order("refunded_at", { ascending: false });
      setError(Boolean(readError));
      setRefunds(readError ? [] : ((data ?? []) as SubscriptionRefundRecord[]));
    } catch {
      setError(true);
      setRefunds([]);
    }
  }, [userId]);
  useEffect(() => {
    void load();
  }, [load]);
  return { refunds, error, reload: load };
}
