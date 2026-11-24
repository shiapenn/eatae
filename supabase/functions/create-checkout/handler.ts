import { buildCorsHeaders, resolveOrigin } from "../_shared/cors.ts";
import { failureReference } from "../_shared/failure.ts";
import { PaymentError, ValidationError } from "../_shared/payments/core/errors.ts";
import type { CheckoutKind, PaymentAdapter, Presentation } from "../_shared/payments/core/types.ts";
import type { RouteCheckoutKind } from "../_shared/payments/checkout-contract.ts";

export type { RouteCheckoutKind };
export const CREATE_CHECKOUT_VERSION = "p3-wp02c-v1";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURRENCY_RE = /^[A-Z]{3}$/;
const PADDLE_IDEMPOTENCY_WINDOW_SECONDS = 60;

export function shouldUsePaddleSandboxCheckout(params: {
  livemode: boolean;
  enabledRoutes: Set<string>;
  sandboxUserIds: Set<string>;
  userId: string;
}): boolean {
  if (params.livemode) return false;
  if (!params.enabledRoutes.has("paddle:sandbox")) return false;
  const normalizedUserId = params.userId.trim().toLowerCase();
  return normalizedUserId.length > 0 && params.sandboxUserIds.has(normalizedUserId);
}

export interface AuthenticatedUser {
  id: string;
  email?: string;
}

export interface ResolvedCheckoutRoute {
  provider: string;
  productKey: string;
  cycle: string;
  amountCents: number;
  currency: string;
  providerPriceId: string;
  providerProductId?: string | null;
  presentationType: string;
}

export interface CreateCheckoutDeps {
  livemode: boolean;
  enabledRoutes?: Set<string>;
  sandboxUserIds?: Set<string>;
  authenticate: (req: Request) => Promise<AuthenticatedUser | null>;
  checkRateLimit: (
    userId: string,
    req: Request
  ) => Promise<{ allowed: boolean; retryAfter: number }>;
  findOwnedMenu: (
    menuId: string,
    userId: string
  ) => Promise<{ id: string; title: string | null } | null>;
  hasPaidMenuPass: (menuId: string) => Promise<boolean>;
  hasLiveSubscription: (userId: string) => Promise<boolean>;
  resolveCheckoutRoute: (params: {
    userId: string;
    kind: RouteCheckoutKind;
    cycle?: "monthly" | "annual";
    region?: string;
    currency?: string;
    livemode: boolean;
  }) => Promise<ResolvedCheckoutRoute | null>;
  resolvePaddleSandboxRoute?: (params: {
    kind: RouteCheckoutKind;
    cycle?: "monthly" | "annual";
    currency?: string;
  }) => Promise<ResolvedCheckoutRoute | null>;
  findRecentPendingPayment?: (params: {
    userId: string;
    provider: string;
    livemode: boolean;
    kind: "menu_pass" | "subscription";
    menuId?: string;
    withinSeconds: number;
  }) => Promise<{ id: string; providerSessionId: string } | null>;
  getPaddleTransactionCheckoutUrl?: (
    transactionId: string,
    livemode: boolean,
    expectedPriceId: string
  ) => Promise<string | null>;
  findProviderCustomerId: (
    userId: string,
    provider: string,
    livemode: boolean
  ) => Promise<string | null>;
  createPendingPayment: (params: {
    userId: string;
    provider: string;
    livemode: boolean;
    kind: "menu_pass" | "subscription";
    menuId?: string;
    menuTitleSnapshot?: string | null;
    amountCents: number;
    currency: string;
  }) => Promise<string>;
  attachProviderSession: (paymentId: string, providerSessionId: string) => Promise<void>;
  markPaymentFailed: (paymentId: string) => Promise<void>;
  getAdapter: (provider: string, livemode: boolean) => PaymentAdapter | null;
  logger?: {
    info: (msg: string, meta?: Record<string, unknown>) => void;
    warn: (msg: string, meta?: Record<string, unknown>) => void;
    error: (msg: string, meta?: Record<string, unknown>) => void;
  };
}

