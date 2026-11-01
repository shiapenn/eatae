/** ## Modification Guide: owner-only read of the shared backend refund decision; never computed in the client. */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseRefundEligibility, type RefundEligibility } from "@/lib/refundEligibility";

export const refundEligibilityKey = (userId: string | undefined) =>
  ["refund-eligibility", userId] as const;

export function useRefundEligibility(userId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: refundEligibilityKey(userId),
    enabled: Boolean(userId) && enabled,
    staleTime: 0,
    retry: 1,
    queryFn: async (): Promise<RefundEligibility> => {
      const { data, error } = await supabase.rpc("my_refund_eligibility");
      if (error) throw error;
      const parsed = parseRefundEligibility(data);
      if (!parsed) throw new Error("refund_eligibility_invalid");
      return parsed;
    },
  });
}
