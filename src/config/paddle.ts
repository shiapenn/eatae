/**
 * ## Modification Guide: Public Paddle.js client-side configuration constants (committed; no VITE_ env vars).
 *
 * Go-live switch (P3-WP05 Step 6):
 *   1. Replace `PADDLE_LIVE_CLIENT_TOKEN` with the owner's public live client-side token from
 *      Paddle Live -> Developer Tools -> Authentication -> Client-side tokens.
 *   2. Flip `PADDLE_CLIENT_ENV` from `"sandbox"` to `"production"`.
 *   `PADDLE_LIVEMODE` and `PADDLE_CLIENT_TOKEN` are derived from `PADDLE_CLIENT_ENV` via
 *   `resolvePaddleClientConfig`, so Paddle.js initialization and `get_public_catalog({ p_livemode })`
 *   can never disagree.
 */

export type PaddleClientEnvironment = "sandbox" | "production";

/** Single environment switch for Paddle client config and public catalog livemode. Keep "sandbox" until go-live. */
export const PADDLE_CLIENT_ENV: PaddleClientEnvironment = "sandbox";

export const PADDLE_SANDBOX_CLIENT_TOKEN = "test_d521f0a5f8d0fb520e4eab17465";

/**
 * PLACEHOLDER (P3-WP05 Step 6): Replace with the owner's real public Paddle Live client-side token
 * before flipping `PADDLE_CLIENT_ENV` to `"production"`.
 */
export const PADDLE_LIVE_CLIENT_TOKEN = "REPLACE_WITH_PADDLE_LIVE_CLIENT_TOKEN";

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
  return { environment, livemode, token };
}

const ACTIVE_PADDLE_CONFIG = resolvePaddleClientConfig(PADDLE_CLIENT_ENV);

export const PADDLE_LIVEMODE: boolean = ACTIVE_PADDLE_CONFIG.livemode;
export const PADDLE_CLIENT_TOKEN: string = ACTIVE_PADDLE_CONFIG.token;
export const PADDLE_CHECKOUT_PATH = "/checkout/paddle";
export const PADDLE_JS_SCRIPT_URL = "https://cdn.paddle.com/paddle/v2/paddle.js";
