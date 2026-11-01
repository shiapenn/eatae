/**
 * ## Modification Guide
 * Wires the Stripe SDK into RefundStripeDeps (used by stripe-webhook and check-subscription).
 * Charge -> invoice: newer API versions removed charge.invoice, so the invoice is found through
 * Invoice Payments (payment_intent); older payloads still pass charge.invoice directly.
 * Cancel: immediate, prorate=false and invoice_now=false, so it never issues a new invoice or
 * an extra refund. The idempotency key makes repeated cancels for one subscription safe.
 */
import type { BillingConfig } from "./billing-settings.ts";
import { invoiceSubscriptionId, type RefundStripeDeps } from "./subscription-refund.ts";

// deno-lint-ignore no-explicit-any
type StripeSdk = any;

export function stripeRefundDeps(
  stripe: StripeSdk,
  billing: () => Promise<BillingConfig>
): RefundStripeDeps {
  return {
    async findInvoiceForPayment(paymentIntent) {
      const list = await stripe.invoicePayments.list({
        payment: { type: "payment_intent", payment_intent: paymentIntent },
        expand: ["data.invoice"],
        limit: 1,
      });
      const entry = list?.data?.[0];
      if (!entry) return null;
      const invoice =
        typeof entry.invoice === "string"
          ? await stripe.invoices.retrieve(entry.invoice)
          : entry.invoice;
      return {
        invoiceId: invoice?.id ?? null,
        subscriptionId: invoiceSubscriptionId(invoice ?? null),
      };
    },
    retrieveInvoice: (invoiceId) => stripe.invoices.retrieve(invoiceId),
    retrieveSubscription: (id) => stripe.subscriptions.retrieve(id),
    cancelSubscription: (id) =>
      stripe.subscriptions.cancel(
        id,
        { prorate: false, invoice_now: false },
        { idempotencyKey: `eatae-refund-cancel-${id}` }
      ),
    async tierForProduct(productId) {
      try {
        return (await billing()).products.get(productId) ?? null;
      } catch {
        return null;
      }
    },
  };
}
