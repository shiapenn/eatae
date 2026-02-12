/**
 * ## Modification Guide
 * - **Change thresholds**: Update ANONYMOUS_RATE_LIMIT_MAX / AUTHENTICATED_RATE_LIMIT_MAX.
 * - **Change window**: Update RATE_LIMIT_WINDOW_MS.
 * - **Swap to Redis/KV**: Replace the in-memory Maps with an external store;
 *   keep the same `checkRateLimit` return shape.
 */

import type { RateLimitEntry } from "./types.ts";

// ─── Configuration ───────────────────────────────────────────────
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

/** Anonymous users: 3 requests per window per IP */
export const ANONYMOUS_RATE_LIMIT_MAX = 3;

/** Authenticated users: 8 requests per window per user */
export const AUTHENTICATED_RATE_LIMIT_MAX = 8;

// ─── In-memory stores ────────────────────────────────────────────
const ipRateLimitMap = new Map<string, RateLimitEntry>();
const userRateLimitMap = new Map<string, RateLimitEntry>();

// ─── Helpers ─────────────────────────────────────────────────────

function cleanupMap(map: Map<string, RateLimitEntry>) {
  const now = Date.now();
  for (const [key, entry] of map.entries()) {
    if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
      map.delete(key);
    }
  }
}

function check(
  key: string,
  map: Map<string, RateLimitEntry>,
  maxRequests: number,
): { allowed: boolean; remaining: number; resetIn: number } {
  const now = Date.now();
  const entry = map.get(key);

  // Probabilistic cleanup (~1 % of requests)
  if (Math.random() < 0.01) cleanupMap(map);

  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    map.set(key, { count: 1, windowStart: now });
    return { allowed: true, remaining: maxRequests - 1, resetIn: RATE_LIMIT_WINDOW_MS };
  }

  if (entry.count >= maxRequests) {
    const resetIn = RATE_LIMIT_WINDOW_MS - (now - entry.windowStart);
    return { allowed: false, remaining: 0, resetIn };
  }

  entry.count++;
  return {
    allowed: true,
    remaining: maxRequests - entry.count,
    resetIn: RATE_LIMIT_WINDOW_MS - (now - entry.windowStart),
  };
}

// ─── Public API ──────────────────────────────────────────────────

export function checkAnonymousLimit(ip: string) {
  return check(ip, ipRateLimitMap, ANONYMOUS_RATE_LIMIT_MAX);
}

export function checkAuthenticatedLimit(userId: string) {
  return check(userId, userRateLimitMap, AUTHENTICATED_RATE_LIMIT_MAX);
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
