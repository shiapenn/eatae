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

export interface WebhookHandlerDeps {
  getAdapter: (provider: string, environment: "live" | "sandbox") => PaymentAdapter | null;
  isRouteEnabled: (provider: string, environment: "live" | "sandbox") => boolean;
  isSandboxUserAllowlisted: (userId: string | null | undefined) => boolean;
  ingestEvent: (params: IngestPaymentEventParams) => Promise<{
    eventId: string;
    isNew: boolean;
    eventStatus: string;
  }>;
  applyEvent: (eventId: string) => Promise<void>;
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

  // 3. Body size cap: 1 MB
  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = parseInt(contentLengthHeader, 10);
    if (!isNaN(contentLength) && contentLength > MAX_BODY_BYTES) {
      return jsonResponse(413, { error: "payload_too_large" });
    }
  }

  const rawBytes = new Uint8Array(await req.arrayBuffer());
  if (rawBytes.byteLength > MAX_BODY_BYTES) {
    return jsonResponse(413, { error: "payload_too_large" });
  }

  // 4. Path routing
  const route = parseWebhookPath(req.url);
  if (!route) {
    return jsonResponse(404, { error: "route_not_found" });
  }

  const { provider, environment } = route;
  const correlationId = crypto.randomUUID();
  const rawBodyString = new TextDecoder().decode(rawBytes);
  const bodySha256 = await computeSha256(rawBytes);

  // Redacted operational log: never logs raw payload body, emails, or secrets
  deps.logger?.info("Webhook request received", {
    tag: "UNIFIED_WEBHOOK_RECEIVED",
    correlationId,
    provider,
    environment,
    bodyLength: rawBytes.byteLength,
    bodySha256,
  });

  // 5. Feature gating: route enabled check
  if (!deps.isRouteEnabled(provider, environment)) {
    deps.logger?.info("Route disabled, acknowledging ignored_disabled", {
      correlationId,
      provider,
      environment,
    });
    return jsonResponse(200, { status: "ignored_disabled", provider, environment });
  }

  // 6. Adapter registration lookup
  const adapter = deps.getAdapter(provider, environment);
  if (!adapter || !adapter.webhook) {
    deps.logger?.info(
      "Adapter unregistered or lacks webhook capability, acknowledging ignored_disabled",
      {
        correlationId,
        provider,
        environment,
        reason: "adapter_unregistered",
      }
    );
    return jsonResponse(200, {
      status: "ignored_disabled",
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

      // 9. Unknown event acknowledgement
      if (event.type === "unknown") {
        deps.logger?.info("Acknowledging unknown event type", {
          correlationId,
          provider,
          providerEventId: event.providerEventId,
        });
        results.push({ status: "ignored_unknown", providerEventId: event.providerEventId });
        continue;
      }

      // 10. Paddle sandbox user allowlist check
      if (provider === "paddle" && environment === "sandbox") {
        if (!deps.isSandboxUserAllowlisted(event.userId)) {
          deps.logger?.info("Paddle sandbox user not allowlisted, acknowledging ignored_disabled", {
            correlationId,
            provider,
            userId: event.userId ?? "none",
          });
          results.push({
            status: "ignored_disabled",
            reason: "user_not_allowlisted",
            providerEventId: event.providerEventId,
          });
          continue;
        }
      }

      // 11. Project normalized event and build ingest params
      const projected = projectNormalizedPaymentEvent(event);
      let parsedRaw: Record<string, unknown> = {};
      try {
        parsedRaw = JSON.parse(rawBodyString);
      } catch {
        parsedRaw = { raw: rawBodyString };
      }

      const ingestParams = toIngestParams(projected, parsedRaw);
      const ingestResult = await deps.ingestEvent(ingestParams);

      // 12. Duplicate handling & atomic application
      if (!ingestResult.isNew) {
        if (ingestResult.eventStatus === "processed") {
          deps.logger?.info("Duplicate event already processed", {
            correlationId,
            eventId: ingestResult.eventId,
            providerEventId: event.providerEventId,
          });
          results.push({ status: "duplicate_processed", eventId: ingestResult.eventId });
        } else {
          // Status is 'received' or 'failed' -> re-apply immediately
          deps.logger?.info("Duplicate event in non-terminal state, re-applying", {
            correlationId,
            eventId: ingestResult.eventId,
            eventStatus: ingestResult.eventStatus,
            providerEventId: event.providerEventId,
          });
          await deps.applyEvent(ingestResult.eventId);
          results.push({ status: "reapplied", eventId: ingestResult.eventId });
        }
      } else {
        // Newly received event -> apply immediately
        deps.logger?.info("New event ingested, applying immediately", {
          correlationId,
          eventId: ingestResult.eventId,
          providerEventId: event.providerEventId,
        });
        await deps.applyEvent(ingestResult.eventId);
        results.push({ status: "processed", eventId: ingestResult.eventId });
      }
    }

    return jsonResponse(200, {
      ok: true,
      correlationId,
      results,
    });
  } catch (err) {
    if (err instanceof SignatureVerificationError) {
      deps.logger?.warn("Webhook signature verification failed", {
        correlationId,
        provider,
        environment,
      });
      return jsonResponse(400, { error: "invalid_signature" });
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
