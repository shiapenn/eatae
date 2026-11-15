import { useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";

export type CheckoutPresentation =
  | { type: "redirect"; url: string }
  | { type: "overlay"; provider: string; sessionId: string; clientToken?: string }
  | { type: "qr_code"; qrDataUrl: string; expiresAt: string; paymentId: string };

export interface StartCheckoutParams {
  kind: "menu_pass" | "home_chef" | "pro_host";
  billingCycle?: "monthly" | "annual";
  menuId?: string;
  locale?: "en" | "zh";
  returnUrl?: string;
}

export interface StartCheckoutResult {
  paymentId: string;
  presentation: CheckoutPresentation;
}

export function normalizeCheckoutPresentation(
  raw: unknown,
  paymentId: string
): CheckoutPresentation | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.type === "redirect" && typeof obj.url === "string" && obj.url) {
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

export function useCheckout() {
  const [loading, setLoading] = useState(false);
  const [presentation, setPresentation] = useState<CheckoutPresentation | null>(null);
  const [paymentId, setPaymentId] = useState<string | null>(null);

  const startCheckout = useCallback(
    async (params: StartCheckoutParams): Promise<StartCheckoutResult> => {
      setLoading(true);
      try {
        const { data, error } = await supabase.functions.invoke("create-checkout", {
          body: {
            kind: params.kind,
            billing_cycle: params.billingCycle,
            menuId: params.menuId,
            locale: params.locale ?? "en",
            returnUrl: params.returnUrl,
          },
        });
        if (error) throw error;
        const resolvedPaymentId = typeof data?.payment_id === "string" ? data.payment_id : "";
        const pres =
          normalizeCheckoutPresentation(data?.presentation, resolvedPaymentId) ??
          (typeof data?.url === "string" && data.url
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