function jsonResponse(
  status: number,
  payload: Record<string, unknown>,
  corsHeaders: Record<string, string>,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extraHeaders },
  });
}

function parseCheckoutKind(body: Record<string, unknown>): {
  kind: RouteCheckoutKind;
  cycle?: "monthly" | "annual";
  menuId?: string;
} | null {
  const rawKind = body.kind;
  const mode = body.mode;
  const tier = body.tier;
  const rawCycle = body.billingCycle ?? body.cycle;

  if (rawKind === "menu_pass" || mode === "menu_unlock") {
    const rawMenuId = body.menuId ?? body.menu_id;
    const menuId = typeof rawMenuId === "string" ? rawMenuId.trim() : "";
    return { kind: "menu_pass", menuId };
  }

  let kind: RouteCheckoutKind | null = null;
  if (rawKind === "subscription.home_chef" || tier === "home_chef") {
    kind = "subscription.home_chef";
  } else if (rawKind === "subscription.pro_host" || tier === "pro_host") {
    kind = "subscription.pro_host";
  }
  if (!kind) return null;

  const cycle = rawCycle === "monthly" || rawCycle === "annual" ? rawCycle : undefined;
  return { kind, cycle };
}

function appendPaymentId(baseUrl: string, paymentId: string): string {
  const url = new URL(baseUrl);
  if (!url.searchParams.has("payment_id")) {
    url.searchParams.set("payment_id", paymentId);
  }
  return url.toString().replace(/%7BCHECKOUT_SESSION_ID%7D/g, "{CHECKOUT_SESSION_ID}");
}

