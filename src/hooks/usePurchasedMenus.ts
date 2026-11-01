/** ## Modification Guide: one owner-scoped joined receipt query (paid, refunded and disputed billing records; RLS returns only the signed-in user's rows); no reconciliation writes. */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  PURCHASED_MENU_SELECT,
  PURCHASED_MENU_STATUSES,
  type PurchasedMenu,
} from "@/lib/purchasedMenus";

export const purchasedMenusKey = (userId: string | undefined) =>
  ["purchased-menus", userId] as const;
export function usePurchasedMenus(userId: string | undefined) {
  return useQuery({
    queryKey: purchasedMenusKey(userId),
    enabled: Boolean(userId),
    staleTime: 0,
    queryFn: async (): Promise<PurchasedMenu[]> => {
      if (!userId) return [];
      const { data, error } = await supabase
        .from("menu_purchases")
        .select(PURCHASED_MENU_SELECT)
        .eq("user_id", userId)
        .in("status", PURCHASED_MENU_STATUSES)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as PurchasedMenu[];
    },
  });
}
