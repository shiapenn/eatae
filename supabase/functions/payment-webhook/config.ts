/** ## Modification Guide: environment configuration and feature gating for unified payment-webhook. */

export interface WebhookConfig {
  enabledRoutes: Set<string>;
  sandboxUserIds: Set<string>;
  stripeWebhookSecretSandbox?: string;
  stripeWebhookSecretLive?: string;
  stripeSecretKeySandbox?: string;
  stripeSecretKeyLive?: string;
  paddleWebhookSecretSandbox?: string;
  paddleWebhookSecretLive?: string;
  paddleApiKeySandbox?: string;
  paddleApiKeyLive?: string;
  supabaseUrl?: string;
  supabaseSecretKey?: string;
  supabaseServiceRoleKey?: string;
}

export function parseEnabledRoutes(raw?: string | null): Set<string> {
  if (!raw || typeof raw !== "string") {
    return new Set<string>();
  }
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length > 0)
  );
}

export function parseAllowlistedUserIds(raw?: string | null): Set<string> {
  if (!raw || typeof raw !== "string") {
    return new Set<string>();
  }
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length > 0)
  );
}

export function isRouteEnabled(
  enabledRoutes: Set<string>,
  provider: string,
  environment: "live" | "sandbox"
): boolean {
  const key = `${provider.toLowerCase()}:${environment.toLowerCase()}`;
  return enabledRoutes.has(key);
}

export function isSandboxUserAllowlisted(
  sandboxUserIds: Set<string>,
  userId: string | null | undefined
): boolean {
  if (!userId) return false;
  return sandboxUserIds.has(userId.trim().toLowerCase());
}

function trimSecretEnv(raw?: string | null): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function loadConfigFromEnv(getEnv = (k: string) => Deno.env.get(k)): WebhookConfig {
  return {
    enabledRoutes: parseEnabledRoutes(getEnv("ENABLED_PAYMENT_ROUTES")),
    sandboxUserIds: parseAllowlistedUserIds(getEnv("PAYMENT_SANDBOX_USER_IDS")),
    stripeWebhookSecretSandbox: trimSecretEnv(getEnv("STRIPE_WEBHOOK_SECRET_SANDBOX")),
    stripeWebhookSecretLive: trimSecretEnv(getEnv("STRIPE_WEBHOOK_SECRET_LIVE")),
    stripeSecretKeySandbox: trimSecretEnv(getEnv("STRIPE_SECRET_KEY_SANDBOX")),
    stripeSecretKeyLive: trimSecretEnv(getEnv("STRIPE_SECRET_KEY_LIVE")),
    paddleWebhookSecretSandbox: trimSecretEnv(getEnv("PADDLE_WEBHOOK_SECRET_SANDBOX")),
    paddleWebhookSecretLive: trimSecretEnv(getEnv("PADDLE_WEBHOOK_SECRET_LIVE")),
    paddleApiKeySandbox: trimSecretEnv(getEnv("PADDLE_API_KEY_SANDBOX")),
    paddleApiKeyLive: trimSecretEnv(getEnv("PADDLE_API_KEY_LIVE")),
    supabaseUrl: trimSecretEnv(getEnv("SUPABASE_URL")),
    supabaseSecretKey: trimSecretEnv(getEnv("SUPABASE_SECRET_KEY")),
    supabaseServiceRoleKey: trimSecretEnv(getEnv("SUPABASE_SERVICE_ROLE_KEY")),
  };
}

export function resolveWebhookSupabaseServiceKey(config: WebhookConfig): string {
  return (
    trimSecretEnv(config.supabaseSecretKey) ?? trimSecretEnv(config.supabaseServiceRoleKey) ?? ""
  );
}
