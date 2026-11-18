/** ## Modification Guide: Stripe payment adapter implementing Webhook, Checkout, Manage, Refund, and Reconcile capabilities with strict validation and contract compliance. */
import type {
  Capability,
  CheckoutCapability,
  CheckoutRequest,
  ManageCapability,
  NormalizedPaymentEvent,
  NormalizedPaymentDetails,
  NormalizedSubscriptionDetails,
  NormalizedEventType,
  PaymentAdapter,
  Presentation,
  ReconcileCapability,
  RefundCapability,
  SubscriptionStatus,
  WebhookCapability,
} from "../core/types.ts";
import {
  ProviderLookupError,
  SignatureVerificationError,
  ValidationError,
} from "../core/errors.ts";
import {
  validateIntegerCents,
  validateIsoCurrency,
  validateNormalizedPaymentEvent,
  validateUuid,
} from "../core/contract.ts";
import type { StripeApiClient } from "./client.ts";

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
  resolveInvoiceIdForPaymentIntent?: (paymentIntentId: string) => Promise<string | null>;
  apiClient?: StripeApiClient;
}

function requireNonEmptyString(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ValidationError(`${fieldName} must be a non-empty string`, fieldName);
  }
  return value.trim();
}

export class StripePaymentAdapter implements PaymentAdapter {
  readonly provider = "stripe" as const;
  readonly capabilities: ReadonlySet<Capability>;
  readonly webhook: WebhookCapability;
  readonly checkout?: CheckoutCapability;
  readonly manage?: ManageCapability;
  readonly refund?: RefundCapability;
  readonly reconcile?: ReconcileCapability;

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

    const apiClient = options.apiClient;
    if (apiClient) {
      this.capabilities = new Set<Capability>([
        "webhook",
        "checkout",
        "manage",
        "refund",
        "reconcile",
      ]);
      this.checkout = {
        createCheckout: (req) => this.createCheckoutInternal(apiClient, req),
      };
      this.manage = {
        cancel: (subId, mode) => this.cancelSubscriptionInternal(apiClient, subId, mode),
        resume: (subId) => this.resumeSubscriptionInternal(apiClient, subId),
        changePlan: (subId, newProviderPriceId, timing) =>
          this.changePlanInternal(apiClient, subId, newProviderPriceId, timing),
        managementLinks: ((
          subId: string,
          customerId: string,
          options?: { returnUrl?: string; flowType?: "subscription_cancel" | "subscription_update" }
        ) =>
          this.managementLinksInternal(
            apiClient,
            subId,
            customerId,
            options
          )) as ManageCapability["managementLinks"],
      };
      this.refund = {
        refund: (paymentRef, amountCents, reason) =>
          this.refundInternal(apiClient, paymentRef, amountCents, reason),
      };
      this.reconcile = {
        getSubscription: (subId) => this.getSubscriptionInternal(apiClient, subId),
        getPayment: (paymentRef) => this.getPaymentInternal(apiClient, paymentRef),
      };
    } else {
      this.capabilities = new Set<Capability>(["webhook"]);
    }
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

