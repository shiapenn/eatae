/**
 * ## Modification Guide
 * Design/copy: reason keys map to `cancellation.refundReasons` and `purchasedMenus.refundReasons`.
 * Logic: the backend (`my_refund_eligibility`, shared with support) is the only decision;
 * this module only validates its shape and fails closed (null = "could not check").
 * Data: Refund Policy sections 1, 4, 6 and 9; no client-side eligibility math.
 */
/** Display-only mirror of the backend's 30-day window (Refund Policy section 1); never decides eligibility. */
export const REFUND_WINDOW_DAYS = 30;

export type SubscriptionRefundReason = "eligible" | "renewal" | "outside_30_days" | "exports_used";
export type MenuPassRefundReason =
  | "eligible"
  | "outside_30_days"
  | "exported_since_purchase"
  | "menu_record_unavailable"
  | "refunded"
  | "disputed";

export interface SubscriptionRefundEligibility {
  subscriptionId: string;
  startedAt: string;
  daysSinceStart: number;
  inFirstCycle: boolean;
  exportsCounted: number;
  eligible: boolean;
  reason: SubscriptionRefundReason;
}
export interface MenuPassRefundEligibility {
  purchaseId: string;
  menuId: string | null;
  purchasedAt: string;
  daysSincePurchase: number;
  boughtDuringSubscription: boolean;
  exportedSincePurchase: boolean | null;
  eligible: boolean;
  reason: MenuPassRefundReason;
}
export interface RefundEligibility {
  subscription: SubscriptionRefundEligibility | null;
  menuPasses: MenuPassRefundEligibility[];
}

const SUB_REASONS = new Set<string>(["eligible", "renewal", "outside_30_days", "exports_used"]);
const PASS_REASONS = new Set<string>([
  "eligible",
  "outside_30_days",
  "exported_since_purchase",
  "menu_record_unavailable",
  "refunded",
  "disputed",
]);
type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const int = (v: unknown): v is number => Number.isInteger(v);
const str = (v: unknown): v is string => typeof v === "string" && v.length > 0;

function parseSubscription(v: unknown): SubscriptionRefundEligibility | null | undefined {
  if (v === null) return null;
  if (!isRow(v)) return undefined;
  const ok =
    str(v.subscriptionId) &&
    str(v.startedAt) &&
    int(v.daysSinceStart) &&
    typeof v.inFirstCycle === "boolean" &&
    int(v.exportsCounted) &&
    typeof v.eligible === "boolean" &&
    SUB_REASONS.has(v.reason as string);
  if (!ok) return undefined;
  return {
    subscriptionId: v.subscriptionId as string,
    startedAt: v.startedAt as string,
    daysSinceStart: v.daysSinceStart as number,
    inFirstCycle: v.inFirstCycle as boolean,
    exportsCounted: v.exportsCounted as number,
    // The backend reason is authoritative; both fields must agree or the result is rejected.
    eligible: v.eligible === true && v.reason === "eligible",
    reason: v.reason as SubscriptionRefundReason,
  };
}

function parsePass(v: unknown): MenuPassRefundEligibility | undefined {
  if (!isRow(v)) return undefined;
  const ok =
    str(v.purchaseId) &&
    (v.menuId === null || str(v.menuId)) &&
    str(v.purchasedAt) &&
    int(v.daysSincePurchase) &&
    typeof v.boughtDuringSubscription === "boolean" &&
    (v.exportedSincePurchase === null || typeof v.exportedSincePurchase === "boolean") &&
    typeof v.eligible === "boolean" &&
    PASS_REASONS.has(v.reason as string);
  if (!ok) return undefined;
  return {
    purchaseId: v.purchaseId as string,
    menuId: (v.menuId as string | null) ?? null,
    purchasedAt: v.purchasedAt as string,
    daysSincePurchase: v.daysSincePurchase as number,
    boughtDuringSubscription: v.boughtDuringSubscription as boolean,
    exportedSincePurchase: v.exportedSincePurchase as boolean | null,
    eligible: v.eligible === true && v.reason === "eligible",
    reason: v.reason as MenuPassRefundReason,
  };
}

/** Validates the backend payload; any malformed part makes the whole result unavailable. */
export function parseRefundEligibility(data: unknown): RefundEligibility | null {
  if (!isRow(data) || !Array.isArray(data.menuPasses)) return null;
  const subscription = parseSubscription(data.subscription);
  if (subscription === undefined) return null;
  const menuPasses = data.menuPasses.map(parsePass);
  if (menuPasses.some((p) => p === undefined)) return null;
  return { subscription, menuPasses: menuPasses as MenuPassRefundEligibility[] };
}
