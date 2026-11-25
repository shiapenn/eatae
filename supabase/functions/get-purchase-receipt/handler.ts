import { buildCorsHeaders } from "../_shared/cors.ts";
import { failureReference } from "../_shared/failure.ts";
import { PaddleHttpError, type PaddleApiClient } from "../_shared/payments/paddle/client.ts";
import type { StripeApiClient } from "../_shared/payments/stripe/client.ts";

export const GET_PURCHASE_RECEIPT_VERSION = "p3-wp02g-v2";

export async function resolvePaddleReceiptUrl(
  client: Pick<PaddleApiClient, "getTransactionInvoiceUrl">,
  refs: { sessionId?: string | null; paymentRef?: string | null }
): Promise<string | null> {
  const txnId = refs.sessionId?.trim() || refs.paymentRef?.trim() || "";
  if (!txnId) return null;
  return await client.getTransactionInvoiceUrl(txnId);
}

export async function resolveStripeSessionReceiptUrl(
  client: Pick<StripeApiClient, "retrieveCheckoutSession">,
  sessionId: string
): Promise<string | null> {
  const session = await client.retrieveCheckoutSession?.(sessionId);
  if (!session) return null;
  const intent = session.payment_intent as Record<string, unknown> | undefined;
  const latestCharge = intent?.latest_charge as Record<string, unknown> | undefined;
  if (typeof latestCharge?.receipt_url === "string") {
    return latestCharge.receipt_url;
  }
  const invoice = session.invoice as Record<string, unknown> | undefined;
  if (typeof invoice?.hosted_invoice_url === "string") {
    return invoice.hosted_invoice_url;
  }
  return null;
}

export async function resolveStripeReceiptUrl(
  client: Pick<
    StripeApiClient,
    "retrieveCheckoutSession" | "retrieveInvoice" | "retrievePaymentIntent"
  >,
  refs: { sessionId?: string | null; paymentRef?: string | null }
): Promise<string | null> {
  if (refs.sessionId) {
    const fromSession = await resolveStripeSessionReceiptUrl(client, refs.sessionId);
    if (fromSession) return fromSession;
  }
  const paymentRef = refs.paymentRef ?? null;
  if (paymentRef?.startsWith("in_")) {
    const invoice = await client.retrieveInvoice?.(paymentRef);
    if (typeof invoice?.hosted_invoice_url === "string") {
      return invoice.hosted_invoice_url;
    }
  }
  if (paymentRef?.startsWith("pi_")) {
    const intent = await client.retrievePaymentIntent?.(paymentRef);
    const latestCharge = intent?.latest_charge as Record<string, unknown> | undefined;
    if (typeof latestCharge?.receipt_url === "string") {
      return latestCharge.receipt_url;
    }
  }
  return null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RECEIPT_ALLOWED_STATUSES = new Set(["paid", "partially_refunded", "refunded"]);

export interface PurchaseReceiptRecord {
  id: string;
  userId: string;
  provider: string;
  livemode: boolean;
  status: string;
  providerSessionId: string | null;
  providerPaymentRef?: string | null;
  receiptUrl: string | null;
}

export interface GetPurchaseReceiptDeps {
  authenticate: (req: Request) => Promise<string | null>;
  findPaymentForReceipt: (
    paymentId: string,
    userId: string
  ) => Promise<PurchaseReceiptRecord | null>;
  fetchProviderReceiptUrl?: (payment: PurchaseReceiptRecord) => Promise<string | null>;
  cacheReceiptUrl?: (paymentId: string, receiptUrl: string) => Promise<void>;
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

async function extractPaymentId(req: Request): Promise<string | null> {
  const url = new URL(req.url);
  const fromQuery =
    url.searchParams.get("payment_id") ??
    url.searchParams.get("paymentId") ??
    url.searchParams.get("purchaseId");
  if (fromQuery && fromQuery.trim().length > 0) {
    return fromQuery.trim();
  }
  if (req.method === "POST") {
    try {
      const body = await req.json();
      if (body && typeof body === "object" && !Array.isArray(body)) {
        const record = body as Record<string, unknown>;
        const raw = record.paymentId ?? record.payment_id ?? record.purchaseId;
        if (typeof raw === "string" && raw.trim().length > 0) {
          return raw.trim();
        }
      }
    } catch {
      return null;
    }
  }
  return null;
}

const PADDLE_SANDBOX_INVOICE_BUCKETS = new Set(["paddle-sandbox-invoice-service-pdfs"]);
// P3-WP05 go-live gate: capture one real live Paddle invoice URL and verify/extend this bucket allowlist.
const PADDLE_LIVE_INVOICE_BUCKETS = new Set([
  "paddle-invoice-service-pdfs",
  "paddle-production-invoice-service-pdfs",
  "paddle-live-invoice-service-pdfs",
]);
const PADDLE_S3_REGION_HOST_RE = /^s3\.[a-z0-9-]+\.amazonaws\.com$/i;
const PADDLE_S3_VHOST_RE = /^([a-z0-9-]+)\.s3\.[a-z0-9-]+\.amazonaws\.com$/i;
const PADDLE_S3_PATH_BUCKET_RE = /^\/([a-z0-9-]+)(\/invoices\/[^/]+\/[^/]+\/[^/]+\.pdf)$/i;
const PADDLE_S3_VHOST_PATH_RE = /^\/invoices\/[^/]+\/[^/]+\/[^/]+\.pdf$/i;

export function validateProviderReceiptUrl(
  raw: string | null,
  provider: string,
  livemode: boolean
): string | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (provider === "stripe") {
      return host === "stripe.com" || host.endsWith(".stripe.com") ? parsed.toString() : null;
    }
    if (provider === "paddle") {
      const allowedBuckets = livemode
        ? PADDLE_LIVE_INVOICE_BUCKETS
        : PADDLE_SANDBOX_INVOICE_BUCKETS;
      if (PADDLE_S3_REGION_HOST_RE.test(host)) {
        const match = PADDLE_S3_PATH_BUCKET_RE.exec(parsed.pathname);
        if (match && allowedBuckets.has(match[1].toLowerCase())) {
          return parsed.toString();
        }
        return null;
      }
      const vhostMatch = PADDLE_S3_VHOST_RE.exec(host);
      if (
        vhostMatch &&
        allowedBuckets.has(vhostMatch[1].toLowerCase()) &&
        PADDLE_S3_VHOST_PATH_RE.test(parsed.pathname)
      ) {
        return parsed.toString();
      }
      return null;
    }
    return null;
  } catch {
    return null;
  }
}

