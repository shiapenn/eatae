/**
 * ## Modification Guide
 * Policy: shared runtime-independent request/response contract for `create-checkout`
 * used by both `supabase/functions/create-checkout` and `src/hooks/*`.
 * Logic: pure TypeScript types only (no Deno/browser globals).
 */

export type RouteCheckoutKind = "menu_pass" | "subscription.home_chef" | "subscription.pro_host";

export type CheckoutBillingCycle = "monthly" | "annual";

export type CheckoutPresentation =
  | { type: "redirect"; url: string }
  | { type: "overlay"; provider: string; sessionId: string; clientToken?: string }
  | { type: "qr_code"; qrDataUrl: string; expiresAt: string; paymentId: string };

export interface CreateCheckoutRequestBody {
  kind: RouteCheckoutKind;
  billingCycle?: CheckoutBillingCycle;
  menuId?: string;
  contextId?: string;
  locale?: "en" | "zh";
  returnUrl?: string;
}

export interface CreateCheckoutResponseBody {
  paymentId: string;
  provider: string;
  providerSessionId: string;
  presentation: CheckoutPresentation;
  url?: string;
  version: string;
}
