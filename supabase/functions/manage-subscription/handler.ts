import { buildCorsHeaders } from "../_shared/cors.ts";
import { failureReference } from "../_shared/failure.ts";
import { PaymentError, ValidationError } from "../_shared/payments/core/errors.ts";
import type { PaymentAdapter } from "../_shared/payments/core/types.ts";

export const MANAGE_SUBSCRIPTION_VERSION = "2026-11-15-p2-wp04b-v1";

export type ManageAction = "cancel" | "resume" | "change_plan" | "portal";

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
  tier: string;
  billingCycle: string;
  status: string;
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
  getAdapter: (provider: string, livemode: boolean) => PaymentAdapter | null;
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
    return jsonResponse(
      405,
      { code: "method_not_allowed", version: MANAGE_SUBSCRIPTION_VERSION },
      corsHeaders
    );
  }

  let user: AuthenticatedUser | null;
  try {
    user = await deps.authenticateUser(req);
  } catch {
    return jsonResponse(
      401,
      { code: "authentication_required", version: MANAGE_SUBSCRIPTION_VERSION },
      corsHeaders
    );
  }
  if (!user?.id) {
    return jsonResponse(
      401,
      { code: "authentication_required", version: MANAGE_SUBSCRIPTION_VERSION },
      corsHeaders
    );
  }

  let body: Record<string, unknown>;
  try {
    const raw = await req.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("invalid_body");
    }
    body = raw as Record<string, unknown>;
  } catch {
    return jsonResponse(
      400,
      { code: "invalid_request_body", version: MANAGE_SUBSCRIPTION_VERSION },
      corsHeaders
    );
  }

  const action = body.action;
  if (
    action !== "cancel" &&
    action !== "resume" &&
    action !== "change_plan" &&
    action !== "portal"
  ) {
    return jsonResponse(
      400,
      { code: "invalid_action", version: MANAGE_SUBSCRIPTION_VERSION },
      corsHeaders
    );
  }

  let sub: BillingSubscriptionRow | null;
  try {
    sub = await deps.findSubscriptionForUser(user.id, deps.livemode);
  } catch {
    const reference = failureReference("manage-subscription", "subscription_lookup_failed");
    deps.logger?.error?.("subscription_lookup_failed", { reference });
    return jsonResponse(
      503,
      { code: "subscription_lookup_unavailable", reference, version: MANAGE_SUBSCRIPTION_VERSION },
      corsHeaders
    );
  }

  if (!sub || !sub.providerSubscriptionId) {
    return jsonResponse(
      404,
      { code: "subscription_not_found", version: MANAGE_SUBSCRIPTION_VERSION },
      corsHeaders
    );
  }

  const adapter = deps.getAdapter(sub.provider, deps.livemode);
  if (!adapter?.manage) {
    return jsonResponse(
      503,
      { code: "provider_manage_unavailable", version: MANAGE_SUBSCRIPTION_VERSION },
      corsHeaders
    );
  }

  try {
    if (action === "cancel") {
      const mode = body.mode ?? "period_end";
      if (mode !== "period_end" && mode !== "immediately") {
        return jsonResponse(
          400,
          { code: "invalid_cancel_mode", version: MANAGE_SUBSCRIPTION_VERSION },
          corsHeaders
        );
      }
      await adapter.manage.cancel(sub.providerSubscriptionId, mode);
      return jsonResponse(
        200,
        { ok: true, action: "cancel", mode, version: MANAGE_SUBSCRIPTION_VERSION },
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
        return jsonResponse(
          400,
          { code: "invalid_plan_selection", version: MANAGE_SUBSCRIPTION_VERSION },
          corsHeaders
        );
      }
      const providerPriceId = await deps.resolveCatalogPriceId({
        provider: sub.provider,
        livemode: deps.livemode,
        tier: body.tier,
        billingCycle: body.billing_cycle,
      });
      if (!providerPriceId) {
        return jsonResponse(
          404,
          { code: "catalog_price_not_found", version: MANAGE_SUBSCRIPTION_VERSION },
          corsHeaders
        );
      }
      // Always invoice immediately on plan change as agreed in P2-WP04b.
      await adapter.manage.changePlan(sub.providerSubscriptionId, providerPriceId, "now_prorated");
      return jsonResponse(
        200,
        {
          ok: true,
          action: "change_plan",
          tier: body.tier,
          billing_cycle: body.billing_cycle,
          version: MANAGE_SUBSCRIPTION_VERSION,
        },
        corsHeaders
      );
    }

    // action === "portal"
    if (!sub.providerCustomerId) {
      return jsonResponse(
        409,
        { code: "provider_customer_missing", version: MANAGE_SUBSCRIPTION_VERSION },
        corsHeaders
      );
    }
    const links = await adapter.manage.managementLinks(
      sub.providerSubscriptionId,
      sub.providerCustomerId
    );
    if (!links.portalUrl) {
      return jsonResponse(
        502,
        { code: "portal_url_unavailable", version: MANAGE_SUBSCRIPTION_VERSION },
        corsHeaders
      );
    }
    return jsonResponse(
      200,
      {
        ok: true,
        action: "portal",
        url: links.portalUrl,
        version: MANAGE_SUBSCRIPTION_VERSION,
      },
      corsHeaders
    );
  } catch (err) {
    const reference = failureReference("manage-subscription", "provider_manage_failed");
    const status = err instanceof ValidationError ? 400 : 502;
    deps.logger?.error?.("provider_manage_failed", {
      reference,
      action,
      code: err instanceof PaymentError ? err.code : "unknown",
    });
    return jsonResponse(
      status,
      { code: "subscription_manage_failed", reference, version: MANAGE_SUBSCRIPTION_VERSION },
      corsHeaders
    );
  }
}
