import { fillCopy, formatMoney } from "@/lib/localeFormat";

export const PAYMENT_STATUS_VALUES = [
  "pending",
  "paid",
  "partially_refunded",
  "refunded",
  "disputed",
  "canceled",
  "failed",
  "expired",
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUS_VALUES)[number];
export type EnvironmentFilter = "live" | "sandbox" | "all";
export type KindFilter = "all" | "menu_pass" | "subscription";

export interface PurchaseRow {
  id: string;
  user_id: string | null;
  menu_id: string | null;
  provider: string;
  livemode: boolean;
  kind: string;
  provider_session_id: string | null;
  provider_payment_ref: string | null;
  amount_cents: number;
  tax_cents: number;
  refunded_amount_cents: number;
  currency: string;
  status: string;
  refund_reason: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface PurchaseFilterState {
  environment: EnvironmentFilter;
  kind: KindFilter;
  status: string;
  search: string;
}

export function filterPurchases(
  rows: readonly PurchaseRow[],
  filters: PurchaseFilterState
): PurchaseRow[] {
  const searchLower = filters.search.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.environment === "live" && !row.livemode) return false;
    if (filters.environment === "sandbox" && row.livemode) return false;
    if (filters.kind !== "all" && row.kind !== filters.kind) return false;
    if (filters.status !== "all" && row.status !== filters.status) return false;
    if (searchLower) {
      const matchesSearch =
        row.menu_id?.toLowerCase().includes(searchLower) ||
        row.user_id?.toLowerCase().includes(searchLower) ||
        row.provider_session_id?.toLowerCase().includes(searchLower) ||
        row.provider_payment_ref?.toLowerCase().includes(searchLower);
      if (!matchesSearch) return false;
    }
    return true;
  });
}

export type RefundWindowStatus =
  { kind: "none" } | { kind: "within"; day: number } | { kind: "past" };

const MS_PER_DAY = 86_400_000;
const REFUND_WINDOW_DAYS = 30;

export function getRefundWindowStatus(
  paidAt: string | null | undefined,
  nowMs: number = Date.now()
): RefundWindowStatus {
  if (!paidAt) return { kind: "none" };
  const paidMs = Date.parse(paidAt);
  if (Number.isNaN(paidMs)) return { kind: "none" };
  const rawDays = Math.floor((nowMs - paidMs) / MS_PER_DAY);
  const days = Math.max(0, rawDays);
  if (days > REFUND_WINDOW_DAYS) {
    return { kind: "past" };
  }
  return { kind: "within", day: days };
}

export function buildPaddleTransactionUrl(
  provider: string,
  providerPaymentRef: string | null,
  livemode: boolean
): string | null {
  if (provider !== "paddle" || !providerPaymentRef) return null;
  const trimmed = providerPaymentRef.trim();
  if (!trimmed) return null;
  const host = livemode ? "https://vendors.paddle.com" : "https://sandbox-vendors.paddle.com";
  return `${host}/transactions-v2/${encodeURIComponent(trimmed)}`;
}

export function formatRefundSummary(
  refundedAmountCents: number,
  amountCents: number,
  currency: string,
  language: string,
  template: string
): string | null {
  if (refundedAmountCents <= 0) return null;
  return fillCopy(template, {
    refunded: formatMoney(refundedAmountCents / 100, currency, language),
    total: formatMoney(amountCents / 100, currency, language),
  });
}

export interface RefundEligibilitySubscription {
  eligible: boolean;
  reason: string;
  daysSinceStart: number;
  exportsCounted: number;
}

export interface RefundEligibilityMenuPass {
  eligible: boolean;
  reason: string;
  daysSincePurchase: number;
  exportedSincePurchase: boolean | null;
}

export interface SanitizedRefundEligibility {
  accountDeleted: boolean;
  subscription: RefundEligibilitySubscription | null;
  menuPasses: RefundEligibilityMenuPass[];
}

export function sanitizeRefundEligibilityResult(raw: unknown): SanitizedRefundEligibility {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const accountDeleted = Boolean(obj.accountDeleted);

  const rawSub =
    obj.subscription && typeof obj.subscription === "object"
      ? (obj.subscription as Record<string, unknown>)
      : null;
  const subscription: RefundEligibilitySubscription | null = rawSub
    ? {
        eligible: Boolean(rawSub.eligible),
        reason: typeof rawSub.reason === "string" ? rawSub.reason : "",
        daysSinceStart: typeof rawSub.daysSinceStart === "number" ? rawSub.daysSinceStart : 0,
        exportsCounted: typeof rawSub.exportsCounted === "number" ? rawSub.exportsCounted : 0,
      }
    : null;

  const rawPasses = Array.isArray(obj.menuPasses) ? obj.menuPasses : [];
  const menuPasses: RefundEligibilityMenuPass[] = rawPasses
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      eligible: Boolean(item.eligible),
      reason: typeof item.reason === "string" ? item.reason : "",
      daysSincePurchase: typeof item.daysSincePurchase === "number" ? item.daysSincePurchase : 0,
      exportedSincePurchase:
        typeof item.exportedSincePurchase === "boolean" ? item.exportedSincePurchase : null,
    }));

  return {
    accountDeleted,
    subscription,
    menuPasses,
  };
}

export function isAdminForbiddenError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { code?: unknown; message?: unknown };
  if (record.code === "42501") return true;
  if (typeof record.message === "string" && record.message.includes("42501")) return true;
  return false;
}
