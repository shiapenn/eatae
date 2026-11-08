/** ## Modification Guide: runtime-independent neutral payment core; frozen contract types and provider routing. */
// PROVISIONAL, not frozen until P1-WP06 freeze

export type PaymentProvider = "stripe" | "paddle";

export const SUPPORTED_PAYMENT_PROVIDERS: readonly PaymentProvider[] = [
  "stripe",
  "paddle",
] as const;

export type NormalizedEventType =
  | "checkout.completed"
  | "checkout.failed"
  | "checkout.expired"
  | "payment.succeeded"
  | "subscription.created"
  | "subscription.updated"
  | "subscription.canceled"
  | "payment.refunded"
  | "payment.disputed"
  | "payment.dispute_resolved"
  | "unknown";

export const NORMALIZED_EVENT_TYPES: readonly NormalizedEventType[] = [
  "checkout.completed",
  "checkout.failed",
  "checkout.expired",
  "payment.succeeded",
  "subscription.created",
  "subscription.updated",
  "subscription.canceled",
  "payment.refunded",
  "payment.disputed",
  "payment.dispute_resolved",
  "unknown",
] as const;

export interface NormalizedPaymentDetails {
  providerSessionId?: string | null;
  providerPaymentRef?: string | null;
  providerSubscriptionId?: string | null;
  menuId?: string | null;
  amountCents?: number | null;
  currency?: string | null;
  taxCents?: number | null;
  refundedAmountCents?: number | null;
  refundId?: string | null;
  reason?: string | null;
  receiptUrl?: string | null;
}

export interface NormalizedSubscriptionDetails {
  providerSubscriptionId?: string | null;
  providerCustomerId?: string | null;
  providerPriceId?: string | null;
  status?: string | null;
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean | null;
  canceledAt?: string | null;
}

export interface NormalizedPaymentEvent {
  provider: PaymentProvider;
  providerEventId: string;
  type: NormalizedEventType;
  livemode: boolean;
  occurredAt: string;
  userId?: string | null;
  providerCustomerId?: string | null;
  payment?: NormalizedPaymentDetails | null;
  subscription?: NormalizedSubscriptionDetails | null;
  raw?: unknown;
}

/**
 * 1:1 parameter mapping for the database function:
 * public.ingest_payment_event(p_provider text, p_provider_event_id text, p_livemode boolean, p_raw jsonb, p_normalized jsonb)
 */
export interface IngestPaymentEventParams {
  p_provider: string;
  p_provider_event_id: string;
  p_livemode: boolean;
  p_raw: unknown;
  p_normalized: NormalizedPaymentEvent;
}

export interface CheckoutRouteRequest {
  countryCode?: string | null;
  currency?: string | null;
  productKey: string;
  priceCents: number;
  providerOverride?: PaymentProvider | null;
}

export interface CheckoutRouteDecision {
  provider: PaymentProvider;
  priority: number;
  reason: string;
}

export interface WebhookVerificationResult {
  valid: boolean;
  error?: string;
}

export interface PaymentAdapter {
  readonly provider: PaymentProvider;
  verifyWebhook(
    rawBody: string,
    headers: Headers,
    secret: string
  ): Promise<WebhookVerificationResult>;
  normalizeWebhookEvent(rawBody: string, headers: Headers): Promise<NormalizedPaymentEvent>;
}
