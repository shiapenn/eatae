/** ## Modification Guide: shared account display reads and prefetch; no new browser storage.
 * Profile and subscription keys are identity-scoped. Failed reads throw into reserved error slots. */
import { useQuery, type QueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { pageQueryOptions } from "@/lib/pageData";
import { subscriptionOptions } from "@/hooks/useSubscription";
import { subscriptionRefundsOptions } from "@/hooks/useSubscriptionRefunds";
import { purchasedMenusOptions } from "@/hooks/usePurchasedMenus";
import { menuLibraryOptions } from "@/hooks/useMenuLibrary";
import { refundEligibilityOptions } from "@/hooks/useRefundEligibility";

export const profileOptions = (userId: string | undefined) =>
  pageQueryOptions(["account-profile", userId], async () => {
    if (!userId) return null;
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("profile_unavailable");
    return data;
  });
export const paidMenuIdsOptions = (userId: string | undefined) =>
  pageQueryOptions(["paid-menu-ids", userId], async () => {
    if (!userId) return [] as string[];
    const { data, error } = await supabase
      .from("payments")
      .select("menu_id")
      .eq("user_id", userId)
      .eq("kind", "menu_pass")
      .eq("status", "paid");
    if (error) throw error;
    return (data ?? []).flatMap((row) => (row.menu_id ? [row.menu_id] : []));
  });
export function useAccountProfile(userId: string | undefined) {
  return useQuery({ ...profileOptions(userId), enabled: Boolean(userId) });
}
export function usePaidMenuIds(userId: string | undefined) {
  return useQuery({ ...paidMenuIdsOptions(userId), enabled: Boolean(userId) });
}
export function prefetchAccountPages(client: QueryClient, user: User) {
  void Promise.all([
    client.prefetchQuery(profileOptions(user.id)),
    client.prefetchQuery(subscriptionOptions(user)),
    client.prefetchQuery(subscriptionRefundsOptions(user.id)),
    client.prefetchQuery(purchasedMenusOptions(user.id)),
    client.prefetchQuery(menuLibraryOptions(user.id)),
    client.prefetchQuery(paidMenuIdsOptions(user.id)),
    client.prefetchQuery(refundEligibilityOptions(user.id)),
  ]);
}
