/** ## Modification Guide: pure, injectable HTTP request handler for unified payment-webhook with strict security, path routing, and redaction. */

import {
  toIngestParams,
  projectNormalizedPaymentEvent,
} from "../_shared/payments/core/contract.ts";
import type { PaymentAdapter, IngestPaymentEventParams } from "../_shared/payments/core/types.ts";
import {
  SignatureVerificationError,
  ValidationError,
  ProviderLookupError,
  EnvironmentMismatchError,
} from "../_shared/payments/core/errors.ts";

export const MAX_BODY_BYTES = 1024 * 1024; // 1 MB cap (HTTP 413)

export interface ParsedWebhookRoute {
  provider: string;
  environment: "live" | "sandbox";
}

export interface WebhookRpcClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

/**
 * Calls public.ingest_payment_event with the exact parameter and return column contract from 0039.
 */
export async function callIngestPaymentEvent(
  supabase: WebhookRpcClient,
  params: IngestPaymentEventParams
): Promise<{
  eventId: string;
  isNew: boolean;
  eventStatus: string;
}> {
  const { data, error } = await supabase.rpc("ingest_payment_event", {
    p_provider: params.p_provider,
    p_provider_event_id: params.p_provider_event_id,
    p_livemode: params.p_livemode,
    p_raw: params.p_raw,
    p_normalized: params.p_normalized,
  });

  if (error) {
    throw new Error(`Database ingest_payment_event failed: ${error.message}`);
  }

  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
  if (!row || typeof row.event_id !== "string" || !row.event_id) {
    throw new Error("ingest_payment_event returned empty or invalid response");
  }

  return {
    eventId: row.event_id,
    isNew: Boolean(row.is_new),
    eventStatus: typeof row.event_status === "string" ? row.event_status : "received",
  };
}

export interface PaymentEventFollowup {
  action: string;
  provider?: string;
  provider_subscription_id?: string;
}

/**
 * Calls public.apply_payment_event with the exact parameter contract from 0038.
 */
export async function callApplyPaymentEvent(
  supabase: WebhookRpcClient,
  eventId: string
): Promise<PaymentEventFollowup[]> {
  const { data, error } = await supabase.rpc("apply_payment_event", {
    p_event_id: eventId,
  });
  if (error) {
    throw new Error(`Database apply_payment_event failed: ${error.message}`);
  }
  const record = data as { followups?: unknown } | null | undefined;
  return Array.isArray(record?.followups) ? (record.followups as PaymentEventFollowup[]) : [];
}

export interface WebhookHandlerDeps {
  getAdapter: (provider: string, environment: "live" | "sandbox") => PaymentAdapter | null;
  isRouteEnabled: (provider: string, environment: "live" | "sandbox") => boolean;
  isSandboxUserAllowlisted: (userId: string | null | undefined) => boolean;
  resolveUserIdByCustomer?: (
    provider: string,
    livemode: boolean,
    providerCustomerId: string
  ) => Promise<string | null>;
  ingestEvent: (params: IngestPaymentEventParams) => Promise<{
    eventId: string;
    isNew: boolean;
    eventStatus: string;
  }>;
  applyEvent: (eventId: string) => Promise<PaymentEventFollowup[] | void>;
  executeFollowup?: (
    provider: string,
    environment: "live" | "sandbox",
    followup: PaymentEventFollowup,
    eventId: string
  ) => Promise<void>;
  getPendingFollowups?: (eventId: string) => Promise<PaymentEventFollowup[]>;
  markFollowupsDone?: (eventId: string) => Promise<void>;
  logger?: {
    info: (msg: string, meta?: Record<string, unknown>) => void;
    warn: (msg: string, meta?: Record<string, unknown>) => void;
    error: (msg: string, meta?: Record<string, unknown>) => void;
  };
}

/**
 * Extracts provider and environment from the URL path.
 * Paths:
 *   /payment-webhook/<provider> -> environment: "live"
 *   /payment-webhook/<provider>-sandbox -> environment: "sandbox"
 */
export function parseWebhookPath(reqUrl: string): ParsedWebhookRoute | null {
  try {
    const url = new URL(reqUrl);
    const segments = url.pathname.split("/").filter(Boolean);
    const fnIdx = segments.indexOf("payment-webhook");
    if (fnIdx === -1 || fnIdx + 1 >= segments.length) {
      return null;
    }
    const routeSegment = segments[fnIdx + 1].toLowerCase();
    if (routeSegment.endsWith("-sandbox")) {
      const provider = routeSegment.slice(0, -"-sandbox".length);
      if (!provider) return null;
      return { provider, environment: "sandbox" };
    }
    return { provider: routeSegment, environment: "live" };
  } catch {
    return null;
  }
}

/**
 * Computes SHA-256 hex digest for body hashing.
 */
