import { buildCorsHeaders } from "../_shared/cors.ts";
import { failureReference } from "../_shared/failure.ts";
import { resolveSubscriptionState } from "../_shared/payments/subscription-state.ts";

export const GET_BILLING_STATUS_VERSION = "2026-11-15-p2-wp04b-v1";

export interface BillingSubscriptionSnapshot {
  provider: string;
  providerSubscriptionId?: string | null;
  tier: string;
  billingCycle: string | null;
  status: string;
  cancelAtPeriodEnd: boolean;
  cancelAt?: string | null;
  canceledAt: string | null;
  currentPeriodEnd: string | null;
}

export async function parseScheduledChangeFromStripeSub(
  stripeSub: Record<string, unknown> | null | undefined,
  resolvePrice: (priceId: string) => Promise<{ tier: string; billingCycle: string } | null>,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<ScheduledChangeSnapshot | null> {
  const schedule = stripeSub?.schedule as
    | {
        status?: string;
        phases?: Array<{
          start_date?: number;
          items?: Array<{ price?: string | { id?: string } }>;
        }>;
      }
    | null
    | undefined;
  if (!schedule || typeof schedule !== "object") return null;
  if (schedule.status !== "active" && schedule.status !== "not_started") return null;
  const phases = Array.isArray(schedule.phases) ? schedule.phases : [];
  const nextPhase = phases.find((p) => typeof p.start_date === "number" && p.start_date > nowSec);
  if (!nextPhase || typeof nextPhase.start_date !== "number") return null;
  const rawPrice = nextPhase.items?.[0]?.price;
  const priceId =
    typeof rawPrice === "string"
      ? rawPrice
      : rawPrice && typeof rawPrice === "object" && typeof rawPrice.id === "string"
        ? rawPrice.id
        : null;
  if (!priceId) return null;
  const resolved = await resolvePrice(priceId);
  if (!resolved) return null;
  return {
    tier: resolved.tier,
    billingCycle: resolved.billingCycle,
    effectiveAt: new Date(nextPhase.start_date * 1000).toISOString(),
  };
}

export interface ScheduledChangeSnapshot {
  tier: string;
  billingCycle: string;
  effectiveAt: string;
}

export interface ActiveEntitlementSnapshot {
  tier: string | null;
  endsAt: string | null;
}

export interface GetBillingStatusDeps {
  livemode: boolean;
  authenticateUser: (req: Request) => Promise<{ id: string } | null>;
  findLatestSubscription: (
    userId: string,
    livemode: boolean
  ) => Promise<BillingSubscriptionSnapshot | null>;
  findActiveSubscriptionEntitlement: (userId: string) => Promise<ActiveEntitlementSnapshot | null>;
  findScheduledChange?: (
    sub: BillingSubscriptionSnapshot
  ) => Promise<ScheduledChangeSnapshot | null>;
  logger?: {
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

export async function handleGetBillingStatus(
  req: Request,
  deps: GetBillingStatusDeps
): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "GET" && req.method !== "POST") {
    return jsonResponse(
      405,
      { code: "method_not_allowed", version: GET_BILLING_STATUS_VERSION },
      corsHeaders
    );
  }

  let user: { id: string } | null;
  try {
    user = await deps.authenticateUser(req);
  } catch {
    return jsonResponse(
      401,
      { code: "authentication_required", version: GET_BILLING_STATUS_VERSION },
      corsHeaders
    );
  }
  if (!user?.id) {
    return jsonResponse(
      401,
      { code: "authentication_required", version: GET_BILLING_STATUS_VERSION },
      corsHeaders
    );
  }

  let sub: BillingSubscriptionSnapshot | null;
  let entitlement: ActiveEntitlementSnapshot | null;
  try {
    [sub, entitlement] = await Promise.all([
      deps.findLatestSubscription(user.id, deps.livemode),
      deps.findActiveSubscriptionEntitlement(user.id),
    ]);
  } catch {
    const reference = failureReference("get-billing-status", "lookup_failed");
    deps.logger?.error?.("billing_status_lookup_failed", { reference });
    return jsonResponse(
      503,
      { code: "billing_status_unavailable", reference, version: GET_BILLING_STATUS_VERSION },
      corsHeaders
    );
  }

  const effectiveTier = entitlement?.tier ?? sub?.tier ?? "free";
  const display = resolveSubscriptionState(
    sub
      ? {
          tier: effectiveTier,
          status: sub.status,
          cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
          cancelAt: sub.cancelAt ?? null,
          currentPeriodEnd: sub.currentPeriodEnd,
        }
      : entitlement
        ? {
            tier: effectiveTier,
            status: "active",
            cancelAtPeriodEnd: false,
            currentPeriodEnd: entitlement.endsAt,
          }
        : null
  );

  const subscribed =
    display.state === "renewing" ||
    display.state === "cancel_scheduled" ||
    display.state === "past_due";

  let scheduledChange: ScheduledChangeSnapshot | null = null;
  if (display.state === "renewing" && sub?.providerSubscriptionId && deps.findScheduledChange) {
    scheduledChange = await deps.findScheduledChange(sub).catch((err) => {
      const reference = failureReference("get-billing-status", err, {
        stage: "scheduled_change_lookup",
      });
      deps.logger?.error?.("scheduled_change_lookup_failed", { reference });
      return null;
    });
  }

  return jsonResponse(
    200,
    {
      subscribed,
      tier: subscribed ? effectiveTier : "free",
      billing_cycle: subscribed ? (sub?.billingCycle ?? null) : null,
      provider: sub?.provider ?? null,
      status: sub?.status ?? (entitlement ? "active" : "free"),
      cancel_at_period_end: sub?.cancelAtPeriodEnd ?? false,
      cancel_at: sub?.cancelAt ?? null,
      current_period_end: sub?.currentPeriodEnd ?? entitlement?.endsAt ?? null,
      scheduled_change: scheduledChange
        ? {
            tier: scheduledChange.tier,
            billing_cycle: scheduledChange.billingCycle,
            effective_at: scheduledChange.effectiveAt,
          }
        : null,
      display_state: display,
      version: GET_BILLING_STATUS_VERSION,
    },
    corsHeaders
  );
}
