/** ## Modification Guide
 * Data: profiles.subscription_end_notice_dismissed (owner-read via RLS); writes go only through
 * the owner-only dismiss_subscription_end_notice RPC, which updates that single field.
 * Failure: a failed read shows the notice; a failed write still hides it for this visit. */
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function useEndNoticeDismissal(userId: string | undefined) {
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const read = async () => {
      try {
        const { data } = await supabase
          .from("profiles")
          .select("subscription_end_notice_dismissed")
          .eq("user_id", userId)
          .maybeSingle();
        return data?.subscription_end_notice_dismissed ?? null;
      } catch {
        return null; // Unreadable: show the notice rather than hide billing information.
      }
    };
    void read().then((key) => {
      if (!active) return;
      setDismissedKey(key);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const dismiss = useCallback(async (key: string) => {
    setDismissedKey(key);
    try {
      await supabase.rpc("dismiss_subscription_end_notice", { p_key: key });
    } catch {
      // Hidden for this visit; the next visit asks again.
    }
  }, []);

  return { dismissedKey, loaded, dismiss };
}
