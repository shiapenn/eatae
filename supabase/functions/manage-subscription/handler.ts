import { buildCorsHeaders, resolveOrigin } from "../_shared/cors.ts";
import { failureReference } from "../_shared/failure.ts";
import { PaymentError, ValidationError } from "../_shared/payments/core/errors.ts";
import type { PaymentAdapter } from "../_shared/payments/core/types.ts";
import {
  isUniqueViolationError,
  ScheduledChangeConflictError,
} from "../_shared/payments/scheduled-changes-query.ts";

export const MANAGE_SUBSCRIPTION_VERSION = "2026-11-29-f1f-v1";
export const PADDLE_DOWNGRADE_MIN_LEAD_MINUTES = 100;

/** Returns the URL only when it is a credential-free URL on `origin`; otherwise undefined. */
export function sameOriginReturnUrl(raw: string, origin: string): string | undefined {
  if (!raw) return undefined;
  try {
    const target = new URL(raw);
    if (target.origin !== origin || target.username || target.password) return undefined;
    return target.toString();
  } catch {
    return undefined;
  }
}

export type ManageAction =
  "cancel" | "resume" | "change_plan" | "cancel_scheduled_change" | "portal";

export interface AuthenticatedUser {
  id: string;
  email: string | null;
}

export interface BillingSubscriptionRow {
  id: string;
  userId: string;
  provider: string;
  livemode: boolean;
  providerSubscriptionId: string;
  providerCustomerId: string | null;
  providerPriceId?: string | null;
  tier: string;
  billingCycle: string;
  status: string;
  cancelAtPeriodEnd: boolean;
  cancelAt?: string | null;
  currentPeriodEnd?: string | null;
}

export interface SchedulePendingChangeParams {
  userId: string;
  provider: string;
  livemode: boolean;
  providerSubscriptionId: string;
  fromPriceId: string;
  toPriceId: string;
  toTier: "home_chef" | "pro_host";
  toCycle: "monthly" | "annual";
  effectiveAt: string;
}

export interface UserActionClaim {
  id: string;
  claimToken: string;
  previousStatus: "pending" | "failed" | null;
  claimSentinel: boolean;
  fromPriceId: string;
}

export interface RemotePaddleSubscriptionState {
  status: string;
  priceId: string | null;
  cancelAtPeriodEnd: boolean;
}

export interface ManageSubscriptionDeps {
  livemode: boolean;
  authenticateUser: (req: Request) => Promise<AuthenticatedUser | null>;
  findSubscriptionForUser: (
    userId: string,
    livemode: boolean
  ) => Promise<BillingSubscriptionRow | null>;
  resolveCatalogPriceId: (params: {
    provider: string;
    livemode: boolean;
    tier: "home_chef" | "pro_host";
    billingCycle: "monthly" | "annual";
  }) => Promise<string | null>;
  schedulePendingChange?: (
    params: SchedulePendingChangeParams
  ) => Promise<{ id: string; effectiveAt: string }>;
  cancelPendingChange?: (params: {
    provider: string;
    livemode: boolean;
    providerSubscriptionId: string;
  }) => Promise<boolean>;
  cancelRetryableFailedChanges?: (params: {
    provider: string;
    livemode: boolean;
    providerSubscriptionId: string;
    nowIso?: string;
  }) => Promise<boolean>;
  claimForUserAction?: (params: {
    userId: string;
    provider: string;
    livemode: boolean;
    providerSubscriptionId: string;
    fromPriceId: string;
    tier: "home_chef" | "pro_host";
    billingCycle: "monthly" | "annual";
    effectiveAt: string;
    nowIso: string;
  }) => Promise<UserActionClaim>;
  finalizeUserActionClaim?: (params: {
    id: string;
    claimToken: string;
    status: "canceled" | "pending" | "failed";
    lastError?: string | null;
  }) => Promise<boolean | void>;
  rereadPaddleSubscription?: (
    providerSubscriptionId: string
  ) => Promise<RemotePaddleSubscriptionState | null>;
  getAdapter: (provider: string, livemode: boolean) => PaymentAdapter | null;
  now?: () => Date;
  logger?: {
    info?: (msg: string, meta?: Record<string, unknown>) => void;
    warn?: (msg: string, meta?: Record<string, unknown>) => void;
    error?: (msg: string, meta?: Record<string, unknown>) => void;
  };
}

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

