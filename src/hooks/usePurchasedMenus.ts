/** ## Modification Guide: one owner-scoped joined receipt query (paid, refunded and disputed billing records; RLS returns only the signed-in user's rows); no reconciliation writes. */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { pageQueryOptions } from "@/lib/pageData";
import {
  PURCHASED_MENU_SELECT,
  PURCHASED_MENU_STATUSES,
  type PurchasedMenu,
} from "@/lib/purchasedMenus";

export const purchasedMenusKey = (userId: string | undefined) =>
  ["purchased-menus", userId] as const;
export const purchasedMenusOptions = (userId: string | undefined) =>
  pageQueryOptions(purchasedMenusKey(userId), async (): Promise<PurchasedMenu[]> => {
    if (!userId) return [];
    const { data, error } = await supabase
      .from("payments")
      .select(PURCHASED_MENU_SELECT)
      .eq("user_id", userId)
      .eq("kind", "menu_pass")
      .in("status", PURCHASED_MENU_STATUSES)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data as unknown as PurchasedMenu[];
  });
export function usePurchasedMenus(userId: string | undefined) {
  return useQuery({ ...purchasedMenusOptions(userId), enabled: Boolean(userId) });
}
