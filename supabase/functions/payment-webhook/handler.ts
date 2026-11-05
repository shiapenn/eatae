// Payment Webhook Handler (Spike A - P0-WP03)
// Proves path-style routing (/functions/v1/payment-webhook/<provider>) and raw-body access.
// NEVER logs raw payload content; only provider, length, and SHA-256 hash.

import { buildCorsHeaders } from "../_shared/cors.ts";

export const SPIKE_VERSION = "spike-a-v1";

/**
 * Extracts provider from path or query parameter.
 * Example path: /functions/v1/payment-webhook/paddle -> 'paddle'
 * Example query: /functions/v1/payment-webhook?provider=paddle -> 'paddle'
 */
export function extractProvider(reqUrl: string): {
  provider: string;
  source: "path" | "query" | "none";
  pathname: string;
} {
  const url = new URL(reqUrl);
  const segments = url.pathname.split("/").filter(Boolean);
  const fnIdx = segments.indexOf("payment-webhook");

  let pathProvider: string | null = null;
  if (fnIdx !== -1 && segments.length > fnIdx + 1) {
    pathProvider = segments[fnIdx + 1];
  }

  const queryProvider = url.searchParams.get("provider");

  if (pathProvider) {
    return { provider: pathProvider.toLowerCase(), source: "path", pathname: url.pathname };
  }
  if (queryProvider) {
    return { provider: queryProvider.toLowerCase(), source: "query", pathname: url.pathname };
  }
  return { provider: "unknown", source: "none", pathname: url.pathname };
}

/**
 * Compute SHA-256 hex digest of raw body bytes.
 */
export async function computeSha256(bytes: Uint8Array): Promise<string> {
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes as unknown as BufferSource);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Main request handler for payment-webhook.
 */
export async function handleWebhookRequest(req: Request): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const { provider, source, pathname } = extractProvider(req.url);

  // Health check / GET probe
  if (req.method === "GET") {
    return new Response(
      JSON.stringify({
        status: "ok",
        version: SPIKE_VERSION,
        provider,
        source,
        pathname,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const rawBodyBytes = new Uint8Array(await req.arrayBuffer());
    const bodySha256 = await computeSha256(rawBodyBytes);

    // Operational log: logs ONLY provider, source, length, sha256 (never payload content)
    console.log(
      JSON.stringify({
        tag: "SPIKE_A_WEBHOOK_PROBE",
        version: SPIKE_VERSION,
        provider,
        source,
        pathname,
        bodyLength: rawBodyBytes.length,
        bodySha256,
        receivedAt: new Date().toISOString(),
      })
    );

    return new Response(
      JSON.stringify({
        ok: true,
        version: SPIKE_VERSION,
        provider,
        source,
        pathname,
        bodyLength: rawBodyBytes.length,
        bodySha256,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        tag: "SPIKE_A_WEBHOOK_ERROR",
        version: SPIKE_VERSION,
        error: error instanceof Error ? error.message : String(error),
      })
    );
    return new Response(JSON.stringify({ error: "Internal server error reading body" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}
