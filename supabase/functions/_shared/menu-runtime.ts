/**
 * ## Modification Guide
 * Design: public contracts live in menu-contract; endpoint CORS is shared.
 * Logic: identity comes exclusively from a verified token, not request body.
 * Data: server secrets and Auth service; never return or log tokens.
 */
import { MenuRepository } from "./menu-repository.ts";
export function serverEnvironment() {
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceKey =
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY");
  if (!url || !anonKey || !serviceKey) throw new Error("Server configuration unavailable");
  return { url, anonKey, repository: new MenuRepository(url, serviceKey) };
}
export async function verifiedViewer(
  req: Request,
  url: string,
  anonKey: string,
  transport: typeof fetch = fetch
) {
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (
    !token ||
    token === anonKey ||
    token.startsWith("sb_publishable_") ||
    token.startsWith("sb_secret_")
  ) {
    return null;
  }
  const response = await transport(`${url}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("Identity verification unavailable");
  const user = await response.json();
  return typeof user.id === "string" ? (user.id as string) : null;
}
export const validMenuId = (id: unknown): id is string =>
  typeof id === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
