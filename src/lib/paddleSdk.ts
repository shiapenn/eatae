/** ## Modification Guide: Single-promise dynamic loader for Paddle.js v2 (loaded only on /checkout/paddle; index.html untouched). */
import { PADDLE_JS_SCRIPT_URL } from "@/config/paddle";

export interface PaddleCheckoutEvent {
  name?: string;
  type?: string;
  code?: string;
  detail?: string;
  error?: {
    code?: string;
    type?: string;
  };
  data?: {
    transaction_id?: string;
    code?: string;
    [key: string]: unknown;
  };
}

/** Extract a sanitized alphanumeric/underscore/dot error code from a Paddle.js event (never logs PII). */
export function extractSanitizedPaddleErrorCode(
  event: PaddleCheckoutEvent | null | undefined
): string {
  const raw =
    (typeof event?.code === "string" && event.code) ||
    (typeof event?.error?.code === "string" && event.error.code) ||
    (typeof event?.data?.code === "string" && event.data.code) ||
    (typeof event?.name === "string" && event.name) ||
    "checkout_error";
  const cleaned = raw.replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 64);
  return cleaned || "checkout_error";
}

export interface PaddleGlobal {
  Environment?: {
    set: (env: "sandbox" | "production") => void;
  };
  Initialize: (options: {
    token: string;
    eventCallback?: (event: PaddleCheckoutEvent) => void;
  }) => void;
  Checkout: {
    open: (options: { transactionId: string }) => void;
    close?: () => void;
  };
}

declare global {
  interface Window {
    Paddle?: PaddleGlobal;
  }
}

export const PADDLE_AUTO_OPEN_FALLBACK_MS = 1500;

let loadPromise: Promise<PaddleGlobal> | null = null;
let initialized = false;
let activeEventListener: ((event: PaddleCheckoutEvent) => void) | null = null;

export function ensurePaddleInitialized(
  paddle: PaddleGlobal,
  options: {
    environment: "sandbox" | "production";
    token: string;
  },
  onEvent: (event: PaddleCheckoutEvent) => void
): () => void {
  activeEventListener = onEvent;
  if (!initialized) {
    if (options.environment === "sandbox") {
      paddle.Environment?.set("sandbox");
    }
    paddle.Initialize({
      token: options.token,
      eventCallback: (event) => {
        activeEventListener?.(event);
      },
    });
    initialized = true;
  }
  return () => {
    if (activeEventListener === onEvent) {
      activeEventListener = null;
    }
  };
}

export function loadPaddleSdk(): Promise<PaddleGlobal> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new Error("Paddle.js requires a browser environment"));
  }
  if (window.Paddle) {
    return Promise.resolve(window.Paddle);
  }
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise<PaddleGlobal>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${PADDLE_JS_SCRIPT_URL}"]`
    );
    const script = existing ?? document.createElement("script");

    const handleLoad = () => {
      if (window.Paddle) {
        resolve(window.Paddle);
      } else {
        loadPromise = null;
        reject(new Error("Paddle.js loaded without exposing window.Paddle"));
      }
    };

    const handleError = () => {
      loadPromise = null;
      reject(new Error("Failed to load Paddle.js"));
    };

    script.addEventListener("load", handleLoad, { once: true });
    script.addEventListener("error", handleError, { once: true });

    if (!existing) {
      script.src = PADDLE_JS_SCRIPT_URL;
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return loadPromise;
}

const PADDLE_TXN_ID_RE = /^txn_[A-Za-z0-9]+$/;

export function isValidPaddleTransactionId(value: string | null): value is string {
  return typeof value === "string" && PADDLE_TXN_ID_RE.test(value.trim());
}

export function buildPaddleReturnUrl(transactionId: string, paymentId?: string | null): string {
  const params = new URLSearchParams();
  params.set("session_id", transactionId);
  if (paymentId && paymentId.trim().length > 0) {
    params.set("payment_id", paymentId.trim());
  }
  return `/checkout/return?${params.toString()}`;
}

export function resetPaddleSdkLoaderForTests(): void {
  loadPromise = null;
  initialized = false;
  activeEventListener = null;
}
