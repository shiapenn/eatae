/** ## Modification Guide: Stripe payment adapter implementing WebhookCapability with strict signature verification, event mapping, and contract compliance. */
import type {
  Capability,
  NormalizedPaymentEvent,
  NormalizedPaymentDetails,
  NormalizedSubscriptionDetails,
  NormalizedEventType,
  PaymentAdapter,
  SubscriptionStatus,
  WebhookCapability,
} from "../core/types.ts";
import { SignatureVerificationError, ValidationError } from "../core/errors.ts";
import { validateNormalizedPaymentEvent, validateUuid } from "../core/contract.ts";

function isoFromUnix(value: unknown): string | null {
  if (typeof value === "number" && !isNaN(value)) {
    return new Date(value * 1000).toISOString();
  }
  return null;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function mapStripeSubscriptionStatus(status: unknown): SubscriptionStatus | null {
  if (typeof status !== "string") return null;
  switch (status) {
    case "active":
      return "active";
    case "trialing":
      return "trialing";
    case "past_due":
      return "past_due";
    case "paused":
      return "paused";
    case "canceled":
      return "canceled";
    case "unpaid":
      // Unpaid means delinquent collection ended; mapped to expired (ends entitlement in 0038:364)
      return "expired";
    case "incomplete_expired":
      // Initial checkout timed out; subscription is expired (ends entitlement in 0038:364)
      return "expired";
    case "incomplete":
      // Initial authorization incomplete; returns null (event mapped to unknown)
      return null;
    default:
      return null;
  }
}

export interface StripeAdapterOptions {
  webhookSecret: string;
  toleranceSec?: number;
}

export class StripePaymentAdapter implements PaymentAdapter {
  readonly provider = "stripe" as const;
  readonly capabilities: ReadonlySet<Capability> = new Set<Capability>(["webhook"]);
  readonly webhook: WebhookCapability;
  checkout?: undefined;
  manage?: undefined;
  refund?: undefined;
  reconcile?: undefined;

  constructor(private readonly options: StripeAdapterOptions) {
    if (!options.webhookSecret || typeof options.webhookSecret !== "string") {
      throw new ValidationError("StripePaymentAdapter requires a non-empty webhookSecret string");
    }

    this.webhook = {
      verifyAndNormalize: async (
        rawBody: string,
        headers: Headers
      ): Promise<NormalizedPaymentEvent[]> => {
        return this.verifyAndNormalizeInternal(rawBody, headers);
      },
    };
  }

  private async verifySignature(rawBody: string, headers: Headers): Promise<void> {
    const signatureHeader = headers.get("stripe-signature");
    if (!signatureHeader) {
      throw new SignatureVerificationError("Missing Stripe signature header");
    }

    const parts = signatureHeader.split(",");
    let timestamp: number | null = null;
    const v1Signatures: string[] = [];

    for (const part of parts) {
      const eqIdx = part.indexOf("=");
      if (eqIdx === -1) continue;
      const key = part.slice(0, eqIdx).trim();
      const val = part.slice(eqIdx + 1).trim();
      if (key === "t") {
        const parsed = parseInt(val, 10);
        if (!isNaN(parsed)) timestamp = parsed;
      } else if (key === "v1") {
        v1Signatures.push(val);
      }
    }

    if (timestamp === null || v1Signatures.length === 0) {
      throw new SignatureVerificationError("Invalid Stripe signature header format");
    }

    const tolerance = this.options.toleranceSec ?? 300;
    if (tolerance > 0) {
      const nowSec = Math.floor(Date.now() / 1000);
      if (Math.abs(nowSec - timestamp) > tolerance) {
        throw new SignatureVerificationError("Stripe webhook timestamp outside tolerance window");
      }
    }

    const encoder = new TextEncoder();
    let key: CryptoKey;
    try {
      key = await crypto.subtle.importKey(
        "raw",
        encoder.encode(this.options.webhookSecret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
      );
    } catch {
      throw new SignatureVerificationError("Failed to import Stripe webhook verification key");
    }

    const payloadBytes = encoder.encode(`${timestamp}.${rawBody}`);
    const signedBuffer = await crypto.subtle.sign("HMAC", key, payloadBytes);
    const computedHex = Array.from(new Uint8Array(signedBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    const matched = v1Signatures.some((sig) => timingSafeEqualHex(sig, computedHex));
    if (!matched) {
      throw new SignatureVerificationError("Stripe webhook signature mismatch");
    }
  }

  private async verifyAndNormalizeInternal(
    rawBody: string,
    headers: Headers
  ): Promise<NormalizedPaymentEvent[]> {
    await this.verifySignature(rawBody, headers);

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      throw new ValidationError("Invalid Stripe webhook payload: malformed JSON");
    }

    const eventId = typeof parsed.id === "string" ? parsed.id : "";
    if (!eventId) {
      throw new ValidationError("Missing event id in Stripe webhook payload");
    }

    if (typeof parsed.created !== "number" || isNaN(parsed.created)) {
      throw new ValidationError("Missing created timestamp in Stripe webhook payload");
    }
    const occurredAt = new Date(parsed.created * 1000).toISOString();

    const data = parsed.data as { object?: unknown } | undefined;
    if (!data || typeof data !== "object" || !data.object || typeof data.object !== "object") {
      throw new ValidationError("Missing data.object in Stripe webhook payload");
    }
    const dataObj = data.object as Record<string, unknown>;

    const rawType = typeof parsed.type === "string" ? parsed.type : "";
    const livemode = parsed.livemode === true;

    const metadata = (dataObj.metadata as Record<string, string>) || {};
    const rawUserId =
      (dataObj.client_reference_id as string) || metadata.userId || metadata.user_id || null;
    const userId = rawUserId ? validateUuid(rawUserId, "userId") : null;

    const rawMenuId = metadata.menuId || metadata.menu_id || null;
    const menuId = rawMenuId ? validateUuid(rawMenuId, "payment.menuId") : null;

    const providerCustomerId = typeof dataObj.customer === "string" ? dataObj.customer : null;

    let normalizedType: NormalizedEventType = "unknown";
    let paymentDetails: NormalizedPaymentDetails | null = null;
    let subscriptionDetails: NormalizedSubscriptionDetails | null = null;

    if (rawType === "checkout.session.completed") {
      const paymentStatus =
        typeof dataObj.payment_status === "string" ? dataObj.payment_status : "";
      if (paymentStatus === "paid") {
        normalizedType = "checkout.completed";
        paymentDetails = this.extractCheckoutPayment(dataObj, menuId);
      } else {
        normalizedType = "unknown";
      }
    } else if (rawType === "checkout.session.async_payment_succeeded") {
      normalizedType = "checkout.completed";
      paymentDetails = this.extractCheckoutPayment(dataObj, menuId);
    } else if (
      rawType === "checkout.session.async_payment_failed" ||
      rawType === "checkout.session.expired"
    ) {
      normalizedType =
        rawType === "checkout.session.expired" ? "checkout.expired" : "checkout.failed";
      paymentDetails = {
        providerSessionId: typeof dataObj.id === "string" ? dataObj.id : null,
        providerPaymentRef: (dataObj.payment_intent as string) || (dataObj.id as string) || null,
        menuId,
        amountCents: typeof dataObj.amount_total === "number" ? dataObj.amount_total : null,
        currency: typeof dataObj.currency === "string" ? dataObj.currency.toUpperCase() : null,
      };
    } else if (rawType === "invoice.paid") {
      const billingReason =
        typeof dataObj.billing_reason === "string" ? dataObj.billing_reason : "";
      if (billingReason === "subscription_create") {
        // Initial subscription invoice is fulfilled via checkout.session.completed;
        // mapping to unknown prevents duplicate payment rows in public.payments.
        normalizedType = "unknown";
      } else {
        normalizedType = "payment.succeeded";
        const amountVal = dataObj.amount_paid ?? dataObj.amount_total;
        if (typeof amountVal !== "number") {
          throw new ValidationError("Missing amount in Stripe invoice.paid event");
        }
        if (typeof dataObj.currency !== "string" || !dataObj.currency) {
          throw new ValidationError("Missing currency in Stripe invoice.paid event");
        }
        const invoiceRef = typeof dataObj.id === "string" && dataObj.id ? dataObj.id : null;
        paymentDetails = {
          providerPaymentRef: invoiceRef || this.extractInvoicePaymentRef(dataObj),
          providerSubscriptionId:
            typeof dataObj.subscription === "string" ? dataObj.subscription : null,
          amountCents: amountVal,
          currency: dataObj.currency.toUpperCase(),
          receiptUrl: (dataObj.hosted_invoice_url as string) || null,
        };
      }
    } else if (
      rawType === "invoice.payment_succeeded" ||
      rawType === "payment_intent.succeeded" ||
      rawType === "invoice.payment_failed"
    ) {
      // Intentionally mapped to unknown to prevent double-counting or invalid checkout failure states
      normalizedType = "unknown";
    } else if (
      rawType === "customer.subscription.created" ||
      rawType === "customer.subscription.updated"
    ) {
      const rawStatus = typeof dataObj.status === "string" ? dataObj.status : "";
      const mappedStatus = mapStripeSubscriptionStatus(rawStatus);
      if (rawStatus === "incomplete" || mappedStatus === null) {
        // Initial payment authorization pending or unrecognized subscription status -> unknown
        normalizedType = "unknown";
      } else {
        normalizedType =
          rawType === "customer.subscription.created"
            ? "subscription.created"
            : "subscription.updated";
        subscriptionDetails = this.extractSubscriptionDetails(
          dataObj,
          providerCustomerId,
          mappedStatus
        );
      }
    } else if (rawType === "customer.subscription.deleted") {
      normalizedType = "subscription.canceled";
      subscriptionDetails = {
        providerSubscriptionId: typeof dataObj.id === "string" ? dataObj.id : null,
        providerCustomerId,
        status: "canceled",
        canceledAt: isoFromUnix(dataObj.canceled_at) || occurredAt,
      };
    } else if (rawType === "charge.refunded") {
      normalizedType = "payment.refunded";
      if (typeof dataObj.amount_refunded !== "number") {
        throw new ValidationError("Missing amount_refunded in Stripe charge.refunded event");
      }
      if (typeof dataObj.currency !== "string" || !dataObj.currency) {
        throw new ValidationError("Missing currency in Stripe charge.refunded event");
      }
      const refunds = (
        dataObj.refunds as {
          data?: Array<{ id?: string; reason?: string; created?: number }>;
        } | null
      )?.data;
      const latestRefund = refunds?.length
        ? refunds.reduce((a, b) => ((b.created ?? 0) > (a.created ?? 0) ? b : a))
        : null;

      const invoiceRef =
        typeof dataObj.invoice === "string" && dataObj.invoice
          ? dataObj.invoice
          : dataObj.invoice && typeof dataObj.invoice === "object"
            ? ((dataObj.invoice as { id?: string }).id ?? null)
            : null;
      const chargePaymentIntent =
        typeof dataObj.payment_intent === "string" && dataObj.payment_intent
          ? dataObj.payment_intent
          : null;
      const chargeId = typeof dataObj.id === "string" && dataObj.id ? dataObj.id : null;

      // Unified reference: for subscription charges, invoiceRef (in_...) matches checkout.session.invoice / invoice.id;
      // for one-time charges, chargePaymentIntent (pi_...) matches checkout.session.payment_intent.
      const paymentRef = invoiceRef || chargePaymentIntent || chargeId || null;

      paymentDetails = {
        providerPaymentRef: paymentRef,
        amountCents: dataObj.amount_refunded,
        refundedAmountCents: dataObj.amount_refunded,
        refundId: latestRefund?.id || null,
        reason: latestRefund?.reason || null,
        currency: dataObj.currency.toUpperCase(),
        receiptUrl: typeof dataObj.receipt_url === "string" ? dataObj.receipt_url : null,
      };
    } else if (rawType === "charge.dispute.created") {
      normalizedType = "payment.disputed";
      const amt = typeof dataObj.amount === "number" ? dataObj.amount : null;
      const disputePi =
        typeof dataObj.payment_intent === "string" && dataObj.payment_intent
          ? dataObj.payment_intent
          : null;
      const invoiceRef =
        typeof dataObj.invoice === "string" && dataObj.invoice
          ? dataObj.invoice
          : dataObj.charge && typeof dataObj.charge === "object"
            ? (((dataObj.charge as Record<string, unknown>).invoice as string) ?? null)
            : null;
      const disputeCharge =
        (typeof dataObj.charge === "string" && dataObj.charge) ||
        (typeof dataObj.id === "string" && dataObj.id) ||
        null;
      paymentDetails = {
        providerPaymentRef: disputePi || invoiceRef || disputeCharge || null,
        amountCents: amt,
        currency: typeof dataObj.currency === "string" ? dataObj.currency.toUpperCase() : null,
        reason: typeof dataObj.reason === "string" ? dataObj.reason : null,
      };
    } else if (rawType === "charge.dispute.closed") {
      // Record-only in SQL (drizzle/migrations/0038_payment_core_functions.sql:496)
      normalizedType = "payment.dispute_resolved";
      const amt = typeof dataObj.amount === "number" ? dataObj.amount : null;
      const disputePi =
        typeof dataObj.payment_intent === "string" && dataObj.payment_intent
          ? dataObj.payment_intent
          : null;
      const invoiceRef =
        typeof dataObj.invoice === "string" && dataObj.invoice
          ? dataObj.invoice
          : dataObj.charge && typeof dataObj.charge === "object"
            ? (((dataObj.charge as Record<string, unknown>).invoice as string) ?? null)
            : null;
      const disputeCharge =
        (typeof dataObj.charge === "string" && dataObj.charge) ||
        (typeof dataObj.id === "string" && dataObj.id) ||
        null;
      paymentDetails = {
        providerPaymentRef: disputePi || invoiceRef || disputeCharge || null,
        amountCents: amt,
        currency: typeof dataObj.currency === "string" ? dataObj.currency.toUpperCase() : null,
      };
    } else {
      normalizedType = "unknown";
    }

    const event: NormalizedPaymentEvent = {
      provider: this.provider,
      providerEventId: eventId,
      type: normalizedType,
      livemode,
      occurredAt,
      userId,
      providerCustomerId,
      payment: paymentDetails,
      subscription: subscriptionDetails,
    };

    validateNormalizedPaymentEvent(event);
    return [event];
  }

  private extractCheckoutPayment(
    obj: Record<string, unknown>,
    menuId: string | null
  ): NormalizedPaymentDetails {
    if (typeof obj.amount_total !== "number") {
      throw new ValidationError("Missing amount_total in Stripe checkout session event");
    }
    if (typeof obj.currency !== "string" || !obj.currency) {
      throw new ValidationError("Missing currency in Stripe checkout session event");
    }

    const isSubscriptionMode = obj.mode === "subscription" || typeof obj.subscription === "string";

    let providerPaymentRef: string | null = null;
    if (isSubscriptionMode) {
      // In Stripe subscription mode, session.invoice holds the initial invoice ID (in_...)
      const invoiceRef =
        typeof obj.invoice === "string" && obj.invoice
          ? obj.invoice
          : obj.invoice && typeof obj.invoice === "object"
            ? ((obj.invoice as { id?: string }).id ?? null)
            : null;
      providerPaymentRef =
        invoiceRef || (obj.payment_intent as string) || (obj.id as string) || null;
    } else {
      // In one-time payment mode, session.payment_intent holds the PaymentIntent ID (pi_...)
      providerPaymentRef = (obj.payment_intent as string) || (obj.id as string) || null;
    }

    return {
      providerSessionId: typeof obj.id === "string" ? obj.id : null,
      providerPaymentRef,
      providerSubscriptionId: typeof obj.subscription === "string" ? obj.subscription : null,
      menuId,
      amountCents: obj.amount_total,
      currency: obj.currency.toUpperCase(),
    };
  }

  private extractInvoicePaymentRef(dataObj: Record<string, unknown>): string | null {
    // 1. Basil invoice.payments list (multiple/partial payments model)
    const payments = dataObj.payments as { data?: Array<Record<string, unknown>> } | null;
    if (payments?.data && Array.isArray(payments.data) && payments.data.length > 0) {
      const firstPayment = payments.data[0];
      if (typeof firstPayment.payment_intent === "string" && firstPayment.payment_intent) {
        return firstPayment.payment_intent;
      }
      if (firstPayment.payment && typeof firstPayment.payment === "object") {
        const inner = firstPayment.payment as Record<string, unknown>;
        if (typeof inner.payment_intent === "string" && inner.payment_intent) {
          return inner.payment_intent;
        }
        if (typeof inner.id === "string" && inner.id) {
          return inner.id;
        }
      }
      if (typeof firstPayment.payment === "string" && firstPayment.payment) {
        return firstPayment.payment;
      }
      if (typeof firstPayment.charge === "string" && firstPayment.charge) {
        return firstPayment.charge;
      }
    }

    // 2. Direct payment_intent (string or expanded object, pre-Basil fallback)
    if (typeof dataObj.payment_intent === "string" && dataObj.payment_intent) {
      return dataObj.payment_intent;
    }
    if (dataObj.payment_intent && typeof dataObj.payment_intent === "object") {
      const pi = (dataObj.payment_intent as { id?: string }).id;
      if (typeof pi === "string" && pi) return pi;
    }

    // 3. Direct charge ID fallback
    if (typeof dataObj.charge === "string" && dataObj.charge) {
      return dataObj.charge;
    }

    // 4. Invoice ID fallback
    if (typeof dataObj.id === "string" && dataObj.id) {
      return dataObj.id;
    }

    return null;
  }

  private extractSubscriptionDetails(
    obj: Record<string, unknown>,
    providerCustomerId: string | null,
    statusOverride?: SubscriptionStatus | null
  ): NormalizedSubscriptionDetails {
    const items = (obj.items as { data?: Array<Record<string, unknown>> } | undefined)?.data;
    const firstItem = items?.[0];

    const currentPeriodStart =
      isoFromUnix(firstItem?.current_period_start) || isoFromUnix(obj.current_period_start);
    const currentPeriodEnd =
      isoFromUnix(firstItem?.current_period_end) || isoFromUnix(obj.current_period_end);

    const priceObj = firstItem?.price as Record<string, unknown> | undefined;
    const providerPriceId = typeof priceObj?.id === "string" ? priceObj.id : null;

    return {
      providerSubscriptionId: typeof obj.id === "string" ? obj.id : null,
      providerCustomerId,
      providerPriceId,
      status:
        statusOverride !== undefined ? statusOverride : mapStripeSubscriptionStatus(obj.status),
      currentPeriodStart,
      currentPeriodEnd,
      cancelAtPeriodEnd: obj.cancel_at_period_end === true,
      canceledAt: isoFromUnix(obj.canceled_at),
    };
  }
}
