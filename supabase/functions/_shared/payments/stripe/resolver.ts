/** ## Modification Guide: pure Stripe invoice resolver using fetch to call Stripe's List Invoice Payments API. Never logs API secrets. */
import { ProviderLookupError } from "../core/errors.ts";

export interface StripeInvoiceResolverOptions {
  apiKey: string;
  apiVersion?: string;
  fetchFn?: typeof fetch;
}

export function createStripeInvoiceResolver(
  options: StripeInvoiceResolverOptions
): (paymentIntentId: string) => Promise<string | null> {
  const { apiKey, apiVersion = "2025-12-15.clover", fetchFn = fetch } = options;

  if (!apiKey || typeof apiKey !== "string") {
    throw new Error("Stripe apiKey is required for createStripeInvoiceResolver");
  }

  return async (paymentIntentId: string): Promise<string | null> => {
    if (!paymentIntentId || typeof paymentIntentId !== "string") {
      throw new ProviderLookupError("paymentIntentId is required for invoice lookup");
    }

    const url = new URL("https://api.stripe.com/v1/invoice_payments");
    url.searchParams.set("payment[type]", "payment_intent");
    url.searchParams.set("payment[payment_intent]", paymentIntentId);

    try {
      const response = await fetchFn(url.toString(), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Stripe-Version": apiVersion,
        },
      });

      if (!response.ok) {
        throw new ProviderLookupError(
          `Stripe invoice payment lookup failed with HTTP ${response.status}`,
          paymentIntentId
        );
      }

      const payload = await response.json();
      if (
        payload &&
        Array.isArray(payload.data) &&
        payload.data.length > 0 &&
        payload.data[0].invoice
      ) {
        const inv = payload.data[0].invoice;
        const invoiceId = typeof inv === "string" ? inv : inv.id;
        if (typeof invoiceId === "string" && invoiceId.length > 0) {
          return invoiceId;
        }
      }

      return null;
    } catch (err) {
      if (err instanceof ProviderLookupError) {
        throw err;
      }
      throw new ProviderLookupError(
        `Stripe invoice payment lookup failed: ${err instanceof Error ? err.message : String(err)}`,
        paymentIntentId
      );
    }
  };
}
