import { useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import type {
  CheckoutBillingCycle,
  CheckoutPresentation,
  CreateCheckoutRequestBody,
  CreateCheckoutResponseBody,
  RouteCheckoutKind,
} from "../../supabase/functions/_shared/payments/checkout-contract";

export type {
  CheckoutBillingCycle,
  CheckoutPresentation,
  CreateCheckoutRequestBody,
  CreateCheckoutResponseBody,
  RouteCheckoutKind,
};

export interface StartCheckoutParams {
  kind: RouteCheckoutKind;
  billingCycle?: CheckoutBillingCycle;
  menuId?: string;
  contextId?: string;
  locale?: "en" | "zh";
  returnUrl?: string;
}

export interface StartCheckoutResult {
  paymentId: string;
  presentation: CheckoutPresentation;
}

import { PADDLE_CHECKOUT_PATH } from "@/config/paddle";

const ALLOWED_CHECKOUT_HOSTS = new Set([
  "checkout.stripe.com",
  "billing.stripe.com",
  "checkout.paddle.com",
  "sandbox-checkout.paddle.com",
  "app.lemonsqueezy.com",
]);

const ALLOWED_PADDLE_CHECKOUT_PAGE_HOSTS = new Set(["eatae.xyz", "www.eatae.xyz"]);

export function isSafeCheckoutRedirectUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_CHECKOUT_HOSTS.has(host) || host.endsWith(".lemonsqueezy.com")) {
      return true;
    }
    if (parsed.pathname === PADDLE_CHECKOUT_PATH) {
      if (ALLOWED_PADDLE_CHECKOUT_PAGE_HOSTS.has(host)) {
        return true;
      }
      if (typeof window !== "undefined" && parsed.origin === window.location.origin) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function normalizeCheckoutPresentation(
  raw: unknown,
  paymentId: string
): CheckoutPresentation | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.type === "redirect" && typeof obj.url === "string" && obj.url) {
    if (!isSafeCheckoutRedirectUrl(obj.url)) return null;
    return { type: "redirect", url: obj.url };
  }
  if (
    obj.type === "overlay" &&
    typeof obj.provider === "string" &&
    typeof obj.sessionId === "string"
  ) {
    return {
      type: "overlay",
      provider: obj.provider,
      sessionId: obj.sessionId,
      clientToken: typeof obj.clientToken === "string" ? obj.clientToken : undefined,
    };
  }
  if (
    obj.type === "qr_code" &&
    typeof obj.qrDataUrl === "string" &&
    typeof obj.expiresAt === "string"
  ) {
    return {
      type: "qr_code",
      qrDataUrl: obj.qrDataUrl,
      expiresAt: obj.expiresAt,
      paymentId: typeof obj.paymentId === "string" && obj.paymentId ? obj.paymentId : paymentId,
    };
  }
  return null;
}

/** Extracts and validates a safe redirect URL from a `{ paymentId, presentation }` response. */
export function resolveCheckoutRedirectUrl(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const obj = data as Record<string, unknown>;
  const resolvedPaymentId =
    typeof obj.paymentId === "string"
      ? obj.paymentId
      : typeof obj.payment_id === "string"
        ? obj.payment_id
        : "";
  const pres = normalizeCheckoutPresentation(obj.presentation, resolvedPaymentId);
  if (pres?.type === "redirect" && isSafeCheckoutRedirectUrl(pres.url)) {
    return pres.url;
  }
  return null;
}

export function useCheckout() {
  const [loading, setLoading] = useState(false);
  const [presentation, setPresentation] = useState<CheckoutPresentation | null>(null);
  const [paymentId, setPaymentId] = useState<string | null>(null);

  const startCheckout = useCallback(
    async (params: StartCheckoutParams): Promise<StartCheckoutResult> => {
      setLoading(true);
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        const body: CreateCheckoutRequestBody = {
          kind: params.kind,
          billingCycle: params.billingCycle,
          menuId: params.menuId,
          contextId: params.contextId,
          locale: params.locale ?? "en",
          returnUrl: params.returnUrl,
        };
        const { data, error } = await supabase.functions.invoke("create-checkout", {
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
          body,
        });
        if (error) throw error;
        const resolvedPaymentId =
          typeof data?.paymentId === "string"
            ? data.paymentId
            : typeof data?.payment_id === "string"
              ? data.payment_id
              : "";
        const pres =
          normalizeCheckoutPresentation(data?.presentation, resolvedPaymentId) ??
          (typeof data?.url === "string" && data.url && isSafeCheckoutRedirectUrl(data.url)
            ? ({ type: "redirect", url: data.url } as const)
            : null);
        if (!pres) {
          throw new Error("missing_checkout_presentation");
        }
        setPaymentId(resolvedPaymentId || null);
        setPresentation(pres);
        return { paymentId: resolvedPaymentId, presentation: pres };
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const clearPresentation = useCallback(() => {
    setPresentation(null);
  }, []);

  return { loading, presentation, paymentId, startCheckout, clearPresentation };
}