  private async resolvePaymentRefForCharge(
    dataObj: Record<string, unknown>,
    context: "refund" | "dispute"
  ): Promise<string | null> {
    // 1. If payload contains charge.invoice (older Stripe endpoint version / expanded)
    const invoiceRef =
      typeof dataObj.invoice === "string" && dataObj.invoice
        ? dataObj.invoice
        : dataObj.invoice && typeof dataObj.invoice === "object"
          ? ((dataObj.invoice as { id?: string }).id ?? null)
          : dataObj.charge && typeof dataObj.charge === "object"
            ? (((dataObj.charge as Record<string, unknown>).invoice as string) ?? null)
            : null;
    if (invoiceRef) {
      return invoiceRef;
    }

    // 2. Extract payment_intent
    const paymentIntentId =
      typeof dataObj.payment_intent === "string" && dataObj.payment_intent
        ? dataObj.payment_intent
        : dataObj.charge && typeof dataObj.charge === "object"
          ? (((dataObj.charge as Record<string, unknown>).payment_intent as string) ?? null)
          : null;

    if (paymentIntentId) {
      if (!this.options.resolveInvoiceIdForPaymentIntent) {
        throw new ProviderLookupError(
          `Missing resolveInvoiceIdForPaymentIntent resolver required to resolve invoice for ${context}`,
          paymentIntentId
        );
      }
      let resolvedInvoiceId: string | null;
      try {
        resolvedInvoiceId = await this.options.resolveInvoiceIdForPaymentIntent(paymentIntentId);
      } catch (err) {
        throw new ProviderLookupError(
          `Failed to resolve invoice ID for PaymentIntent ${paymentIntentId}: ${err instanceof Error ? err.message : String(err)}`,
          paymentIntentId
        );
      }

      if (resolvedInvoiceId) {
        return resolvedInvoiceId;
      }
      // Null return from resolver means no invoice exists (one-time payment)
      return paymentIntentId;
    }

    // 3. Fallback to direct charge ID
    const chargeId =
      (typeof dataObj.charge === "string" && dataObj.charge) ||
      (typeof dataObj.id === "string" && dataObj.id) ||
      null;

    return chargeId;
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
    const subDataMeta =
      ((dataObj.subscription_data as { metadata?: Record<string, string> } | undefined)
        ?.metadata as Record<string, string> | undefined) || {};
    const parentSubDetails = (
      dataObj.parent as
        | {
            subscription_details?: {
              metadata?: Record<string, string>;
              subscription?: string;
            };
          }
        | undefined
    )?.subscription_details;
    const parentSubMeta = parentSubDetails?.metadata || {};

    const rawUserId =
      (dataObj.client_reference_id as string) ||
      metadata.userId ||
      metadata.user_id ||
      subDataMeta.userId ||
      subDataMeta.user_id ||
      parentSubMeta.userId ||
      parentSubMeta.user_id ||
      null;
    const userId = rawUserId ? validateUuid(rawUserId, "userId") : null;

    const rawMenuId =
      metadata.menuId ||
      metadata.menu_id ||
      subDataMeta.menuId ||
      subDataMeta.menu_id ||
      parentSubMeta.menuId ||
      parentSubMeta.menu_id ||
      null;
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
        const invoiceId = typeof dataObj.id === "string" && dataObj.id ? dataObj.id : null;
        if (!invoiceId) {
          throw new ValidationError("Missing invoice.id in Stripe invoice.paid event");
        }
        const amountVal = dataObj.amount_paid ?? dataObj.amount_total;
        if (typeof amountVal !== "number") {
          throw new ValidationError("Missing amount in Stripe invoice.paid event");
        }
        if (typeof dataObj.currency !== "string" || !dataObj.currency) {
          throw new ValidationError("Missing currency in Stripe invoice.paid event");
        }
        const invoiceSubId =
          typeof dataObj.subscription === "string"
            ? dataObj.subscription
            : typeof parentSubDetails?.subscription === "string"
              ? parentSubDetails.subscription
              : null;
        paymentDetails = {
          providerPaymentRef: invoiceId,
          providerSubscriptionId: invoiceSubId,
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

      const paymentRef = await this.resolvePaymentRefForCharge(dataObj, "refund");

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
      const paymentRef = await this.resolvePaymentRefForCharge(dataObj, "dispute");
      paymentDetails = {
        providerPaymentRef: paymentRef,
        amountCents: amt,
        currency: typeof dataObj.currency === "string" ? dataObj.currency.toUpperCase() : null,
        reason: typeof dataObj.reason === "string" ? dataObj.reason : null,
      };
    } else if (rawType === "charge.dispute.closed") {
      // Record-only in SQL (drizzle/migrations/0038_payment_core_functions.sql:496)
      normalizedType = "payment.dispute_resolved";
      const amt = typeof dataObj.amount === "number" ? dataObj.amount : null;
      const paymentRef = await this.resolvePaymentRefForCharge(dataObj, "dispute");
      paymentDetails = {
        providerPaymentRef: paymentRef,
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
      // A paid subscription session always carries session.invoice. Without it the payment
      // reference cannot be linked to later invoice.paid / refund / dispute events, so the
      // event must fail (5xx, provider retries) instead of storing an unlinkable reference.
      if (!invoiceRef) {
        throw new ValidationError(
          "Subscription checkout session is missing invoice; payment reference cannot be linked",
          "payment.providerPaymentRef"
        );
      }
      providerPaymentRef = invoiceRef;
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
      cancelAt: isoFromUnix(obj.cancel_at),
      canceledAt: isoFromUnix(obj.canceled_at),
    } as NormalizedSubscriptionDetails;
  }

  private async createCheckoutInternal(
    apiClient: StripeApiClient,
    req: CheckoutRequest
  ): Promise<{ providerSessionId: string; presentation: Presentation }> {
    const paymentId = validateUuid(req.paymentId, "paymentId");
    const userId = validateUuid(req.userId, "userId");
    const email = requireNonEmptyString(req.email, "email");
    const currency = validateIsoCurrency(req.currency, "currency");
    const amountCents = validateIntegerCents(req.amountCents, "amountCents");
    if (amountCents <= 0) {
      throw new ValidationError("amountCents must be positive", "amountCents");
    }
    const successUrl = requireNonEmptyString(req.successUrl, "successUrl");
    const cancelUrl = requireNonEmptyString(req.cancelUrl, "cancelUrl");

    if (req.kind !== "menu_pass" && req.kind !== "subscription") {
      throw new ValidationError(`Unsupported checkout kind: ${String(req.kind)}`, "kind");
    }

    const baseMetadata: Record<string, string> = {
      user_id: userId,
      userId,
      payment_id: paymentId,
    };

    let mode: "payment" | "subscription";
    let lineItems: Parameters<StripeApiClient["createCheckoutSession"]>[0]["lineItems"];
    let subscriptionMetadata: Record<string, string> | undefined;

    if (req.kind === "menu_pass") {
      const menuId = validateUuid(req.menuId, "menuId");
      mode = "payment";
      baseMetadata.type = "menu_unlock";
      baseMetadata.menu_id = menuId;
      baseMetadata.menuId = menuId;
      lineItems = [
        {
          priceData: {
            currency: currency.toLowerCase(),
            unitAmount: amountCents,
            productName: "Eatae Menu Pass",
          },
          quantity: 1,
        },
      ];
    } else {
      const providerPriceId = requireNonEmptyString(req.providerPriceId, "providerPriceId");
      mode = "subscription";
      subscriptionMetadata = { ...baseMetadata };
      lineItems = [{ price: providerPriceId, quantity: 1 }];
    }

    const session = await apiClient.createCheckoutSession({
      customer: req.providerCustomerId
        ? requireNonEmptyString(req.providerCustomerId, "providerCustomerId")
        : undefined,
      customerEmail: req.providerCustomerId ? undefined : email,
      clientReferenceId: userId,
      mode,
      lineItems,
      metadata: baseMetadata,
      subscriptionMetadata,
      successUrl,
      cancelUrl,
      locale: req.locale,
    });

    if (!session.id || !session.url) {
      throw new ProviderLookupError("Stripe checkout session did not return a redirect URL");
    }

    return {
      providerSessionId: session.id,
      presentation: { type: "redirect", url: session.url },
    };
  }

  private async cancelSubscriptionInternal(
    apiClient: StripeApiClient,
    subId: string,
    mode: "period_end" | "immediately"
  ): Promise<void> {
    const id = requireNonEmptyString(subId, "subId");
    if (mode !== "period_end" && mode !== "immediately") {
      throw new ValidationError(`Invalid cancel mode: ${String(mode)}`, "mode");
    }
    if (mode === "period_end") {
      await this.releaseAttachedSchedule(apiClient, id);
      await apiClient.updateSubscription(id, { cancelAtPeriodEnd: true });
    } else {
      await apiClient.cancelSubscription(id);
    }
  }

  private async releaseAttachedSchedule(
    apiClient: StripeApiClient,
    subId: string,
    preloadedSub?: Record<string, unknown> | null
  ): Promise<void> {
    if (!apiClient.releaseSubscriptionSchedule) return;
    const sub = preloadedSub ?? (await apiClient.retrieveSubscription(subId));
    const rawSchedule = sub?.schedule;
    const scheduleId =
      typeof rawSchedule === "string"
        ? rawSchedule
        : rawSchedule &&
            typeof rawSchedule === "object" &&
            typeof (rawSchedule as { id?: unknown }).id === "string"
          ? (rawSchedule as { id: string }).id
          : null;
    if (scheduleId) {
      await apiClient.releaseSubscriptionSchedule(scheduleId);
    }
  }

  private async resumeSubscriptionInternal(
    apiClient: StripeApiClient,
    subId: string
  ): Promise<void> {
    const id = requireNonEmptyString(subId, "subId");
    const sub = await apiClient.retrieveSubscription(id);
    if (!sub) {
      throw new ProviderLookupError(`Stripe subscription '${id}' not found`);
    }
    const rawStatus = typeof sub.status === "string" ? sub.status : "";
    if (rawStatus === "canceled" || rawStatus === "incomplete_expired") {
      throw new ValidationError(
        `Stripe subscription '${id}' is already ${rawStatus}`,
        "subscription_canceled"
      );
    }
    await this.releaseAttachedSchedule(apiClient, id, sub);
    const cancelAtPeriodEnd = sub.cancel_at_period_end === true;
    const hasCancelAt =
      sub.cancel_at !== null && sub.cancel_at !== undefined && sub.cancel_at !== "";
    if (!cancelAtPeriodEnd && !hasCancelAt) {
      // Already active and not scheduled for cancellation.
      return;
    }
    // Stripe rejects sending cancel_at_period_end=false and cancel_at="" together (HTTP 400).
    if (cancelAtPeriodEnd) {
      await apiClient.updateSubscription(id, { cancelAtPeriodEnd: false });
    } else {
      await apiClient.updateSubscription(id, { cancelAt: "" });
    }
  }

  private async changePlanInternal(
    apiClient: StripeApiClient,
    subId: string,
    newProviderPriceId: string,
    timing: "now_prorated" | "next_renewal"
  ): Promise<void> {
    const id = requireNonEmptyString(subId, "subId");
    const priceId = requireNonEmptyString(newProviderPriceId, "newProviderPriceId");
    if (timing !== "now_prorated" && timing !== "next_renewal") {
      throw new ValidationError(`Invalid changePlan timing: ${String(timing)}`, "timing");
    }

    if (timing === "next_renewal" && apiClient.schedulePlanChange) {
      await apiClient.schedulePlanChange(id, priceId);
      return;
    }

    if (timing === "now_prorated") {
      await this.releaseAttachedSchedule(apiClient, id);
    }

    const sub = await apiClient.retrieveSubscription(id);
    if (!sub) {
      throw new ProviderLookupError(`Stripe subscription '${id}' not found`);
    }
    const items = (sub.items as { data?: Array<{ id?: unknown }> } | undefined)?.data;
    const itemId = typeof items?.[0]?.id === "string" ? items[0].id : "";
    if (!itemId) {
      throw new ProviderLookupError(`Stripe subscription '${id}' has no modifiable item`);
    }

    await apiClient.updateSubscription(id, {
      items: [{ id: itemId, price: priceId }],
      prorationBehavior: timing === "now_prorated" ? "always_invoice" : "none",
    });
  }

  private async managementLinksInternal(
    apiClient: StripeApiClient,
    subId: string,
    customerId: string,
    options?: { returnUrl?: string; flowType?: "subscription_cancel" | "subscription_update" }
  ): Promise<{ updatePaymentUrl?: string; portalUrl?: string; cancelUrl?: string }> {
    const id = requireNonEmptyString(subId, "subId");
    const cust = requireNonEmptyString(customerId, "customerId");
    const session = await apiClient.createBillingPortalSession({
      customer: cust,
      returnUrl: options?.returnUrl,
      subId: id,
      flowType: options?.flowType,
    });
    if (!session.url) {
      throw new ProviderLookupError("Stripe billing portal session did not return a URL");
    }
    return { portalUrl: session.url };
  }

  private async refundInternal(
    apiClient: StripeApiClient,
    paymentRef: string,
    amountCents?: number,
    reason?: string
  ): Promise<{ refundId: string }> {
    const ref = requireNonEmptyString(paymentRef, "paymentRef");
    if (amountCents !== undefined) {
      const valid = validateIntegerCents(amountCents, "amountCents");
      if (valid <= 0) {
        throw new ValidationError("amountCents must be positive when specified", "amountCents");
      }
    }

    let paymentIntentId = ref;
    if (ref.startsWith("in_")) {
      const resolved = await apiClient.resolvePaymentIntentForInvoice(ref);
      if (!resolved) {
        throw new ProviderLookupError(`No payment_intent found for Stripe invoice '${ref}'`);
      }
      paymentIntentId = resolved;
    } else if (!ref.startsWith("pi_")) {
      throw new ValidationError(
        "Stripe refund paymentRef must be a payment_intent (pi_...) or invoice (in_...) ID",
        "paymentRef"
      );
    }

    const { id } = await apiClient.createRefund({
      paymentIntent: paymentIntentId,
      amountCents,
      reason,
    });
    return { refundId: id };
  }

  private async getSubscriptionInternal(
    apiClient: StripeApiClient,
    subId: string
  ): Promise<NormalizedSubscriptionDetails | null> {
    const id = requireNonEmptyString(subId, "subId");
    const sub = await apiClient.retrieveSubscription(id);
    if (!sub) return null;
    const customerId = typeof sub.customer === "string" ? sub.customer : null;
    return this.extractSubscriptionDetails(sub, customerId);
  }

  private async getPaymentInternal(
    apiClient: StripeApiClient,
    paymentRef: string
  ): Promise<NormalizedPaymentDetails | null> {
    const ref = requireNonEmptyString(paymentRef, "paymentRef");

    if (ref.startsWith("in_")) {
      const inv = await apiClient.retrieveInvoice(ref);
      if (!inv) return null;
      const amount =
        typeof inv.amount_paid === "number"
          ? inv.amount_paid
          : typeof inv.amount_due === "number"
            ? inv.amount_due
            : null;
      if (amount === null) {
        throw new ValidationError("Stripe invoice is missing amount", "payment.amountCents");
      }
      if (typeof inv.currency !== "string" || !inv.currency) {
        throw new ValidationError("Stripe invoice is missing currency", "payment.currency");
      }
      const parentSub = (
        inv.parent as { subscription_details?: { subscription?: unknown } } | undefined
      )?.subscription_details?.subscription;
      const providerSubscriptionId =
        typeof inv.subscription === "string"
          ? inv.subscription
          : typeof parentSub === "string"
            ? parentSub
            : null;
      return {
        providerPaymentRef: typeof inv.id === "string" ? inv.id : ref,
        providerSubscriptionId,
        amountCents: validateIntegerCents(amount, "payment.amountCents"),
        currency: validateIsoCurrency(inv.currency.toUpperCase(), "payment.currency"),
        receiptUrl: typeof inv.hosted_invoice_url === "string" ? inv.hosted_invoice_url : null,
      };
    }

    if (ref.startsWith("pi_")) {
      const pi = await apiClient.retrievePaymentIntent(ref);
      if (!pi) return null;
      if (typeof pi.amount !== "number") {
        throw new ValidationError("Stripe payment_intent is missing amount", "payment.amountCents");
      }
      if (typeof pi.currency !== "string" || !pi.currency) {
        throw new ValidationError("Stripe payment_intent is missing currency", "payment.currency");
      }
      const latestCharge = pi.latest_charge as Record<string, unknown> | undefined;
      const receiptUrl =
        latestCharge && typeof latestCharge.receipt_url === "string"
          ? latestCharge.receipt_url
          : null;
      const metadata = (pi.metadata as Record<string, string> | undefined) || {};
      const menuId =
        typeof metadata.menu_id === "string"
          ? metadata.menu_id
          : typeof metadata.menuId === "string"
            ? metadata.menuId
            : null;
      return {
        providerPaymentRef: typeof pi.id === "string" ? pi.id : ref,
        menuId,
        amountCents: validateIntegerCents(pi.amount, "payment.amountCents"),
        currency: validateIsoCurrency(pi.currency.toUpperCase(), "payment.currency"),
        receiptUrl,
      };
    }

    throw new ValidationError(
      "Stripe getPayment paymentRef must be a payment_intent (pi_...) or invoice (in_...) ID",
      "paymentRef"
    );
  }
}