export async function handleCreateCheckout(
  req: Request,
  deps: CreateCheckoutDeps
): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse(
      405,
      { code: "method_not_allowed", version: CREATE_CHECKOUT_VERSION },
      corsHeaders
    );
  }

  const user = await deps.authenticate(req).catch(() => null);
  if (!user || typeof user.id !== "string" || user.id.trim().length === 0) {
    return jsonResponse(
      401,
      { code: "authentication_required", version: CREATE_CHECKOUT_VERSION },
      corsHeaders
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = await req.json();
  } catch {
    return jsonResponse(
      400,
      { code: "invalid_request", version: CREATE_CHECKOUT_VERSION },
      corsHeaders
    );
  }
  if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
    return jsonResponse(
      400,
      { code: "invalid_request", version: CREATE_CHECKOUT_VERSION },
      corsHeaders
    );
  }
  const body = parsedBody as Record<string, unknown>;

  const origin = resolveOrigin(req);
  let validatedReturnUrl: string | undefined;
  if (body.returnUrl != null) {
    let target: URL | null = null;
    try {
      target = typeof body.returnUrl === "string" ? new URL(body.returnUrl) : null;
    } catch {
      target = null;
    }
    if (!target || target.origin !== origin || target.username || target.password) {
      return jsonResponse(
        400,
        { code: "invalid_return_url", version: CREATE_CHECKOUT_VERSION },
        corsHeaders
      );
    }
    validatedReturnUrl = target
      .toString()
      .replace(/%7BCHECKOUT_SESSION_ID%7D/g, "{CHECKOUT_SESSION_ID}");
  }

  let rate: { allowed: boolean; retryAfter: number };
  try {
    rate = await deps.checkRateLimit(user.id, req);
  } catch {
    const reference = failureReference("create-checkout", "rate_limit_unavailable");
    deps.logger?.error("rate_limit_unavailable", { reference, userId: user.id });
    return jsonResponse(
      500,
      { code: "billing_unavailable", reference, version: CREATE_CHECKOUT_VERSION },
      corsHeaders
    );
  }
  if (!rate.allowed) {
    return jsonResponse(
      429,
      {
        code: "rate_limit_exceeded",
        retryAfter: rate.retryAfter,
        version: CREATE_CHECKOUT_VERSION,
      },
      corsHeaders,
      { "Retry-After": String(rate.retryAfter) }
    );
  }

  const parsed = parseCheckoutKind(body);
  if (!parsed) {
    return jsonResponse(
      400,
      { code: "invalid_checkout_kind", version: CREATE_CHECKOUT_VERSION },
      corsHeaders
    );
  }

  let menuTitleSnapshot: string | null = null;
  if (parsed.kind === "menu_pass") {
    if (!parsed.menuId || !UUID_RE.test(parsed.menuId)) {
      return jsonResponse(
        400,
        { code: "invalid_menu_id", version: CREATE_CHECKOUT_VERSION },
        corsHeaders
      );
    }
    const ownedMenu = await deps.findOwnedMenu(parsed.menuId, user.id);
    if (!ownedMenu) {
      return jsonResponse(
        404,
        { code: "menu_not_found", version: CREATE_CHECKOUT_VERSION },
        corsHeaders
      );
    }
    if (await deps.hasPaidMenuPass(parsed.menuId)) {
      return jsonResponse(
        409,
        { code: "already_purchased", version: CREATE_CHECKOUT_VERSION },
        corsHeaders
      );
    }
    menuTitleSnapshot = ownedMenu.title;
  } else {
    if (!parsed.cycle) {
      return jsonResponse(
        400,
        { code: "invalid_billing_cycle", version: CREATE_CHECKOUT_VERSION },
        corsHeaders
      );
    }
    if (await deps.hasLiveSubscription(user.id)) {
      return jsonResponse(
        409,
        { code: "already_subscribed", version: CREATE_CHECKOUT_VERSION },
        corsHeaders
      );
    }
  }

  const region = typeof body.region === "string" ? body.region.trim() : undefined;
  const currency =
    typeof body.currency === "string" ? body.currency.trim().toUpperCase() : undefined;

  const usePaddleSandbox =
    shouldUsePaddleSandboxCheckout({
      livemode: deps.livemode,
      enabledRoutes: deps.enabledRoutes ?? new Set<string>(),
      sandboxUserIds: deps.sandboxUserIds ?? new Set<string>(),
      userId: user.id,
    }) && typeof deps.resolvePaddleSandboxRoute === "function";

  let route: ResolvedCheckoutRoute | null;
  try {
    route = usePaddleSandbox
      ? await deps.resolvePaddleSandboxRoute!({
          kind: parsed.kind,
          cycle: parsed.cycle,
          currency,
        })
      : await deps.resolveCheckoutRoute({
          userId: user.id,
          kind: parsed.kind,
          cycle: parsed.cycle,
          region,
          currency,
          livemode: deps.livemode,
        });
  } catch (err) {
    const reference = failureReference("create-checkout", "route_resolution_failed");
    deps.logger?.error("route_resolution_failed", {
      reference,
      code: err instanceof PaymentError ? err.code : "unknown",
    });
    return jsonResponse(
      503,
      { code: "checkout_route_unavailable", reference, version: CREATE_CHECKOUT_VERSION },
      corsHeaders
    );
  }

  if (
    !route ||
    !Number.isInteger(route.amountCents) ||
    route.amountCents <= 0 ||
    !CURRENCY_RE.test(route.currency) ||
    !route.providerPriceId
  ) {
    const reference = failureReference("create-checkout", "invalid_route_configuration");
    deps.logger?.error("invalid_route_configuration", { reference });
    return jsonResponse(
      500,
      { code: "invalid_route_configuration", reference, version: CREATE_CHECKOUT_VERSION },
      corsHeaders
    );
  }

  const adapter = deps.getAdapter(route.provider, deps.livemode);
  if (!adapter || !adapter.checkout) {
    const reference = failureReference("create-checkout", "provider_unavailable");
    deps.logger?.error("provider_unavailable", { reference, provider: route.provider });
    return jsonResponse(
      503,
      { code: "provider_unavailable", reference, version: CREATE_CHECKOUT_VERSION },
      corsHeaders
    );
  }

  const checkoutKind: CheckoutKind = parsed.kind === "menu_pass" ? "menu_pass" : "subscription";
  if (
    route.provider === "paddle" &&
    deps.findRecentPendingPayment &&
    deps.getPaddleTransactionCheckoutUrl
  ) {
    const existingPending = await deps.findRecentPendingPayment({
      userId: user.id,
      provider: route.provider,
      livemode: deps.livemode,
      kind: checkoutKind,
      menuId: parsed.menuId,
      withinSeconds: PADDLE_IDEMPOTENCY_WINDOW_SECONDS,
    });
    if (existingPending?.providerSessionId) {
      let existingUrl: string | null;
      try {
        existingUrl = await deps.getPaddleTransactionCheckoutUrl(
          existingPending.providerSessionId,
          deps.livemode,
          route.providerPriceId
        );
      } catch (err) {
        const reference = failureReference("create-checkout", "provider_checkout_failed");
        deps.logger?.error("provider_checkout_failed", {
          reference,
          provider: route.provider,
          paymentId: existingPending.id,
          code: err instanceof PaymentError ? err.code : "unknown",
        });
        return jsonResponse(
          502,
          {
            code: "checkout_provider_error",
            reference,
            version: CREATE_CHECKOUT_VERSION,
          },
          corsHeaders
        );
      }
      if (existingUrl) {
        const reusedPresentation: Presentation = { type: "redirect", url: existingUrl };
        return jsonResponse(
          200,
          {
            paymentId: existingPending.id,
            provider: route.provider,
            providerSessionId: existingPending.providerSessionId,
            presentation: reusedPresentation,
            url: existingUrl,
            version: CREATE_CHECKOUT_VERSION,
          },
          corsHeaders
        );
      }
    }
  }

  const providerCustomerId = await deps.findProviderCustomerId(
    user.id,
    route.provider,
    deps.livemode
  );

  const paymentId = await deps.createPendingPayment({
    userId: user.id,
    provider: route.provider,
    livemode: deps.livemode,
    kind: checkoutKind,
    menuId: parsed.menuId,
    menuTitleSnapshot,
    amountCents: route.amountCents,
    currency: route.currency,
  });

  const checkoutReturnBase =
    parsed.kind === "menu_pass"
      ? (validatedReturnUrl ?? `${origin}/checkout/return`)
      : `${origin}/checkout/return`;
  const successUrl = appendPaymentId(checkoutReturnBase, paymentId);
  const cancelUrl = `${origin}/pricing`;

  const locale: "en" | "zh" = body.locale === "zh" ? "zh" : "en";
  let presentation: Presentation;
  let providerSessionId: string;
  try {
    const created = await adapter.checkout.createCheckout({
      paymentId,
      userId: user.id,
      email: user.email ?? "",
      kind: parsed.kind === "menu_pass" ? "menu_pass" : "subscription",
      providerPriceId: route.providerPriceId,
      amountCents: route.amountCents,
      currency: route.currency,
      providerCustomerId: providerCustomerId ?? undefined,
      menuId: parsed.menuId,
      locale,
      successUrl,
      cancelUrl,
    });
    providerSessionId = created.providerSessionId;
    presentation = created.presentation;
  } catch (err) {
    await deps.markPaymentFailed(paymentId).catch(() => undefined);
    const reference = failureReference("create-checkout", "provider_checkout_failed");
    const status = err instanceof ValidationError ? 400 : 502;
    deps.logger?.error("provider_checkout_failed", {
      reference,
      provider: route.provider,
      paymentId,
      code: err instanceof PaymentError ? err.code : "unknown",
    });
    return jsonResponse(
      status,
      {
        code:
          err instanceof ValidationError ? "invalid_checkout_request" : "checkout_provider_error",
        reference,
        version: CREATE_CHECKOUT_VERSION,
      },
      corsHeaders
    );
  }

  await deps.attachProviderSession(paymentId, providerSessionId);

  return jsonResponse(
    200,
    {
      paymentId,
      provider: route.provider,
      providerSessionId,
      presentation,
      url: presentation.type === "redirect" ? presentation.url : undefined,
      version: CREATE_CHECKOUT_VERSION,
    },
    corsHeaders
  );
}
