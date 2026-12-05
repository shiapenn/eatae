/** ## Modification Guide: the purchase type comes from the server verifier (Stripe checkout mode or purchase record); labels live in the locale files under checkoutReturn. */
/** Purchase type as reported by the server from the checkout (Stripe mode / purchase record). */
export type PurchaseType = "menu_pass" | "subscription";

/** Second success button: Menu Pass -> Purchased Menus; subscription -> Billing. */
export function successSecondaryTarget(type: PurchaseType | null): {
  route: string;
  labelKey: "purchasedMenus" | "billingPurchases";
} {
  return type === "menu_pass"
    ? { route: "/account/purchased-menus", labelKey: "purchasedMenus" }
    : { route: "/account/billing", labelKey: "billingPurchases" };
}

export function readPurchaseType(
  data: { purchaseType?: unknown; kind?: unknown; purchaseId?: unknown; paymentId?: unknown } | null
): PurchaseType | null {
  if (data?.purchaseType === "menu_pass" || data?.purchaseType === "subscription")
    return data.purchaseType as PurchaseType;
  if (data?.kind === "menu_pass" || data?.kind === "subscription") return data.kind as PurchaseType;
  // Older verifier responses: a purchase record is always a one-time Menu Pass.
  return typeof data?.purchaseId === "string" ? "menu_pass" : null;
}

const SAFE_MENU_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export function readMenuId(data: { menuId?: unknown; menu_id?: unknown } | null): string | null {
  const raw = data?.menuId ?? data?.menu_id;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return SAFE_MENU_ID_RE.test(trimmed) ? trimmed : null;
}
