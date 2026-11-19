/** ## Modification Guide: server facts determine lifecycle; dates only drive display. */
import { formatDate } from "@/lib/localeFormat";
export type PurchaseStatus = "paid" | "refunded" | "partially_refunded" | "disputed";
export interface PurchasedMenu {
  id: string;
  status: PurchaseStatus;
  menu_id: string | null;
  amount_cents: number;
  /** Cumulative refunded cents (refunded rows only; null on older records). */
  refunded_amount_cents?: number | null;
  /** Only an explicit stored refund timestamp is displayable; never substitute updated_at/created_at. */
  refunded_at?: string | null;
  currency: string;
  created_at: string;
  paid_at?: string | null;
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
  "id, status, menu_id, amount_cents, refunded_amount_cents, refunded_at, currency, created_at, paid_at, menu_title_snapshot, saved_menus(menu_name, carte_blanche_phrase, status, deleted_at, purge_at)";

const RECEIPT_ALLOWED_STATUSES = new Set([
  "paid",
  "partially_refunded",
  "refunded",
  "subscribed",
  "plan_change",
]);

/** Matches get-purchase-receipt allowed statuses (plus derived paid subscription labels). */
export function receiptAvailableForStatus(status: string | null | undefined): boolean {
  return Boolean(status && RECEIPT_ALLOWED_STATUSES.has(status));
}

/** Stable descending sort by purchase date (paid_at fallback created_at). */
export function sortRecordsNewestFirst<T>(
  rows: readonly T[],
  getDate: (row: T) => string | null | undefined
): T[] {
  return [...rows].sort((a, b) => {
    const ta = Date.parse(getDate(a) ?? "");
    const tb = Date.parse(getDate(b) ?? "");
    const va = Number.isFinite(ta) ? ta : 0;
    const vb = Number.isFinite(tb) ? tb : 0;
    return vb - va;
  });
}
/** Billing records shown on Purchased Menus: active passes plus refunded/disputed ones (owner rows only via RLS). */
export const PURCHASED_MENU_STATUSES: PurchaseStatus[] = [
  "paid",
  "refunded",
  "partially_refunded",
  "disputed",
];
/** Refunded or disputed: access has ended; the row stays listed as a billing record. */
export function isRevokedPurchase(row: PurchasedMenu): boolean {
  return (
    row.status === "refunded" || row.status === "partially_refunded" || row.status === "disputed"
  );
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
  return formatDate(value, language) ?? "";
}
export function purchaseAmount(cents: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language === "zh" ? "zh-CN" : "en-US", {
    style: "currency",
    currency,
  }).format(cents / 100);
}
export function purchaseRefundDetails(row: PurchasedMenu, language: string) {
  if (row.status !== "refunded" && row.status !== "partially_refunded")
    return { amount: null, date: null };
  const cents = row.refunded_amount_cents;
  const amount =
    typeof cents === "number" &&
    Number.isFinite(cents) &&
    cents >= 0 &&
    Number.isInteger(cents) &&
    cents <= row.amount_cents
      ? purchaseAmount(cents, row.currency, language)
      : null;
  return { amount, date: formatDate(row.refunded_at, language) };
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
