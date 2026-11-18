import { buildCorsHeaders } from "../_shared/cors.ts";
import { failureReference } from "../_shared/failure.ts";

export const GET_PAYMENT_STATUS_VERSION = "p2-wp04a-v1";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PaymentStatusRecord {
  id: string;
  userId: string;
  provider: string;
  kind: string;
  status: string;
  amountCents: number;
  currency: string;
  menuId: string | null;
  paidAt: string | null;
  receiptUrl: string | null;
}

export interface GetPaymentStatusDeps {
  authenticate: (req: Request) => Promise<string | null>;
  findPaymentByIdForUser: (
    paymentId: string,
    userId: string
  ) => Promise<PaymentStatusRecord | null>;
  findPaymentBySessionForUser?: (
    sessionId: string,
    userId: string
  ) => Promise<PaymentStatusRecord | null>;
  logger?: {
    error: (msg: string, meta?: Record<string, unknown>) => void;
  };
}

function jsonResponse(
  status: number,
  payload: Record<string, unknown>,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function extractLookupIds(
  req: Request
): Promise<{ paymentId: string | null; sessionId: string | null }> {
  const url = new URL(req.url);
  const qPayment = url.searchParams.get("payment_id") ?? url.searchParams.get("paymentId");
  const qSession = url.searchParams.get("session_id") ?? url.searchParams.get("sessionId");
  let paymentId = qPayment && qPayment.trim().length > 0 ? qPayment.trim() : null;
  let sessionId = qSession && qSession.trim().length > 0 ? qSession.trim() : null;
  if (req.method === "POST") {
    try {
      const body = await req.json();
      if (body && typeof body === "object" && !Array.isArray(body)) {
        const rec = body as Record<string, unknown>;
        const rawP = rec.paymentId ?? rec.payment_id;
        if (!paymentId && typeof rawP === "string" && rawP.trim().length > 0) {
          paymentId = rawP.trim();
        }
        const rawS = rec.sessionId ?? rec.session_id;
        if (!sessionId && typeof rawS === "string" && rawS.trim().length > 0) {
          sessionId = rawS.trim();
        }
      }
    } catch {
      return { paymentId, sessionId };
    }
  }
  return { paymentId, sessionId };
}

export async function handleGetPaymentStatus(
  req: Request,
  deps: GetPaymentStatusDeps
): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "GET" && req.method !== "POST") {
    return jsonResponse(
      405,
      { code: "method_not_allowed", version: GET_PAYMENT_STATUS_VERSION },
      corsHeaders
    );
  }

  const userId = await deps.authenticate(req).catch(() => null);
  if (!userId || !UUID_RE.test(userId)) {
    return jsonResponse(
      401,
      { code: "authentication_required", version: GET_PAYMENT_STATUS_VERSION },
      corsHeaders
    );
  }

  const { paymentId, sessionId } = await extractLookupIds(req);
  const validPaymentId = Boolean(paymentId && UUID_RE.test(paymentId));
  const validSessionId = Boolean(sessionId && sessionId.length <= 255);
  if (!validPaymentId && (!validSessionId || !deps.findPaymentBySessionForUser)) {
    return jsonResponse(
      400,
      { code: "invalid_payment_id", version: GET_PAYMENT_STATUS_VERSION },
      corsHeaders
    );
  }

  let payment: PaymentStatusRecord | null;
  try {
    payment = validPaymentId
      ? await deps.findPaymentByIdForUser(paymentId!, userId)
      : await deps.findPaymentBySessionForUser!(sessionId!, userId);
  } catch {
    const reference = failureReference("get-payment-status", "lookup_failed");
    deps.logger?.error("payment_status_lookup_failed", { reference, paymentId, sessionId });
    return jsonResponse(
      503,
      { code: "payment_status_unavailable", reference, version: GET_PAYMENT_STATUS_VERSION },
      corsHeaders
    );
  }

  if (!payment) {
    return jsonResponse(
      404,
      { code: "payment_not_found", version: GET_PAYMENT_STATUS_VERSION },
      corsHeaders
    );
  }

  const purchaseType =
    payment.kind === "menu_pass" || payment.kind === "subscription" ? payment.kind : null;

  return jsonResponse(
    200,
    {
      paymentId: payment.id,
      provider: payment.provider,
      kind: payment.kind,
      purchaseType,
      status: payment.status,
      amountCents: payment.amountCents,
      currency: payment.currency,
      menuId: payment.menuId,
      paidAt: payment.paidAt,
      receiptUrl: payment.receiptUrl,
      version: GET_PAYMENT_STATUS_VERSION,
    },
    corsHeaders
  );
}
