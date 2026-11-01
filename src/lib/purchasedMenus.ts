/** ## Modification Guide: server facts determine lifecycle; dates only drive display. */
export type PurchaseStatus = "paid" | "refunded" | "disputed";
export interface PurchasedMenu {
  id: string;
  status: PurchaseStatus;
  menu_id: string | null;
  amount_cents: number;
  currency: string;
  created_at: string;
  menu_title_snapshot: string | null;
  saved_menus: {
    menu_name: string;
    carte_blanche_phrase: string;
    status: string;
    deleted_at: string | null;
    purge_at: string | null;
  } | null;
}
export const PURCHASED_MENU_SELECT =
  "id, status, menu_id, amount_cents, currency, created_at, menu_title_snapshot, saved_menus(menu_name, carte_blanche_phrase, status, deleted_at, purge_at)";
/** Billing records shown on Purchased Menus: active passes plus refunded/disputed ones (owner rows only via RLS). */
export const PURCHASED_MENU_STATUSES: PurchaseStatus[] = ["paid", "refunded", "disputed"];
/** Refunded or disputed: access has ended; the row stays listed as a billing record. */
export function isRevokedPurchase(row: PurchasedMenu): boolean {
  return row.status === "refunded" || row.status === "disputed";
}
/** Locale key for a revoked purchase's status line. */
export function revokedStatusKey(row: PurchasedMenu): "refundedStatus" | "disputedStatus" {
  return row.status === "disputed" ? "disputedStatus" : "refundedStatus";
}
/** The deleted menu itself still exists (soft-deleted or saved) and can be opened. */
export function menuStillExists(row: PurchasedMenu): boolean {
  return Boolean(row.menu_id && row.saved_menus && row.saved_menus.status === "saved");
}
export function purchaseDate(value: string, language: string): string {
  const parts = new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return language === "zh"
    ? `${get("year")}/${get("month")}/${get("day")}`
    : `${get("month")}/${get("day")}/${get("year")}`;
}
export function purchaseAmount(cents: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language === "zh" ? "zh-CN" : "en-US", {
    style: "currency",
    currency,
  }).format(cents / 100);
}
export function validReceiptUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (url.hostname === "stripe.com" || url.hostname.endsWith(".stripe.com"))
    );
  } catch {
    return false;
  }
}
export function isDeletedPurchase(row: PurchasedMenu): boolean {
  return !row.menu_id || !row.saved_menus || row.saved_menus.status !== "saved";
}
export function purchasedMenuTitle(row: PurchasedMenu): string | null {
  return (
    row.saved_menus?.menu_name || row.saved_menus?.carte_blanche_phrase || row.menu_title_snapshot
  );
}
export function remainingDays(purgeAt: string | null, now = Date.now()): number | null {
  if (!purgeAt) return null;
  const timestamp = Date.parse(purgeAt);
  return Number.isFinite(timestamp) ? Math.max(0, Math.ceil((timestamp - now) / 86_400_000)) : null;
}
export function restoreErrorKey(
  error: unknown
): "restoreExpired" | "restoreNotPaid" | "restoreNotFound" | "restoreFailed" {
  const message =
    typeof error === "object" && error && "message" in error ? String(error.message) : "";
  if (message.includes("restore_expired")) return "restoreExpired";
  if (message.includes("restore_not_paid")) return "restoreNotPaid";
  if (message.includes("menu_not_found")) return "restoreNotFound";
  return "restoreFailed";
}