export async function handleGetPurchaseReceipt(
  req: Request,
  deps: GetPurchaseReceiptDeps
): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST" && req.method !== "GET") {
    return jsonResponse(
      405,
      { code: "method_not_allowed", version: GET_PURCHASE_RECEIPT_VERSION },
      corsHeaders
    );
  }

  const userId = await deps.authenticate(req).catch(() => null);
  if (!userId || !UUID_RE.test(userId)) {
    return jsonResponse(
      401,
      { code: "authentication_required", version: GET_PURCHASE_RECEIPT_VERSION },
      corsHeaders
    );
  }

  const paymentId = await extractPaymentId(req);
  if (!paymentId || !UUID_RE.test(paymentId)) {
    return jsonResponse(
      400,
      { code: "invalid_payment_id", version: GET_PURCHASE_RECEIPT_VERSION },
      corsHeaders
    );
  }

  let payment: PurchaseReceiptRecord | null;
  try {
    payment = await deps.findPaymentForReceipt(paymentId, userId);
  } catch (err) {
    const reference = failureReference("get-purchase-receipt", err, { stage: "lookup" });
    deps.logger?.error("receipt_lookup_failed", { reference, paymentId });
    return jsonResponse(
      503,
      { code: "receipt_lookup_unavailable", reference, version: GET_PURCHASE_RECEIPT_VERSION },
      corsHeaders
    );
  }

  if (!payment || !RECEIPT_ALLOWED_STATUSES.has(payment.status)) {
    const reference = failureReference("get-purchase-receipt", "purchase_not_found", {
      paymentId,
      status: payment?.status ?? "missing",
    });
    return jsonResponse(
      404,
      { code: "purchase_not_found", reference, version: GET_PURCHASE_RECEIPT_VERSION },
      corsHeaders
    );
  }

  let receiptUrl = validateProviderReceiptUrl(
    payment.receiptUrl,
    payment.provider,
    payment.livemode
  );
  if (!receiptUrl && deps.fetchProviderReceiptUrl) {
    let resolvedUrl: string | null;
    try {
      resolvedUrl = await deps.fetchProviderReceiptUrl(payment);
    } catch (err) {
      const code =
        err instanceof Error && err.message === "paddle_secret_unavailable"
          ? "paddle_not_configured"
          : err instanceof PaddleHttpError && (err.httpStatus === 401 || err.httpStatus === 403)
            ? "receipt_forbidden"
            : payment.provider === "paddle"
              ? "paddle_api_unavailable"
              : "receipt_lookup_unavailable";
      const reference = failureReference("get-purchase-receipt", err, {
        stage: "provider_lookup",
        provider: payment.provider,
        code,
      });
      deps.logger?.error("receipt_provider_lookup_failed", {
        reference,
        paymentId,
        provider: payment.provider,
        code,
      });
      return jsonResponse(
        503,
        { code, reference, version: GET_PURCHASE_RECEIPT_VERSION },
        corsHeaders
      );
    }
    receiptUrl = validateProviderReceiptUrl(resolvedUrl, payment.provider, payment.livemode);
    if (resolvedUrl && !receiptUrl) {
      deps.logger?.error("receipt_url_host_rejected", {
        paymentId,
        provider: payment.provider,
        livemode: payment.livemode,
      });
    }
    // Never persist short-lived Paddle invoice PDF URLs in payments.receipt_url.
    if (receiptUrl && payment.provider !== "paddle") {
      await deps.cacheReceiptUrl?.(payment.id, receiptUrl).catch(() => {});
    }
  }

  if (!receiptUrl) {
    const code = payment.provider === "paddle" ? "paddle_invoice_not_found" : "receipt_unavailable";
    const reference = failureReference("get-purchase-receipt", code, {
      paymentId,
      provider: payment.provider,
    });
    return jsonResponse(
      404,
      { code, reference, version: GET_PURCHASE_RECEIPT_VERSION },
      corsHeaders
    );
  }

  return jsonResponse(
    200,
    {
      paymentId: payment.id,
      provider: payment.provider,
      receiptUrl,
      receipt_url: receiptUrl,
      version: GET_PURCHASE_RECEIPT_VERSION,
    },
    corsHeaders
  );
}
