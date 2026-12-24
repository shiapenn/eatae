/**
 * ## Modification Guide: Shared Supabase environment & R8 key-authorization helper for payment Edge Functions.
 *
 * Supports Supabase's new non-JWT API keys (`SUPABASE_SECRET_KEY` / `sb_secret_*` and
 * `SUPABASE_PUBLISHABLE_KEY` / `sb_publishable_*`) while keeping full fallback compatibility
 * with legacy `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_ANON_KEY` (local CLI and pre-cutover envs).
 *
 * Server-to-server callers (such as pg_cron calling `payment-reconcile`) using new secret keys
 * send them in the `apikey` header rather than `Authorization: Bearer` (R8).
 */

import { constantTimeEqual } from "../constant-time.ts";

export type EnvReader = (key: string) => string | undefined;

export interface SupabaseEnvConfig {
  url: string;
  /** Preferred privileged key: SUPABASE_SECRET_KEY first, then SUPABASE_SERVICE_ROLE_KEY. */
  serviceKey: string;
  /** Preferred public/auth key: SUPABASE_PUBLISHABLE_KEY first, then SUPABASE_ANON_KEY. */
  publishableKey: string;
  /** Trimmed SUPABASE_SECRET_KEY if configured. */
  secretKey?: string;
  /** Trimmed SUPABASE_SERVICE_ROLE_KEY if configured. */
  serviceRoleKey?: string;
  /** All configured privileged keys (deduplicated) for dual-key rotation during cutover. */
  authorizedServiceKeys: string[];
}

function trimEnv(raw?: string | null): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

const INVALID_PAYMENT_LIVEMODE_ERROR =
  'Invalid PAYMENT_LIVEMODE: expected strictly "true" or "false"';

/**
 * Strictly parses `PAYMENT_LIVEMODE` so misconfigured or unset values
 * (e.g. `"live"`, `"sandbox"`, `"1"`, `"0"`, `""`, `undefined`, `null`)
 * fail fast instead of silently falling back to sandbox (`false`).
 */
export function parsePaymentLivemode(raw: string | undefined | null): boolean {
  if (typeof raw !== "string") {
    throw new Error(INVALID_PAYMENT_LIVEMODE_ERROR);
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  throw new Error(INVALID_PAYMENT_LIVEMODE_ERROR);
}

export function resolveSupabaseEnv(
  getEnv: EnvReader = (k: string) => Deno.env.get(k)
): SupabaseEnvConfig {
  const url = trimEnv(getEnv("SUPABASE_URL")) ?? "";
  const secretKey = trimEnv(getEnv("SUPABASE_SECRET_KEY"));
  const serviceRoleKey = trimEnv(getEnv("SUPABASE_SERVICE_ROLE_KEY"));
  const publishableKey =
    trimEnv(getEnv("SUPABASE_PUBLISHABLE_KEY")) ?? trimEnv(getEnv("SUPABASE_ANON_KEY")) ?? "";

  const authorizedServiceKeys: string[] = [];
  if (secretKey) authorizedServiceKeys.push(secretKey);
  if (serviceRoleKey && serviceRoleKey !== secretKey) {
    authorizedServiceKeys.push(serviceRoleKey);
  }

  return {
    url,
    serviceKey: secretKey ?? serviceRoleKey ?? "",
    publishableKey,
    secretKey,
    serviceRoleKey,
    authorizedServiceKeys,
  };
}

export interface ServiceRequestAuthOptions {
  /** Secrets accepted via `Authorization: Bearer <token>`. */
  bearerSecrets?: ReadonlyArray<string | undefined>;
  /** Privileged keys (e.g. `sb_secret_*` / legacy `service_role`) accepted via `apikey` header (R8). */
  apiKeys?: ReadonlyArray<string | undefined>;
}

/**
 * Authorizes an internal/cron Edge Function request using constant-time secret comparison.
 * Accepts either:
 *   - `Authorization: Bearer <secret>` matching any non-empty secret in `bearerSecrets`, OR
 *   - `apikey: <key>` matching any non-empty privileged key in `apiKeys` (never anon/publishable keys).
 */
export async function authorizeServiceRequest(
  req: Request,
  options: ServiceRequestAuthOptions
): Promise<boolean> {
  const authHeader = req.headers.get("Authorization") ?? "";
  if (authHeader.startsWith("Bearer ")) {
    const bearerToken = authHeader.slice("Bearer ".length).trim();
    if (bearerToken) {
      for (const candidate of options.bearerSecrets ?? []) {
        const expected = trimEnv(candidate);
        if (expected && (await constantTimeEqual(bearerToken, expected))) {
          return true;
        }
      }
    }
  }

  const apiKeyHeader = trimEnv(req.headers.get("apikey"));
  if (apiKeyHeader) {
    for (const candidate of options.apiKeys ?? []) {
      const expected = trimEnv(candidate);
      if (expected && (await constantTimeEqual(apiKeyHeader, expected))) {
        return true;
      }
    }
  }

  return false;
}
