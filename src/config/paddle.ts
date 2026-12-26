/**
 * ## Modification Guide: Public Paddle.js client-side configuration (sandbox-by-default; R10).
 *
 * Environment gating:
 *   - Fails closed to `"sandbox"` unless `VITE_PADDLE_ENV` is explicitly set to `"production"`.
 *   - Local, CI, and staging builds leave `VITE_PADDLE_ENV` unset (or `"sandbox"`), ensuring
 *     Paddle.js initializes in sandbox mode and `get_public_catalog({ p_livemode })` requests
 *     sandbox catalog prices (`false`).
 *   - At production cutover (WP8), set `VITE_PADDLE_ENV=production` in the production hosting
 *     build environment (never in preview/staging) so `PADDLE_CLIENT_ENV`, `PADDLE_LIVEMODE`,
 *     and `PADDLE_CLIENT_TOKEN` switch atomically together via `resolvePaddleClientConfig`.
 */

export type PaddleClientEnvironment = "sandbox" | "production";

function readVitePaddleEnv(): string | undefined {
  // Direct `import.meta.env.VITE_PADDLE_ENV` property access is required so Vite 8
  // statically substitutes the value at build time, while keeping Node/tsx scripts safe.
  return typeof import.meta !== "undefined" && import.meta.env
    ? import.meta.env.VITE_PADDLE_ENV
    : undefined;
}

/**
 * Resolves the active Paddle client environment from an optional build env value.
 * Fails closed to `"sandbox"` unless explicitly set to `"production"`.
 */
export function resolvePaddleClientEnvironment(rawEnv: unknown): PaddleClientEnvironment {
  if (typeof rawEnv === "string" && rawEnv.trim().toLowerCase() === "production") {
    return "production";
  }
  return "sandbox";
}

/** Single environment switch for Paddle client config and public catalog livemode. */
export const PADDLE_CLIENT_ENV: PaddleClientEnvironment =
  resolvePaddleClientEnvironment(readVitePaddleEnv());

export const PADDLE_SANDBOX_CLIENT_TOKEN = "test_d521f0a5f8d0fb520e4eab17465";

/** Public Paddle Live client-side token (safe to commit). */
export const PADDLE_LIVE_CLIENT_TOKEN = "live_9d0e3faef99297d6f398ff330b5";

export interface PaddleClientConfig {
  environment: PaddleClientEnvironment;
  livemode: boolean;
  token: string;
}

export function resolvePaddleClientConfig(
  environment: PaddleClientEnvironment,
  tokens: { sandbox: string; production: string } = {
    sandbox: PADDLE_SANDBOX_CLIENT_TOKEN,
    production: PADDLE_LIVE_CLIENT_TOKEN,
  }
): PaddleClientConfig {
  const livemode = environment === "production";
  const token = livemode ? tokens.production.trim() : tokens.sandbox.trim();
  if (!token) {
    throw new Error(`Missing Paddle client token for environment '${environment}'.`);
  }
  if (livemode && token.includes("REPLACE_WITH_")) {
    throw new Error(
      "PADDLE_LIVE_CLIENT_TOKEN placeholder must be replaced with the real public Paddle Live client token before enabling production."
    );
  }
  if (livemode && !token.startsWith("live_")) {
    throw new Error(
      `Paddle client token disagrees with environment 'production': expected 'live_' prefix.`
    );
  }
  if (!livemode && !token.startsWith("test_")) {
    throw new Error(
      `Paddle client token disagrees with environment 'sandbox': expected 'test_' prefix.`
    );
  }
  return { environment, livemode, token };
}

const ACTIVE_PADDLE_CONFIG = resolvePaddleClientConfig(PADDLE_CLIENT_ENV);

export const PADDLE_LIVEMODE: boolean = ACTIVE_PADDLE_CONFIG.livemode;
export const PADDLE_CLIENT_TOKEN: string = ACTIVE_PADDLE_CONFIG.token;
export const PADDLE_CHECKOUT_PATH = "/checkout/paddle";
export const PADDLE_JS_SCRIPT_URL = "https://cdn.paddle.com/paddle/v2/paddle.js";