export async function computeSha256(bytes: Uint8Array): Promise<string> {
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes as unknown as BufferSource);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Reads a Request body with a streaming byte cap (MAX_BODY_BYTES).
 * Stops reading and cancels the stream immediately if accumulated bytes exceed maxBytes.
 */
export async function readBodyWithCap(
  req: Request,
  maxBytes = MAX_BODY_BYTES
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false }> {
  if (!req.body) {
    return { ok: true, bytes: new Uint8Array(0) };
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalLength += value.byteLength;
        if (totalLength > maxBytes) {
          await reader.cancel();
          return { ok: false };
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes: combined };
}

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...(extraHeaders ?? {}),
    },
  });
}

/**
 * Pure webhook handler with injected dependencies. Zero platform globals or CORS headers.
 */
export async function handleWebhookRequest(
  req: Request,
  deps: WebhookHandlerDeps
): Promise<Response> {
  // 1. Method check: POST only
  if (req.method !== "POST") {
    return jsonResponse(405, { error: "method_not_allowed" }, { Allow: "POST" });
  }

  // 2. Content-Type check: application/json
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return jsonResponse(415, { error: "unsupported_media_type" });
  }

  // 3. Body size cap: 1 MB (header check + streaming reader cap)
  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = parseInt(contentLengthHeader, 10);
    if (!isNaN(contentLength) && contentLength > MAX_BODY_BYTES) {
      return jsonResponse(413, { error: "payload_too_large" });
    }
  }

  const bodyRead = await readBodyWithCap(req, MAX_BODY_BYTES);
  if (!bodyRead.ok) {
    return jsonResponse(413, { error: "payload_too_large" });
  }
  const rawBytes = bodyRead.bytes;

  // 4. Path routing
  const route = parseWebhookPath(req.url);
  if (!route) {
    return jsonResponse(404, { error: "route_not_found" });
  }

  const { provider, environment } = route;
  const correlationId = crypto.randomUUID();
  const rawBodyString = new TextDecoder().decode(rawBytes);
  const bodySha256 = await computeSha256(rawBytes);

  // Redacted operational log: never logs raw payload body, emails, userId, or secrets
  deps.logger?.info("Webhook request received", {
    tag: "UNIFIED_WEBHOOK_RECEIVED",
    correlationId,
    provider,
    environment,
    bodyLength: rawBytes.byteLength,
    bodySha256,
  });

  // 5. Feature gating: route enabled check (ONLY a disabled route returns 200 ignored_disabled)
  if (!deps.isRouteEnabled(provider, environment)) {
    deps.logger?.info("Route disabled, acknowledging ignored_disabled", {
      correlationId,
      provider,
      environment,
    });
    return jsonResponse(200, { status: "ignored_disabled", provider, environment });
  }

  // 6. Adapter registration lookup: an ENABLED route missing its adapter or secret is a loud 500 config_error
  const adapter = deps.getAdapter(provider, environment);
  if (!adapter || !adapter.webhook) {
    deps.logger?.error(
      "CRITICAL CONFIG ERROR: Route is enabled but adapter is unregistered or lacks webhook capability",
      {
        tag: "WEBHOOK_CONFIG_ERROR",
        correlationId,
        provider,
        environment,
        reason: "adapter_unregistered",
      }
    );
    return jsonResponse(500, {
      error: "config_error",
      reason: "adapter_unregistered",
      provider,
      environment,
    });
  }

  // 7. Signature verification & normalization
  try {
    const normalizedEvents = await adapter.webhook.verifyAndNormalize(rawBodyString, req.headers);

    if (normalizedEvents.length === 0) {
      return jsonResponse(200, { status: "ignored_empty" });
    }

    const results = [];

    for (const event of normalizedEvents) {
      // 8. Livemode mismatch check (dedicated EnvironmentMismatchError -> 400)
      const expectedLivemode = environment === "live";
      if (typeof event.livemode === "boolean" && event.livemode !== expectedLivemode) {
        deps.logger?.error("SECURITY ALERT: livemode mismatch detected", {
          tag: "LIVEMODE_MISMATCH",
          correlationId,
          provider,
          environment,
          expectedLivemode,
          actualLivemode: event.livemode,
        });
        throw new EnvironmentMismatchError(
          `Event livemode (${event.livemode}) does not match route environment (${environment})`,
          expectedLivemode,
          event.livemode
        );
      }

      // 9. Paddle sandbox user allowlist check (skip for unknown events; never log raw userId or customerId)
      if (provider === "paddle" && environment === "sandbox" && event.type !== "unknown") {
        let effectiveUserId: string | null = event.userId ?? null;
        if (!effectiveUserId && event.providerCustomerId && deps.resolveUserIdByCustomer) {
          effectiveUserId = await deps.resolveUserIdByCustomer(
            provider,
            expectedLivemode,
            event.providerCustomerId
          );
        }
        if (!deps.isSandboxUserAllowlisted(effectiveUserId)) {
          deps.logger?.info("Paddle sandbox user not allowlisted, acknowledging ignored_disabled", {
            correlationId,
            provider,
            hasUserId: Boolean(effectiveUserId),
          });
          results.push({
            status: "ignored_disabled",
            reason: "user_not_allowlisted",
            providerEventId: event.providerEventId,
          });
          continue;
        }
      }

      // 10. Project normalized event and build ingest params (including unknown events so 0038:504-505 marks them 'ignored' for ops visibility)
      const projected = projectNormalizedPaymentEvent(event);
      let parsedRaw: Record<string, unknown> = {};
      try {
        parsedRaw = JSON.parse(rawBodyString);
      } catch {
        parsedRaw = { raw: rawBodyString };
      }

      const ingestParams = toIngestParams(projected, parsedRaw);
      const ingestResult = await deps.ingestEvent(ingestParams);

      // 11. Duplicate handling & atomic application
      const runFollowups = async (followups: PaymentEventFollowup[] | void) => {
        if (!Array.isArray(followups) || followups.length === 0 || !deps.executeFollowup) {
          return;
        }
        for (const followup of followups) {
          await deps.executeFollowup(provider, environment, followup, ingestResult.eventId);
        }
        await deps.markFollowupsDone?.(ingestResult.eventId);
      };

      if (!ingestResult.isNew) {
        if (ingestResult.eventStatus === "processed" || ingestResult.eventStatus === "ignored") {
          if (ingestResult.eventStatus === "processed" && deps.getPendingFollowups) {
            const pending = await deps.getPendingFollowups(ingestResult.eventId);
            await runFollowups(pending);
          }
          deps.logger?.info("Duplicate event already in terminal state", {
            correlationId,
            eventId: ingestResult.eventId,
            eventStatus: ingestResult.eventStatus,
            providerEventId: event.providerEventId,
          });
          results.push({
            status:
              ingestResult.eventStatus === "ignored" ? "ignored_unknown" : "duplicate_processed",
            eventId: ingestResult.eventId,
            providerEventId: event.providerEventId,
          });
        } else {
          // Status is 'received' or 'failed' -> re-apply immediately
          deps.logger?.info("Duplicate event in non-terminal state, re-applying", {
            correlationId,
            eventId: ingestResult.eventId,
            eventStatus: ingestResult.eventStatus,
            providerEventId: event.providerEventId,
          });
          const followups = await deps.applyEvent(ingestResult.eventId);
          await runFollowups(followups);
          results.push({ status: "reapplied", eventId: ingestResult.eventId });
        }
      } else {
        // Newly received event -> apply immediately (0038:504-505 marks 'unknown' events as 'ignored')
        deps.logger?.info("New event ingested, applying immediately", {
          correlationId,
          eventId: ingestResult.eventId,
          eventType: event.type,
          providerEventId: event.providerEventId,
        });
        const followups = await deps.applyEvent(ingestResult.eventId);
        await runFollowups(followups);
        results.push({
          status: event.type === "unknown" ? "ignored_unknown" : "processed",
          eventId: ingestResult.eventId,
          providerEventId: event.providerEventId,
        });
      }
    }

    return jsonResponse(200, {
      ok: true,
      correlationId,
      results,
    });
  } catch (err) {
    if (err instanceof SignatureVerificationError) {
      const reason = err.reason ?? "hmac_mismatch";
      deps.logger?.warn("Webhook signature verification failed", {
        correlationId,
        provider,
        environment,
        reason,
      });
      const responseBody: Record<string, unknown> =
        environment === "sandbox"
          ? { error: "invalid_signature", reason }
          : { error: "invalid_signature" };
      return jsonResponse(400, responseBody);
    }
    if (err instanceof EnvironmentMismatchError) {
      return jsonResponse(400, {
        error: "environment_mismatch",
        expectedLivemode: err.expectedLivemode,
        actualLivemode: err.actualLivemode,
      });
    }
    if (err instanceof ValidationError) {
      deps.logger?.error("Webhook payload validation error", {
        correlationId,
        provider,
        environment,
        field: err.field,
        message: err.message,
      });
      return jsonResponse(500, { error: "validation_error" });
    }
    if (err instanceof ProviderLookupError) {
      deps.logger?.error("Provider lookup error during webhook processing", {
        correlationId,
        provider,
        environment,
        paymentIntentId: err.paymentIntentId,
        message: err.message,
      });
      return jsonResponse(500, { error: "provider_lookup_error" });
    }
    deps.logger?.error("Unexpected webhook processing error", {
      correlationId,
      provider,
      environment,
      message: err instanceof Error ? err.message : String(err),
    });
    return jsonResponse(500, { error: "service_unavailable" });
  }
}
