/**
 * rate-limiter.ts
 *
 * ## Modification Guide
 * - **Change thresholds**: Update ANONYMOUS_RATE_LIMIT_MAX / AUTHENTICATED_RATE_LIMIT_MAX.
 * - **Change window**: Update RATE_LIMIT_WINDOW_SECONDS.
 * - **Storage**: Counters live in `public.rate_limit_windows` and are bumped via
 *   the `check_rate_limit` SECURITY DEFINER function. This makes limits global
 *   across Deno isolates (the previous in-memory Map was per-isolate).
 * - **Failure mode**: On RPC error we **fail open** (return allowed=true) and log,
 *   so a transient DB issue cannot lock all users out. Tighten if abuse warrants.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";

// ─── Configuration ───────────────────────────────────────────────
const RATE_LIMIT_WINDOW_SECONDS = 10 * 60; // 10 minutes
const RATE_LIMIT_WINDOW_MS = RATE_LIMIT_WINDOW_SECONDS * 1000;

/** Anonymous users: 3 requests per window per IP */
export const ANONYMOUS_RATE_LIMIT_MAX = 3;

/** Authenticated users: 8 requests per window per user */
export const AUTHENTICATED_RATE_LIMIT_MAX = 8;

// ─── Supabase service-role client (lazy) ─────────────────────────
let serviceClient: ReturnType<typeof createClient> | null = null;
function getServiceClient() {
  if (serviceClient) return serviceClient;
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  serviceClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return serviceClient;
}

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetIn: number;
}

async function check(
  key: string,
  maxRequests: number,
): Promise<RateLimitResult> {
  const client = getServiceClient();
  if (!client) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "rate_limit_no_service_client",
        timestamp: new Date().toISOString(),
      }),
    );
    return { allowed: true, remaining: maxRequests, resetIn: RATE_LIMIT_WINDOW_MS };
  }

  const { data, error } = await client.rpc("check_rate_limit", {
    p_key: key,
    p_window_seconds: RATE_LIMIT_WINDOW_SECONDS,
    p_max_count: maxRequests,
  });

  if (error || !data) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "rate_limit_rpc_error",
        message: error?.message ?? "no data returned",
        timestamp: new Date().toISOString(),
      }),
    );
    // Fail open
    return { allowed: true, remaining: maxRequests, resetIn: RATE_LIMIT_WINDOW_MS };
  }

  const row = Array.isArray(data) ? data[0] : data;
  const currentCount = Number(row?.current_count ?? 0);
  const allowed = Boolean(row?.allowed);
  const windowStartIso = row?.window_start as string | undefined;

  let resetIn = RATE_LIMIT_WINDOW_MS;
  if (windowStartIso) {
    const windowStartMs = new Date(windowStartIso).getTime();
    resetIn = Math.max(0, windowStartMs + RATE_LIMIT_WINDOW_MS - Date.now());
  }

  return {
    allowed,
    remaining: Math.max(0, maxRequests - currentCount),
    resetIn,
  };
}

// ─── Public API (signatures preserved) ───────────────────────────

export function checkAnonymousLimit(ip: string): Promise<RateLimitResult> {
  return check(`anon:${ip}`, ANONYMOUS_RATE_LIMIT_MAX);
}

export function checkAuthenticatedLimit(userId: string): Promise<RateLimitResult> {
  return check(`user:${userId}`, AUTHENTICATED_RATE_LIMIT_MAX);
}

/** Extract client IP from standard proxy headers. */
export function getClientIP(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();

  const realIP = req.headers.get("x-real-ip");
  if (realIP) return realIP.trim();

  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();

  return "unknown";
}
