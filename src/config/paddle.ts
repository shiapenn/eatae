/** ## Modification Guide: Public Paddle.js client-side configuration constants (committed; no VITE_ env vars). */

export type PaddleClientEnvironment = "sandbox" | "production";

export const PADDLE_CLIENT_ENV: PaddleClientEnvironment = "sandbox";
export const PADDLE_CLIENT_TOKEN = "test_d521f0a5f8d0fb520e4eab17465";
export const PADDLE_CHECKOUT_PATH = "/checkout/paddle";
export const PADDLE_JS_SCRIPT_URL = "https://cdn.paddle.com/paddle/v2/paddle.js";
