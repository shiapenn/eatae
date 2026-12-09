/** ## Modification Guide: Runtime-independent payment reconciliation handler (P3-WP02f). Reconciles stale pending payments via adapter.reconcile.getPayment and active/past_due subscriptions via adapter.reconcile.getSubscription, applying drift through ingest_payment_event + apply_payment_event. */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { reconcilePendingPayments } from "./reconcile-payments.ts";
import { reconcileScheduledChanges } from "./reconcile-scheduled-changes.ts";
import { hasSubscriptionDrift, reconcileSubscriptions } from "./reconcile-subscriptions.ts";
import {
  DEFAULT_SCHEDULED_CHANGE_WINDOW_MINUTES,
  FREQUENCY_CHANGE_ANNUAL_MAX_DAYS,
  FREQUENCY_CHANGE_ANNUAL_MIN_DAYS,
  FREQUENCY_CHANGE_MONTHLY_MAX_DAYS,
  FREQUENCY_CHANGE_MONTHLY_MIN_DAYS,
  PADDLE_LOCK_WINDOW_MINUTES,
  PAYMENT_RECONCILE_VERSION,
  SCHEDULED_CHANGE_SWEEP_MAX_PAGES,
  SCHEDULED_CHANGE_SWEEP_PAGE_SIZE,
  type PaddleSubscriptionBillingDates,
  type PaymentReconcileDeps,
  type PendingPaymentRow,
  type ReconcileSubscriptionRow,
  type ScheduledChangeRow,
} from "./types.ts";

export {
  DEFAULT_SCHEDULED_CHANGE_WINDOW_MINUTES,
  FREQUENCY_CHANGE_ANNUAL_MAX_DAYS,
  FREQUENCY_CHANGE_ANNUAL_MIN_DAYS,
  FREQUENCY_CHANGE_MONTHLY_MAX_DAYS,
  FREQUENCY_CHANGE_MONTHLY_MIN_DAYS,
  hasSubscriptionDrift,
  PADDLE_LOCK_WINDOW_MINUTES,
  PAYMENT_RECONCILE_VERSION,
  SCHEDULED_CHANGE_SWEEP_MAX_PAGES,
  SCHEDULED_CHANGE_SWEEP_PAGE_SIZE,
  type PaddleSubscriptionBillingDates,
  type PaymentReconcileDeps,
  type PendingPaymentRow,
  type ReconcileSubscriptionRow,
  type ScheduledChangeRow,
};

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export async function handlePaymentReconcile(
  req: Request,
  deps: PaymentReconcileDeps
): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse(
      405,
      { code: "method_not_allowed", version: PAYMENT_RECONCILE_VERSION },
      corsHeaders
    );
  }

  const authorized = await deps.authorize(req);
  if (!authorized) {
    return jsonResponse(
      401,
      { code: "unauthorized", version: PAYMENT_RECONCILE_VERSION },
      corsHeaders
    );
  }

  let limit = 50;
  let windowMinutes =
    deps.defaultScheduledChangeWindowMinutes ?? DEFAULT_SCHEDULED_CHANGE_WINDOW_MINUTES;
  try {
    const raw = await req.text();
    if (raw.trim().length > 0) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (
        typeof parsed.limit === "number" &&
        Number.isInteger(parsed.limit) &&
        parsed.limit > 0 &&
        parsed.limit <= 200
      ) {
        limit = parsed.limit;
      }
      if (
        typeof parsed.scheduledChangeWindowMinutes === "number" &&
        Number.isInteger(parsed.scheduledChangeWindowMinutes) &&
        parsed.scheduledChangeWindowMinutes > 0 &&
        parsed.scheduledChangeWindowMinutes <= 10080
      ) {
        windowMinutes = parsed.scheduledChangeWindowMinutes;
      }
    }
  } catch {
    return jsonResponse(
      400,
      { code: "invalid_json", version: PAYMENT_RECONCILE_VERSION },
      corsHeaders
    );
  }

  const nowDate = deps.now?.() ?? new Date();
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();

  const paymentResult = await reconcilePendingPayments(deps, limit, nowIso);
  const subscriptionResult = await reconcileSubscriptions(deps, limit, nowIso);
  const scheduledResult = await reconcileScheduledChanges(
    deps,
    limit,
    windowMinutes,
    nowMs,
    nowIso
  );

  const errors = paymentResult.errors + subscriptionResult.errors + scheduledResult.errors;

  return jsonResponse(
    200,
    {
      ok: true,
      checkedPayments: paymentResult.checkedPayments,
      repairedPayments: paymentResult.repairedPayments,
      checkedSubscriptions: subscriptionResult.checkedSubscriptions,
      driftedSubscriptions: subscriptionResult.driftedSubscriptions,
      repairedSubscriptions: subscriptionResult.repairedSubscriptions,
      checkedScheduledChanges: scheduledResult.checkedScheduledChanges,
      appliedScheduledChanges: scheduledResult.appliedScheduledChanges,
      canceledScheduledChanges: scheduledResult.canceledScheduledChanges,
      heldScheduledChanges: scheduledResult.heldScheduledChanges,
      deferredScheduledChanges: scheduledResult.deferredScheduledChanges,
      failedScheduledChanges: scheduledResult.failedScheduledChanges,
      lockWindowFailedChanges: scheduledResult.lockWindowFailedChanges,
      billingDateMovedChanges: scheduledResult.billingDateMovedChanges,
      unverifiedBillingDateChanges: scheduledResult.unverifiedBillingDateChanges,
      errors,
      version: PAYMENT_RECONCILE_VERSION,
    },
    corsHeaders
  );
}
