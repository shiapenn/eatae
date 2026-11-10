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
  supabaseUrl?: string;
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

export function loadConfigFromEnv(getEnv = (k: string) => Deno.env.get(k)): WebhookConfig {
  return {
    enabledRoutes: parseEnabledRoutes(getEnv("ENABLED_PAYMENT_ROUTES")),
    sandboxUserIds: parseAllowlistedUserIds(getEnv("PAYMENT_SANDBOX_USER_IDS")),
    stripeWebhookSecretSandbox: getEnv("STRIPE_WEBHOOK_SECRET_SANDBOX") ?? undefined,
    stripeWebhookSecretLive: getEnv("STRIPE_WEBHOOK_SECRET_LIVE") ?? undefined,
    stripeSecretKeySandbox: getEnv("STRIPE_SECRET_KEY_SANDBOX") ?? undefined,
    stripeSecretKeyLive: getEnv("STRIPE_SECRET_KEY_LIVE") ?? undefined,
    paddleWebhookSecretSandbox: getEnv("PADDLE_WEBHOOK_SECRET_SANDBOX") ?? undefined,
    paddleWebhookSecretLive: getEnv("PADDLE_WEBHOOK_SECRET_LIVE") ?? undefined,
    supabaseUrl: getEnv("SUPABASE_URL") ?? undefined,
    supabaseServiceRoleKey: getEnv("SUPABASE_SERVICE_ROLE_KEY") ?? undefined,
  };
}
