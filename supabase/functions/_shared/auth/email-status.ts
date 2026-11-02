/**
 * Account-status lookup for the sign-in/sign-up email step.
 *
 * ## Modification Guide
 * - Design: success bodies are exactly `{ status }` or `{ status, provider }`; clients map
 *   them to localized notices. Non-status bodies carry only a stable `code` (+ version/reference).
 * - Logic: three independent atomic counters (hashed email, global ceiling, hashed IP as a
 *   best-effort extra key — forwarding headers are untrusted) run before the database lookup;
 *   every post-validation response is padded to a minimum duration with jitter so timing
 *   does not reveal the outcome. Emails are only ever logged as a hash prefix.
 * - Data: the service-only `auth_email_status` RPC (SECURITY DEFINER, fixed search_path).
 *   Runtime-independent: inject the RPC client, clock, sleep and logger for tests.
 */
import { buildCorsHeaders, isAllowedOrigin } from "../cors.ts";
import { failureReference } from "../failure.ts";
import { billingClientIp } from "../payments/billing-ip.ts";

export const EMAIL_STATUS_VERSION = "phase10-v9";
export const EMAIL_STATUS_LIMITS = {
  windowSeconds: 600,
  email: 8,
  ip: 40,
  global: 2000,
} as const;
export const EMAIL_STATUS_MIN_MS = 350;
export const EMAIL_STATUS_JITTER_MS = 100;

export type EmailStatus = "registered" | "not_registered" | "unconfirmed";
export type EmailProvider = "google" | "other";

export interface EmailStatusDeps {
  rpc: (
    name: "check_rate_limit" | "auth_email_status",
    args: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: unknown }>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  log?: (line: string) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STATUSES = new Set<EmailStatus>(["registered", "not_registered", "unconfirmed"]);

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  return email.length >= 5 && email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const emailHash = (email: string) => sha256(`eatae:email-status:v1:${email}`);

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export async function handleEmailStatus(req: Request, deps: EmailStatusDeps): Promise<Response> {
  const now = deps.now ?? (() => Date.now());
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = deps.random ?? Math.random;
  const log =
    deps.log ??
    ((line: string) => console.log(`[CHECK-EMAIL-STATUS v=${EMAIL_STATUS_VERSION}] ${line}`));
  const cors = buildCorsHeaders(req);
  const version = EMAIL_STATUS_VERSION;

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const origin = req.headers.get("Origin") ?? "";
  if (!isAllowedOrigin(origin)) return json({ code: "origin_not_allowed", version }, 403, cors);
  if (req.method !== "POST") return json({ code: "method_not_allowed", version }, 405, cors);

  let raw: unknown = null;
  try {
    raw = ((await req.json()) as { email?: unknown } | null)?.email;
  } catch {
    raw = null;
  }
  const email = normalizeEmail(raw);
  if (!email) return json({ code: "invalid_email", version }, 400, cors);

  const started = now();
  const pad = async (response: Response) => {
    const target = started + EMAIL_STATUS_MIN_MS + Math.floor(random() * EMAIL_STATUS_JITTER_MS);
    const wait = target - now();
    if (wait > 0) await sleep(wait);
    return response;
  };

  const hash = await emailHash(email);
  const tag = hash.slice(0, 10);
  const ip = billingClientIp(req);
  const L = EMAIL_STATUS_LIMITS;
  const keys: Array<[string, number]> = [
    ["email-status:global", L.global],
    [`email-status:email:${hash}`, L.email],
  ];
  if (ip) keys.push([`email-status:ip:${await sha256(`eatae:ip:${ip}`)}`, L.ip]);

  try {
    const allowed = await Promise.all(
      keys.map(async ([key, max]) => {
        const { data, error } = await deps.rpc("check_rate_limit", {
          p_key: key,
          p_window_seconds: L.windowSeconds,
          p_max_count: max,
        });
        const row = Array.isArray(data) ? (data[0] as { allowed?: unknown }) : null;
        if (error || typeof row?.allowed !== "boolean") throw new Error("limiter_unavailable");
        return row.allowed;
      })
    );
    if (!allowed.every(Boolean)) {
      log(`rate_limited email=${tag}`);
      const retryAfter = Math.max(
        1,
        L.windowSeconds - (Math.floor(now() / 1000) % L.windowSeconds)
      );
      return pad(
        json({ code: "rate_limit_exceeded", version }, 429, {
          ...cors,
          "Retry-After": String(retryAfter),
        })
      );
    }

    const { data, error } = await deps.rpc("auth_email_status", { p_email: email });
    const row = Array.isArray(data) ? (data[0] as { status?: unknown; provider?: unknown }) : null;
    if (error || !row || !STATUSES.has(row.status as EmailStatus))
      throw new Error("status_lookup_failed");
    const status = row.status as EmailStatus;
    const provider: EmailProvider | null =
      status === "registered" && (row.provider === "google" || row.provider === "other")
        ? row.provider
        : null;
    log(`ok email=${tag}`);
    return pad(json(provider ? { status, provider } : { status }, 200, cors));
  } catch (error) {
    const reference = failureReference("check_email_status_failed", error, { version });
    return pad(json({ code: "email_status_unavailable", reference, version }, 503, cors));
  }
}
