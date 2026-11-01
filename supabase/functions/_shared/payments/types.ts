/**
 * Payment provider abstraction types (Phase 4).
 * Runtime-independent interface for checkout creation, webhook normalization, and refunds.
 */

export type CheckoutKind = "menu_pass" | "subscription";

export interface CreateCheckoutOptions {
  userId: string;
  email: string;
  kind: CheckoutKind;
  menuId?: string;
  amountCents?: number;
  currency?: string;
  description?: string;
  priceId?: string;
  metadata?: Record<string, string>;
  successUrl: string;
  cancelUrl: string;
  customerId?: string;
}

export interface CheckoutResult {
  sessionId: string;
  url: string | null;
}

export type NormalizedEventType =
  | "checkout.completed"
  | "checkout.failed"
  | "charge.refunded"
  | "charge.disputed"
  | "subscription.updated"
  | "subscription.deleted"
  | "unknown";

export interface NormalizedWebhookEvent {
  id: string; // provider event ID (e.g. evt_...)
  type: NormalizedEventType;
  rawType: string;
  data: {
    sessionId?: string;
    paymentRef?: string; // e.g. payment_intent
    amountCents?: number;
    currency?: string;
    customerId?: string;
    subscriptionId?: string;
    subscriptionStatus?: string;
    subscriptionTier?: string;
    billingCycle?: string;
    currentPeriodEnd?: string | null;
    /** Subscription events only: Stripe cancellation fields (undefined for other events). */
    cancelAtPeriodEnd?: boolean;
    cancelAt?: string | null;
    canceledAt?: string | null;
    /** Subscription start (Stripe start_date) and the current period, read from the
     * subscription or its first item; used only to record the refund-guarantee start. */
    subscriptionStartedAt?: string | null;
    periodStart?: string | null;
    periodEnd?: string | null;
    metadata?: Record<string, string>;
    paymentStatus?: string;
    refundId?: string;
    refundReason?: string;
    /** charge.* events only: the charge, its cumulative refunded amount and invoice. */
    chargeId?: string;
    chargeAmountCents?: number;
    amountRefundedCents?: number;
    invoiceId?: string | null;
    receiptUrl?: string | null;
    chargeCreatedAt?: string | null;
    /** Latest refund time (newest refund on the charge, else the event time). */
    refundedAt?: string | null;
  };
}

export interface PaymentProvider {
  name: string;
  createCheckout(options: CreateCheckoutOptions): Promise<CheckoutResult>;
  parseWebhook(
    payload: string,
    signature: string,
    secret: string,
    cryptoProvider?: unknown
  ): Promise<NormalizedWebhookEvent>;
  refund?(paymentRef: string, reason?: string): Promise<{ refundId: string }>;
}
