/**
 * Email-step account status: client adapter + pure flow decision.
 *
 * ## Modification Guide
 * - Design: `AuthNotice` keys map 1:1 to `t.auth.notices.*` (EN/ZH locale files); the
 *   notice renders through the shared Alert component in AuthEmailNotice.
 * - Logic: `decideEmailStep` is the only place that decides which flow/step follows the
 *   Continue press. Rate limits and outages are fail-safe: stay in the current flow and
 *   continue to the password step with a neutral notice, so the lookup can never block
 *   sign-in or sign-up (the auth service still validates everything itself).
 * - Data: `check-email-status` returns only `{ status, provider? }`; anything else is
 *   treated as unavailable.
 */
import { readServiceFailure } from "@/lib/serviceErrors";

export type EmailStatus = "registered" | "not_registered" | "unconfirmed";
export type EmailProvider = "google" | "other";
export type EmailLookup =
  | { kind: "status"; status: EmailStatus; provider: EmailProvider | null }
  | { kind: "rate_limited" }
  | { kind: "unavailable" };

export type AuthMode = "signin" | "signup";
export type AuthNotice =
  | "accountExists"
  | "noAccount"
  | "unconfirmed"
  | "providerGoogle"
  | "providerOther"
  | "rateLimited"
  | "unavailable"
  | "resendFailed";

type Invoke = (
  name: string,
  options: { body: Record<string, unknown> }
) => Promise<{ data: unknown; error: unknown }>;

export function parseEmailStatus(data: unknown): EmailLookup {
  if (!data || typeof data !== "object" || Array.isArray(data)) return { kind: "unavailable" };
  const body = data as Record<string, unknown>;
  const keys = Object.keys(body).sort().join(",");
  if (keys !== "status" && keys !== "provider,status") return { kind: "unavailable" };
  const { status, provider } = body;
  if (status !== "registered" && status !== "not_registered" && status !== "unconfirmed")
    return { kind: "unavailable" };
  if (
    provider !== undefined &&
    !(status === "registered" && (provider === "google" || provider === "other"))
  )
    return { kind: "unavailable" };
  return { kind: "status", status, provider: (provider as EmailProvider | undefined) ?? null };
}

export async function lookupEmailStatus(email: string, invoke?: Invoke): Promise<EmailLookup> {
  try {
    const call =
      invoke ??
      (async (name: string, options: { body: Record<string, unknown> }) => {
        const { supabase } = await import("@/integrations/supabase/client");
        return supabase.functions.invoke(name, options);
      });
    const { data, error } = await call("check-email-status", { body: { email } });
    if (!error) return parseEmailStatus(data);
    const failure = await readServiceFailure(error, data);
    return failure.kind === "rate_limited" || failure.status === 429
      ? { kind: "rate_limited" }
      : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

export interface EmailStepDecision {
  mode: AuthMode;
  step: "email" | "password";
  notice: AuthNotice | null;
}

export function decideEmailStep(mode: AuthMode, lookup: EmailLookup): EmailStepDecision {
  if (lookup.kind === "rate_limited") return { mode, step: "password", notice: "rateLimited" };
  if (lookup.kind === "unavailable") return { mode, step: "password", notice: "unavailable" };
  if (lookup.status === "unconfirmed") return { mode, step: "email", notice: "unconfirmed" };
  if (lookup.status === "not_registered")
    return mode === "signup"
      ? { mode, step: "password", notice: null }
      : { mode: "signup", step: "email", notice: "noAccount" };
  if (lookup.provider)
    return {
      mode: "signin",
      step: "email",
      notice: lookup.provider === "google" ? "providerGoogle" : "providerOther",
    };
  return mode === "signin"
    ? { mode, step: "password", notice: null }
    : { mode: "signin", step: "email", notice: "accountExists" };
}
