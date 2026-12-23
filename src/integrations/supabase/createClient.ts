import { createClient, type SupabaseClientOptions } from "@supabase/supabase-js";
import type { Database } from "./types";

/** Return `localStorage` when usable, or `undefined` so Supabase keeps the session in memory. */
export function safeLocalStorage(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const storage = window.localStorage;
    storage.getItem("__eatae_storage_probe__");
    return storage;
  } catch {
    return undefined;
  }
}

export function createSupabaseClient(
  url: string,
  publishableKey: string,
  options?: SupabaseClientOptions<"public">
) {
  return createClient<Database>(url, publishableKey, {
    ...options,
    auth: {
      storage: safeLocalStorage(),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      ...options?.auth,
    },
  });
}
