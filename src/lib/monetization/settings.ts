/**
 * ## Modification Guide
 * Design: consume semantic UI components; monetization values never fall back.
 * Logic: use update_setting / rollback_setting; direct writes are prohibited.
 * Data: app_settings and option_policy_current; edge uses shared settings.ts.
 */
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
export type Setting = Database["public"]["Tables"]["app_settings"]["Row"];
export type SettingHistory = Database["public"]["Tables"]["app_settings_history"]["Row"];
export async function loadConsole() {
  const [settings, history, policy] = await Promise.all([
    supabase.from("app_settings").select("*").order("key"),
    supabase.from("app_settings_history").select("*").order("id", { ascending: false }).limit(100),
    supabase.from("option_policy_current").select("*").single(),
  ]);
  if (settings.error) throw settings.error;
  if (history.error) throw history.error;
  if (policy.error) throw policy.error;
  if (!settings.data.length) throw new Error("Settings unavailable");
  return { settings: settings.data, history: history.data, policy: policy.data };
}
export async function loadPublicSettings() {
  const { data, error } = await supabase
    .from("app_settings")
    .select("key,value,version")
    .eq("is_public", true);
  if (error || !data?.length) throw new Error("Settings unavailable");
  return new Map(data.map((row) => [row.key, row]));
}
