/** ## Modification Guide: runtime-independent payment types, event schemas, provider capabilities, and lifecycle states. */
// PROVISIONAL, not frozen until P1-WP06 freeze

export type PaymentProvider = "stripe" | "paddle";

export const SUPPORTED_PAYMENT_PROVIDERS: readonly PaymentProvider[] = [
  "stripe",
  "paddle",
] as const;

export type Capability = "checkout" | "webhook" | "refund" | "manage" | "reconcile";

export type SubscriptionStatus =
  "active" | "trialing" | "past_due" | "paused" | "canceled" | "expired";

export const ALLOWED_SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = [
  "active",
  "trialing",
  "past_due",
  "paused",
  "canceled",
  "expired",
] as const;

/**
 * Event types explicitly handled by database branches in public.apply_payment_event:
 * - checkout.completed (drizzle/migrations/0038_payment_core_functions.sql:215)
 * - checkout.failed, checkout.expired (0038:275)
 * - payment.succeeded (0038:284)
 * - subscription.created, subscription.updated (0038:304)
 * - subscription.canceled (0038:370)
 * - payment.refunded (0038:387)
 * - payment.disputed (0038:456)
 * - payment.dispute_resolved (0038:496)
 * Line 504 handles 'unknown' (sets v_evt.status := 'ignored').
 */
export const DB_HANDLED_EVENT_TYPES = [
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
] as const;

export type DbHandledEventType = (typeof DB_HANDLED_EVENT_TYPES)[number];

export type NormalizedEventType = DbHandledEventType | "unknown";

export const NORMALIZED_EVENT_TYPES: readonly NormalizedEventType[] = [
  ...DB_HANDLED_EVENT_TYPES,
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
  status?: SubscriptionStatus | null;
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

export type CheckoutKind = "menu_pass" | "subscription";

export type Presentation =
  | { type: "redirect"; url: string }
  | { type: "overlay"; token: string; scriptUrl?: string }
  | { type: "qr_code"; content: string; expiresAt: string; pollAfterMs: number };

export interface CheckoutRequest {
  paymentId: string;
  userId: string;
  email: string;
  kind: CheckoutKind;
  providerPriceId: string;
  amountCents: number;
  currency: string;
  providerCustomerId?: string;
  menuId?: string;
  locale: "en" | "zh";
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutCapability {
  createCheckout(
    req: CheckoutRequest
  ): Promise<{ providerSessionId: string; presentation: Presentation }>;
}

export interface WebhookCapability {
  verifyAndNormalize(rawBody: string, headers: Headers): Promise<NormalizedPaymentEvent[]>;
}

export interface ManageCapability {
  cancel(subId: string, mode: "period_end" | "immediately"): Promise<void>;
  resume(subId: string): Promise<void>;
  changePlan(
    subId: string,
    newProviderPriceId: string,
    timing: "now_prorated" | "next_renewal"
  ): Promise<void>;
  managementLinks(
    subId: string,
    customerId: string
  ): Promise<{ updatePaymentUrl?: string; portalUrl?: string; cancelUrl?: string }>;
}

export interface RefundCapability {
  refund(paymentRef: string, amountCents?: number, reason?: string): Promise<{ refundId: string }>;
}

export interface ReconcileCapability {
  getSubscription(subId: string): Promise<NormalizedSubscriptionDetails | null>;
  getPayment(paymentRef: string): Promise<NormalizedPaymentDetails | null>;
}

export interface PaymentAdapter {
  readonly provider: PaymentProvider;
  readonly capabilities: ReadonlySet<Capability>;
  checkout?: CheckoutCapability;
  webhook?: WebhookCapability;
  manage?: ManageCapability;
  refund?: RefundCapability;
  reconcile?: ReconcileCapability;
  /** Reserved for Phase 6 wallets (WeChat Pay, Alipay) requiring provider-specific acknowledgement. */
  ack?(rawEvent: unknown): Promise<Response | Record<string, unknown> | string | void>;
}
