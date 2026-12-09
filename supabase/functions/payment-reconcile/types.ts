/** ## Modification Guide: Shared types, constants, and pure helpers for payment-reconcile domain modules. */
import type {
  IngestPaymentEventParams,
  PaymentAdapter,
  PaymentProvider,
} from "../_shared/payments/core/types.ts";
import type { ScheduledChangeClaimOwner } from "../_shared/payments/scheduled-changes-query.ts";

export const PAYMENT_RECONCILE_VERSION = "p3-wp06-v7";
export const DEFAULT_SCHEDULED_CHANGE_WINDOW_MINUTES = 120;
export const PADDLE_LOCK_WINDOW_MINUTES = 30;
export const FREQUENCY_CHANGE_MONTHLY_MIN_DAYS = 27;
export const FREQUENCY_CHANGE_MONTHLY_MAX_DAYS = 33;
export const FREQUENCY_CHANGE_ANNUAL_MIN_DAYS = 360;
export const FREQUENCY_CHANGE_ANNUAL_MAX_DAYS = 372;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const SCHEDULED_CHANGE_SWEEP_PAGE_SIZE = 100;
export const SCHEDULED_CHANGE_SWEEP_MAX_PAGES = 10;

export interface ScheduledChangeRow {
  id: string;
  userId: string;
  provider: PaymentProvider;
  livemode: boolean;
  providerSubscriptionId: string;
  fromPriceId: string;
  toPriceId: string;
  toTier: string;
  toCycle: string;
  effectiveAt: string;
  status: "pending" | "failed" | "processing";
  lastError?: string | null;
  claimOwner?: ScheduledChangeClaimOwner | null;
  claimSentinel?: boolean;
  claimPreviousStatus?: "pending" | "failed" | null;
}

export interface PendingPaymentRow {
  id: string;
  userId: string;
  provider: PaymentProvider;
  livemode: boolean;
  kind: "menu_pass" | "subscription";
  providerSessionId: string | null;
  providerPaymentRef: string | null;
  menuId: string | null;
}

export interface ReconcileSubscriptionRow {
  id: string;
  userId: string;
  provider: PaymentProvider;
  livemode: boolean;
  providerSubscriptionId: string;
  providerCustomerId: string | null;
  providerPriceId: string | null;
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
}

export interface PaddleSubscriptionBillingDates {
  status: string;
  currentPeriodEnd: string | null;
  nextBilledAt: string | null;
  priceId?: string | null;
  billingCycle?: "monthly" | "annual" | null;
  cancelAtPeriodEnd?: boolean;
}

export interface PaymentReconcileDeps {
  livemode: boolean;
  authorize: (req: Request) => Promise<boolean> | boolean;
  findStalePendingPayments: (livemode: boolean, limit: number) => Promise<PendingPaymentRow[]>;
  findActiveSubscriptions: (
    livemode: boolean,
    limit: number
  ) => Promise<ReconcileSubscriptionRow[]>;
  getAdapter: (provider: string) => PaymentAdapter | null;
  getPaddleSubscriptionDates?: (
    providerSubscriptionId: string
  ) => Promise<PaddleSubscriptionBillingDates | null>;
  ingestPaymentEvent: (
    params: IngestPaymentEventParams
  ) => Promise<{ eventId: string; duplicate: boolean }>;
  applyPaymentEvent: (eventId: string) => Promise<unknown>;
  defaultScheduledChangeWindowMinutes?: number;
  findActiveScheduledChangesPage?: (
    livemode: boolean,
    nowIso: string,
    offset: number,
    pageSize: number
  ) => Promise<ScheduledChangeRow[]>;
  findSubscriptionPeriodEnds?: (
    livemode: boolean,
    providerSubscriptionIds: string[]
  ) => Promise<Map<string, string | null>>;
  updateScheduledChangeEffectiveAtIfStatus?: (
    id: string,
    expectedStatus: "pending" | "failed",
    newEffectiveAtIso: string
  ) => Promise<boolean>;
  findDueScheduledChanges?: (
    livemode: boolean,
    cutoffIso: string,
    limit: number,
    nowIso?: string
  ) => Promise<ScheduledChangeRow[]>;
  findExpiredClaimedChanges?: (
    livemode: boolean,
    nowIso: string,
    limit: number
  ) => Promise<ScheduledChangeRow[]>;
  claimScheduledChangeForExecutor?: (params: {
    id: string;
    expectedStatus: "pending" | "failed";
    nowIso: string;
    expiresAtIso: string;
  }) => Promise<string | null>;
  reclaimExpiredScheduledChange?: (params: {
    id: string;
    nowIso: string;
    expiresAtIso: string;
  }) => Promise<string | null>;
  releaseExecutorClaim?: (params: {
    id: string;
    claimToken: string;
    restoreStatus: "pending" | "failed";
    lastError?: string | null;
  }) => Promise<void>;
  applyScheduledPaddleDowngrade?: (
    providerSubscriptionId: string,
    toPriceId: string,
    options?: {
      prorationBillingMode: "do_not_bill" | "full_immediately";
      onPaymentFailure?: "prevent_change";
    }
  ) => Promise<{ priceId: string | null }>;
  markScheduledChangeApplied?: (
    id: string,
    appliedAtIso: string,
    lastError?: string | null,
    claimToken?: string | null
  ) => Promise<void>;
  markScheduledChangeCanceled?: (
    id: string,
    lastError?: string | null,
    claimToken?: string | null
  ) => Promise<void>;
  markScheduledChangeFailed?: (
    id: string,
    errorSummary: string,
    claimToken?: string | null
  ) => Promise<void>;
  recomputeScheduledChangeEffectiveAt?: (
    id: string,
    newEffectiveAtIso: string,
    claimToken?: string | null,
    restoreStatus?: "pending" | "failed"
  ) => Promise<void>;
  now?: () => Date;
  logger?: {
    info?: (msg: string, meta?: Record<string, unknown>) => void;
    error?: (msg: string, meta?: Record<string, unknown>) => void;
  };
}

export function assertApplyPaymentEventSucceeded(result: unknown): void {
  if (result && typeof result === "object" && !Array.isArray(result)) {
    const obj = result as Record<string, unknown>;
    if (obj.status === "failed") {
      const reason =
        typeof obj.error === "string" && obj.error.trim().length > 0
          ? obj.error.trim()
          : "apply_payment_event_failed";
      throw new Error(reason);
    }
  }
}

export function normalizeIsoTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : value;
}
