/** ## Modification Guide
 * Service-only cross-isolate lease: reuse rate_limit_windows' unique key/window pair.
 * The random row id fences release; stale leases recover after two minutes. Never an entitlement.
 * Stripe requests have a five-second budget; no transaction is held during network calls.
 */
// deno-lint-ignore no-explicit-any
type Db = { from(table: string): any };
export const RECOVERY_LEASE_MS = 120_000;
const WINDOW = "1970-01-01T00:00:00.000Z";
export async function claimRecovery(
  db: Db,
  userId: string,
  now = Date.now()
): Promise<string | null> {
  const key = `subscription-recovery:${userId}`;
  const { error: cleanupError } = await db
    .from("rate_limit_windows")
    .delete()
    .eq("key", key)
    .eq("window_start", WINDOW)
    .lt("created_at", new Date(now - RECOVERY_LEASE_MS).toISOString());
  if (cleanupError) throw cleanupError;
  const token = crypto.randomUUID();
  const { error } = await db
    .from("rate_limit_windows")
    .insert({
      id: token,
      key,
      window_start: WINDOW,
      count: 0,
      created_at: new Date(now).toISOString(),
    });
  if (error?.code === "23505") return null;
  if (error) throw error;
  return token;
}
export async function releaseRecovery(db: Db, token: string) {
  const { error } = await db
    .from("rate_limit_windows")
    .delete()
    .eq("id", token)
    .eq("window_start", WINDOW);
  if (error) throw error;
}
