/**
 * ## Modification Guide
 * Policy: paid money stays recorded even if its menu is deleted/purged.
 * Logic: a 23503 race retries with a detached menu link, preserving snapshots.
 * Data: service-only purchase writes; no menu writes or entitlement overrides.
 */
export interface PurchaseWriteResult {
  data: Array<{ id: string; status: string }> | null;
  error: { code?: string; message?: string } | null;
}
export async function persistPaidPurchase(
  values: Record<string, unknown>,
  write: (row: Record<string, unknown>) => PromiseLike<PurchaseWriteResult>,
  warn: (message: string) => void = console.warn
): Promise<PurchaseWriteResult> {
  let result = await write(values);
  if (result.error?.code === "23503") {
    warn(
      "[phase9-restore-v1] Menu purged mid-flight; recording paid purchase with menu_id=null and preserving menu_title_snapshot"
    );
    result = await write({ ...values, menu_id: null });
  }
  return result;
}
export function purchaseTitleSnapshot(
  existing: unknown,
  menu: { carte_blanche_phrase?: string | null; menu_name?: string | null } | null,
  metadata: Record<string, unknown> = {}
): string | null {
  if (typeof existing === "string" && existing.length > 0) return existing;
  const value = menu?.carte_blanche_phrase || menu?.menu_name || metadata.menu_title_snapshot;
  return typeof value === "string" ? value.slice(0, 1000) : null;
}
