/** ## Modification Guide: owner-scoped library cache, invalidated by confirmed lifecycle mutations. */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { pageQueryOptions, PRIMARY_PAGE_TIMEOUT_MS } from "@/lib/pageData";
import type { GeneratedMenu, MenuInput } from "@/types/menu";

const MENU_LIBRARY_COLUMNS =
  "id, menu_name, carte_blanche_phrase, carte_blanche_symbol, dining_date, diners, location, budget, currency, is_shared, created_at";

export interface LibraryMenu {
  id: string;
  menu_name: string;
  carte_blanche_phrase: string;
  carte_blanche_symbol: string | null;
  dining_date: string;
  diners: number;
  location: string;
  budget: number;
  currency: string;
  is_shared?: boolean;
  menu_data?: GeneratedMenu;
  input_data?: MenuInput;
  created_at: string;
}
export const menuLibraryKey = (userId: string | undefined) => ["menu-library", userId] as const;
export const menuLibraryOptions = (userId: string | undefined) =>
  pageQueryOptions(
    menuLibraryKey(userId),
    async () => {
      if (!userId) return [];
      const { data, error } = await supabase
        .from("saved_menus")
        .select(MENU_LIBRARY_COLUMNS)
        .eq("user_id", userId)
        .eq("status", "saved")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as LibraryMenu[];
    },
    PRIMARY_PAGE_TIMEOUT_MS
  );
export function useMenuLibrary(userId: string | undefined) {
  return useQuery({ ...menuLibraryOptions(userId), enabled: Boolean(userId) });
}
