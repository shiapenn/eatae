/**
 * ## Modification Guide
 * Design: clients translate stable codes; never display provider messages.
 * Logic: the existing atomic service-only RPC enforces independent endpoint/user/IP windows.
 * Data: injected RPC and gateway IP keep this module runtime-independent and testable.
 */
import { failureReference } from "../failure.ts";

export type BillingEndpoint = "create-checkout" | "verify-menu-purchase";
export const BILLING_RATE_LIMITS = {
  "create-checkout": { windowSeconds: 600, user: 30, ip: 300 },
  "verify-menu-purchase": { windowSeconds: 600, user: 60, ip: 600 },
} as const;

interface RateLimitClient {
  rpc: (
    name: "check_rate_limit",
    args: { p_key: string; p_window_seconds: number; p_max_count: number }
  ) => PromiseLike<{ data: unknown; error: unknown }>;
}

export async function checkStripeRateLimit(
  client: RateLimitClient,
  endpoint: BillingEndpoint,
  userId: string,
  ip: string | null,
  now = Date.now()
): Promise<{ allowed: boolean; retryAfter: number }> {
  const policy = BILLING_RATE_LIMITS[endpoint];
  const keys: Array<[string, number]> = [[`billing:${endpoint}:user:${userId}`, policy.user]];
  if (ip) {
    // Never store/log raw IPs in the limiter; normalize at the gateway adapter boundary.
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join(
      ""
    );
    keys.push([`billing:${endpoint}:ip:${hash}`, policy.ip]);
  }
  const results = await Promise.all(
    keys.map(async ([key, max]) => {
      const { data, error } = await client.rpc("check_rate_limit", {
        p_key: key,
        p_window_seconds: policy.windowSeconds,
        p_max_count: max,
      });
      const row = Array.isArray(data) ? data[0] : null;
      if (error || typeof row?.allowed !== "boolean")
        throw new Error("billing_limiter_unavailable");
      return row.allowed;
    })
  );
  return {
    allowed: results.every(Boolean),
    retryAfter: Math.max(1, policy.windowSeconds - (Math.floor(now / 1000) % policy.windowSeconds)),
  };
}

export function billingUnavailable(
  endpoint: string,
  error: unknown,
  version: string,
  headers: Record<string, string>
): Response {
  const reference = failureReference(`${endpoint}_failed`, error, { version });
  return new Response(
    JSON.stringify({
      error: "billing_unavailable",
      code: "billing_unavailable",
      message: "Billing is temporarily unavailable. Please try again in a moment.",
      reference,
      version,
    }),
    { status: 500, headers: { ...headers, "Content-Type": "application/json" } }
  );
}

export function billingRateLimited(
  retryAfter: number,
  version: string,
  headers: Record<string, string>
): Response {
  return new Response(
    JSON.stringify({
      error: "rate_limit_exceeded",
      code: "rate_limit_exceeded",
      message: "Too many billing requests. Please wait a few minutes and try again.",
      version,
    }),
    {
      status: 429,
      headers: {
        ...headers,
        "Content-Type": "application/json",
        "Retry-After": String(retryAfter),
      },
    }
  );
}