function errorJson(
  status: number,
  code: string,
  corsHeaders: Record<string, string>,
  context: Record<string, string | number | boolean | null> = {}
): Response {
  const reference = failureReference("manage-subscription", code, context);
  return jsonResponse(
    status,
    { code, reference, version: MANAGE_SUBSCRIPTION_VERSION },
    corsHeaders
  );
}

function isValidTier(v: unknown): v is "home_chef" | "pro_host" {
  return v === "home_chef" || v === "pro_host";
}

function isValidCycle(v: unknown): v is "monthly" | "annual" {
  return v === "monthly" || v === "annual";
}

export async function handleManageSubscription(
  req: Request,
  deps: ManageSubscriptionDeps
): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return errorJson(405, "method_not_allowed", corsHeaders);
  }

  let user: AuthenticatedUser | null;
  try {
    user = await deps.authenticateUser(req);
  } catch {
    return errorJson(401, "authentication_required", corsHeaders);
  }
  if (!user?.id) {
    return errorJson(401, "authentication_required", corsHeaders);
  }

  let body: Record<string, unknown>;
  try {
    const raw = await req.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("invalid_body");
    }
    body = raw as Record<string, unknown>;
  } catch {
    return errorJson(400, "invalid_request_body", corsHeaders);
  }

  const action = body.action;
  if (
    action !== "cancel" &&
    action !== "resume" &&
    action !== "change_plan" &&
    action !== "cancel_scheduled_change" &&
    action !== "portal"
  ) {
    return errorJson(400, "invalid_action", corsHeaders);
  }

  let sub: BillingSubscriptionRow | null;
  try {
    sub = await deps.findSubscriptionForUser(user.id, deps.livemode);
  } catch (err) {
    const reference = failureReference("manage-subscription", err, { action: String(action) });
    deps.logger?.error?.("subscription_lookup_failed", { reference });
    return jsonResponse(
      503,
      { code: "subscription_lookup_unavailable", reference, version: MANAGE_SUBSCRIPTION_VERSION },
      corsHeaders
    );
  }

  if (!sub || !sub.providerSubscriptionId) {
    return errorJson(404, "subscription_not_found", corsHeaders, { action: String(action) });
  }

  const adapter = deps.getAdapter(sub.provider, deps.livemode);
  if (!adapter?.manage) {
    return errorJson(503, "provider_manage_unavailable", corsHeaders, {
      action: String(action),
      provider: sub.provider,
    });
  }

  const buildClaimParams = (nowIso: string) => ({
    userId: user.id,
    provider: sub.provider,
    livemode: deps.livemode,
    providerSubscriptionId: sub.providerSubscriptionId,
    fromPriceId: sub.providerPriceId?.trim() || "unknown",
    tier: isValidTier(sub.tier) ? sub.tier : ("home_chef" as const),
    billingCycle: isValidCycle(sub.billingCycle) ? sub.billingCycle : ("monthly" as const),
    effectiveAt: sub.currentPeriodEnd || nowIso,
    nowIso,
  });

  const runWithUserActionClaim = async (fn: () => Promise<void>): Promise<void> => {
    if (sub.provider !== "paddle" || !deps.claimForUserAction || !deps.finalizeUserActionClaim) {
      await fn();
      if (sub.provider === "paddle") {
        try {
          await deps.cancelPendingChange?.({
            provider: sub.provider,
            livemode: deps.livemode,
            providerSubscriptionId: sub.providerSubscriptionId,
          });
        } catch (cleanupErr) {
          deps.logger?.error?.("user_action_post_provider_cleanup_failed", {
            action: String(action),
            error: cleanupErr instanceof Error ? cleanupErr.message : "unknown",
          });
        }
      }
      return;
    }
    const nowIso = (deps.now?.() ?? new Date()).toISOString();
    const claim = await deps.claimForUserAction(buildClaimParams(nowIso));
    try {
      await fn();
    } catch (providerErr) {
      // Amendment (2) + F3: a failed/timed-out provider call does NOT prove failure.
      // Release the claim ONLY after a re-read positively proves price === fromPriceId and no cancel is scheduled.
      // Missing remote.priceId or unknown fromPriceId on a non-sentinel row stays processing.
      let released = false;
      if (deps.rereadPaddleSubscription) {
        try {
          const remote = await deps.rereadPaddleSubscription(sub.providerSubscriptionId);
          if (remote !== null) {
            if (remote.status === "canceled" || remote.cancelAtPeriodEnd) {
              const updated = await deps.finalizeUserActionClaim({
                id: claim.id,
                claimToken: claim.claimToken,
                status: "canceled",
                lastError: "provider_state_changed_after_error",
              });
              if (updated === false) {
                deps.logger?.error?.("user_action_claim_finalize_zero_rows", {
                  claimId: claim.id,
                  action: String(action),
                  phase: "provider_error_canceled",
                });
              }
              released = true;
            } else if (!remote.priceId) {
              deps.logger?.error?.("user_action_claim_reread_price_missing", {
                claimId: claim.id,
                action: String(action),
                claimSentinel: claim.claimSentinel,
              });
            } else if (!claim.claimSentinel) {
              const hasKnownFromPrice =
                Boolean(claim.fromPriceId) && claim.fromPriceId !== "unknown";
              if (!hasKnownFromPrice) {
                deps.logger?.error?.("user_action_claim_reread_from_price_unknown", {
                  claimId: claim.id,
                  action: String(action),
                });
              } else if (remote.priceId === claim.fromPriceId) {
                const updated = await deps.finalizeUserActionClaim({
                  id: claim.id,
                  claimToken: claim.claimToken,
                  status: claim.previousStatus ?? "pending",
                  lastError: null,
                });
                if (updated === false) {
                  deps.logger?.error?.("user_action_claim_finalize_zero_rows", {
                    claimId: claim.id,
                    action: String(action),
                    phase: "provider_error_release",
                  });
                }
                released = true;
              } else {
                const updated = await deps.finalizeUserActionClaim({
                  id: claim.id,
                  claimToken: claim.claimToken,
                  status: "canceled",
                  lastError: "provider_state_changed_after_error",
                });
                if (updated === false) {
                  deps.logger?.error?.("user_action_claim_finalize_zero_rows", {
                    claimId: claim.id,
                    action: String(action),
                    phase: "provider_error_price_changed",
                  });
                }
                released = true;
              }
            } else {
              const unchanged =
                claim.fromPriceId === "unknown" || remote.priceId === claim.fromPriceId;
              const updated = await deps.finalizeUserActionClaim({
                id: claim.id,
                claimToken: claim.claimToken,
                status: "canceled",
                lastError: unchanged ? null : "provider_state_changed_after_error",
              });
              if (updated === false) {
                deps.logger?.error?.("user_action_claim_finalize_zero_rows", {
                  claimId: claim.id,
                  action: String(action),
                  phase: "provider_error_sentinel_release",
                });
              }
              released = true;
            }
          }
        } catch (rereadErr) {
          deps.logger?.error?.("user_action_claim_reread_failed", {
            claimId: claim.id,
            action: String(action),
            error: rereadErr instanceof Error ? rereadErr.message : "unknown",
          });
        }
      }
      if (!released) {
        deps.logger?.error?.("user_action_claim_kept_blocked", {
          claimId: claim.id,
          action: String(action),
        });
      }
      throw providerErr;
    }

    // F1: Provider call already succeeded. Never return 409 or 5xx due to our own DB writes:
    // 1) While still holding the claim, cancel any other retryable failed rows (no processing-row 409 check).
    if (deps.cancelRetryableFailedChanges) {
      try {
        await deps.cancelRetryableFailedChanges({
          provider: sub.provider,
          livemode: deps.livemode,
          providerSubscriptionId: sub.providerSubscriptionId,
          nowIso,
        });
      } catch (cancelFailedErr) {
        deps.logger?.error?.("user_action_cancel_retryable_failed_error", {
          claimId: claim.id,
          action: String(action),
          error: cancelFailedErr instanceof Error ? cancelFailedErr.message : "unknown",
        });
      }
    }
    // 2) Finalize the claim LAST; log if 0 rows updated or if DB write fails, and leave for expiry recovery.
    try {
      const updated = await deps.finalizeUserActionClaim({
        id: claim.id,
        claimToken: claim.claimToken,
        status: "canceled",
        lastError: null,
      });
      if (updated === false) {
        deps.logger?.error?.("user_action_claim_finalize_zero_rows", {
          claimId: claim.id,
          action: String(action),
          phase: "post_provider_success",
        });
      }
    } catch (finalizeErr) {
      deps.logger?.error?.("user_action_claim_finalize_failed", {
        claimId: claim.id,
        action: String(action),
        error: finalizeErr instanceof Error ? finalizeErr.message : "unknown",
      });
    }
  };

  try {
    if (action === "cancel") {
      const mode = body.mode ?? "period_end";
      if (mode !== "period_end" && mode !== "immediately") {
        return errorJson(400, "invalid_cancel_mode", corsHeaders, { action });
      }
      await runWithUserActionClaim(() => adapter.manage!.cancel(sub.providerSubscriptionId, mode));
      return jsonResponse(
        200,
        { ok: true, action: "cancel", mode, version: MANAGE_SUBSCRIPTION_VERSION },
        corsHeaders
      );
    }

    if (action === "cancel_scheduled_change") {
      if (sub.provider === "paddle" && deps.claimForUserAction && deps.finalizeUserActionClaim) {
        // F4: Run cancel_scheduled_change under the same claim (no provider call) so success
        // is impossible while another worker or action holds the row. DB write failures return an error.
        const nowIso = (deps.now?.() ?? new Date()).toISOString();
        const claim = await deps.claimForUserAction(buildClaimParams(nowIso));
        let canceledOtherFailed = false;
        if (deps.cancelRetryableFailedChanges) {
          canceledOtherFailed = await deps.cancelRetryableFailedChanges({
            provider: sub.provider,
            livemode: deps.livemode,
            providerSubscriptionId: sub.providerSubscriptionId,
            nowIso,
          });
        }
        const finalized = await deps.finalizeUserActionClaim({
          id: claim.id,
          claimToken: claim.claimToken,
          status: "canceled",
          lastError: null,
        });
        if (finalized === false) {
          deps.logger?.error?.("user_action_claim_finalize_zero_rows", {
            claimId: claim.id,
            action,
            phase: "cancel_scheduled_change",
          });
          throw new Error("cancel_scheduled_change_finalize_zero_rows");
        }
        const canceled = !claim.claimSentinel || canceledOtherFailed;
        return jsonResponse(
          200,
          {
            ok: true,
            action: "cancel_scheduled_change",
            canceled,
            version: MANAGE_SUBSCRIPTION_VERSION,
          },
          corsHeaders
        );
      }
      if (!deps.cancelPendingChange) {
        return errorJson(503, "scheduled_change_unavailable", corsHeaders, { action });
      }
      const canceled = await deps.cancelPendingChange({
        provider: sub.provider,
        livemode: deps.livemode,
        providerSubscriptionId: sub.providerSubscriptionId,
      });
      return jsonResponse(
        200,
        {
          ok: true,
          action: "cancel_scheduled_change",
          canceled,
          version: MANAGE_SUBSCRIPTION_VERSION,
        },
        corsHeaders
      );
    }

    if (action === "resume") {
      await adapter.manage.resume(sub.providerSubscriptionId);
      return jsonResponse(
        200,
        { ok: true, action: "resume", version: MANAGE_SUBSCRIPTION_VERSION },
        corsHeaders
      );
    }

    if (action === "change_plan") {
      if (!isValidTier(body.tier) || !isValidCycle(body.billing_cycle)) {
        return errorJson(400, "invalid_plan_selection", corsHeaders, { action });
      }
      const providerPriceId = await deps.resolveCatalogPriceId({
        provider: sub.provider,
        livemode: deps.livemode,
        tier: body.tier,
        billingCycle: body.billing_cycle,
      });
      if (!providerPriceId) {
        return errorJson(404, "catalog_price_not_found", corsHeaders, {
          action,
          tier: body.tier,
          billing_cycle: body.billing_cycle,
        });
      }
      // Server-derived downgrade decision from current subscription and target catalog_prices selection;
      // client-supplied body.is_interval_downgrade is accepted for backwards compatibility but ignored.
      const isTierDowngrade = sub.tier === "pro_host" && body.tier === "home_chef";
      const isIntervalDowngrade = sub.billingCycle === "annual" && body.billing_cycle === "monthly";
      if (sub.provider === "paddle" && (isTierDowngrade || isIntervalDowngrade)) {
        if (!sub.currentPeriodEnd) {
          return errorJson(409, "billing_period_unavailable", corsHeaders, { action });
        }
        const effectiveMs = Date.parse(sub.currentPeriodEnd);
        if (!Number.isFinite(effectiveMs)) {
          return errorJson(409, "billing_period_unavailable", corsHeaders, { action });
        }
        const nowMs = (deps.now?.() ?? new Date()).getTime();
        if (effectiveMs - nowMs < PADDLE_DOWNGRADE_MIN_LEAD_MINUTES * 60 * 1000) {
          return errorJson(409, "downgrade_too_close_to_renewal", corsHeaders, { action });
        }
        if (!deps.schedulePendingChange) {
          return errorJson(503, "scheduled_change_unavailable", corsHeaders, { action });
        }
        let fromPriceId = sub.providerPriceId?.trim() || "";
        if (!fromPriceId && isValidTier(sub.tier) && isValidCycle(sub.billingCycle)) {
          fromPriceId =
            (await deps.resolveCatalogPriceId({
              provider: sub.provider,
              livemode: deps.livemode,
              tier: sub.tier,
              billingCycle: sub.billingCycle,
            })) ?? "";
        }
        const scheduled = await deps.schedulePendingChange({
          userId: user.id,
          provider: sub.provider,
          livemode: deps.livemode,
          providerSubscriptionId: sub.providerSubscriptionId,
          fromPriceId: fromPriceId || "unknown",
          toPriceId: providerPriceId,
          toTier: body.tier,
          toCycle: body.billing_cycle,
          effectiveAt: sub.currentPeriodEnd,
        });
        return jsonResponse(
          200,
          {
            ok: true,
            action: "change_plan",
            scheduled: true,
            effective_at: scheduled.effectiveAt,
            tier: body.tier,
            billing_cycle: body.billing_cycle,
            version: MANAGE_SUBSCRIPTION_VERSION,
          },
          corsHeaders
        );
      }
      const timing = isIntervalDowngrade ? "next_renewal" : "now_prorated";
      await runWithUserActionClaim(() =>
        adapter.manage!.changePlan(sub.providerSubscriptionId, providerPriceId, timing)
      );
      return jsonResponse(
        200,
        {
          ok: true,
          action: "change_plan",
          scheduled: isIntervalDowngrade,
          tier: body.tier,
          billing_cycle: body.billing_cycle,
          version: MANAGE_SUBSCRIPTION_VERSION,
        },
        corsHeaders
      );
    }

    // action === "portal"
    if (!sub.providerCustomerId) {
      return errorJson(409, "provider_customer_missing", corsHeaders, { action });
    }
    const rawReturnUrl = typeof body.returnUrl === "string" ? body.returnUrl.trim() : "";
    // Only return to the app's own allowlisted origin; anything else is dropped so the
    // provider never redirects the browser to a caller-chosen site.
    const safeReturnUrl = sameOriginReturnUrl(rawReturnUrl, resolveOrigin(req));
    const flowType =
      body.flowType === "subscription_cancel" || body.flowType === "subscription_update"
        ? body.flowType
        : undefined;
    if (flowType === "subscription_cancel" && (sub.cancelAtPeriodEnd || Boolean(sub.cancelAt))) {
      return errorJson(409, "cancellation_already_scheduled", corsHeaders, { action });
    }
    const links = await (
      adapter.manage.managementLinks as (
        subId: string,
        customerId: string,
        options?: { returnUrl?: string; flowType?: "subscription_cancel" | "subscription_update" }
      ) => Promise<{
        updatePaymentUrl?: string;
        portalUrl?: string;
        cancelUrl?: string;
        updatePaymentTransactionId?: string;
        presentation?: "overlay" | "redirect";
        source?: "update_transaction" | "portal_session" | "management_urls";
      }>
    )(sub.providerSubscriptionId, sub.providerCustomerId, {
      returnUrl: safeReturnUrl,
      flowType,
    });
    if (links.updatePaymentTransactionId) {
      return jsonResponse(
        200,
        {
          ok: true,
          action: "portal",
          presentation: "overlay",
          source: links.source ?? "update_transaction",
          transactionId: links.updatePaymentTransactionId,
          url: links.portalUrl ?? null,
          version: MANAGE_SUBSCRIPTION_VERSION,
        },
        corsHeaders
      );
    }
    if (!links.portalUrl) {
      return errorJson(502, "portal_url_unavailable", corsHeaders, { action });
    }
    return jsonResponse(
      200,
      {
        ok: true,
        action: "portal",
        presentation: links.presentation ?? "redirect",
        source: links.source ?? "management_urls",
        url: links.portalUrl,
        version: MANAGE_SUBSCRIPTION_VERSION,
      },
      corsHeaders
    );
  } catch (err) {
    if (err instanceof ScheduledChangeConflictError || isUniqueViolationError(err)) {
      return errorJson(409, "scheduled_change_in_progress", corsHeaders, {
        action: String(action),
      });
    }
    const reference = failureReference("manage-subscription", err, { action: String(action) });
    const isCanceled = err instanceof ValidationError && err.field === "subscription_canceled";
    const errMsg = err instanceof Error ? err.message : "";
    const isAlreadyCancelling =
      action === "portal" &&
      body.flowType === "subscription_cancel" &&
      /billing_portal\/sessions failed with HTTP 400|already.*cancel|cancel.*already|cancellation.*scheduled/i.test(
        errMsg
      );
    const status =
      isCanceled || isAlreadyCancelling ? 409 : err instanceof ValidationError ? 400 : 502;
    const code = isCanceled
      ? "subscription_canceled"
      : isAlreadyCancelling
        ? "cancellation_already_scheduled"
        : "subscription_manage_failed";
    deps.logger?.error?.("provider_manage_failed", {
      reference,
      action,
      code: err instanceof PaymentError ? err.code : "unknown",
    });
    return jsonResponse(
      status,
      { code, reference, version: MANAGE_SUBSCRIPTION_VERSION },
      corsHeaders
    );
  }
}
