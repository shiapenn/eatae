/** ## Modification Guide
 * Data: profiles.subscription_end_notice_dismissed (owner-read via RLS); writes go only through
 * the owner-only dismiss_subscription_end_notice RPC, which updates that single field.
 * Failure: a failed read shows the notice; a failed write still hides it for this visit. */
import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { profileOptions } from "@/hooks/useAccountPageData";
import { supabase } from "@/integrations/supabase/client";

export function useEndNoticeDismissal(userId: string | undefined) {
  const [local, setLocal] = useState<{ userId: string | undefined; key: string } | null>(null);
  const query = useQuery({ ...profileOptions(userId), enabled: Boolean(userId) });
  const dismissedKey =
    local?.userId === userId ? local.key : (query.data?.subscription_end_notice_dismissed ?? null);

  const dismiss = useCallback(
    async (key: string) => {
      setLocal({ userId, key });
      try {
        await supabase.rpc("dismiss_subscription_end_notice", { p_key: key });
      } catch {
        // Hidden for this visit; the next visit asks again.
      }
    },
    [userId]
  );

  return {
    dismissedKey,
    loaded: !query.isPending,
    error: query.isError,
    retry: query.refetch,
    dismiss,
  };
}
