/**
 * Stripe Payment Provider Adapter (Phase 4).
 * Implements PaymentProvider interface for Stripe.
 */

import type {
  PaymentProvider,
  CreateCheckoutOptions,
  CheckoutResult,
  NormalizedWebhookEvent,
  NormalizedEventType,
} from "./types.ts";

export interface StripeLike {
  checkout: {
    sessions: {
      create(params: Record<string, unknown>): Promise<{ id: string; url: string | null }>;
      retrieve?(id: string): Promise<Record<string, unknown>>;
    };
  };
  webhooks: {
    constructEvent?(payload: string, signature: string, secret: string): Record<string, unknown>;
    constructEventAsync(
      payload: string,
      signature: string,
      secret: string,
      tolerance?: number,
      cryptoProvider?: unknown
    ): Promise<Record<string, unknown>>;
  };
  refunds?: {
    create(params: { payment_intent: string; reason?: string }): Promise<{ id: string }>;
  };
  subscriptions?: {
    retrieve(id: string): Promise<Record<string, unknown>>;
  };
}

export class StripePaymentProvider implements PaymentProvider {
  public readonly name = "stripe";

  constructor(private readonly stripe: StripeLike) {}

  async createCheckout(options: CreateCheckoutOptions): Promise<CheckoutResult> {
    if (options.kind === "menu_pass") {
      const amount = options.amountCents ?? 299;
      const currency = (options.currency ?? "usd").toLowerCase();
      const metadata = {
        type: "menu_unlock",
        menuId: options.menuId ?? "",
        userId: options.userId,
        ...options.metadata,
      };

      const session = await this.stripe.checkout.sessions.create({
        customer_email: options.customerId ? undefined : options.email,
        customer: options.customerId,
        mode: "payment",
        line_items: [
          {
            price_data: {
              currency,
              unit_amount: amount,
              product_data: {
                name: options.description || "Eatae À la Carte — Menu Pass",
                metadata: { menuId: options.menuId ?? "" },
              },
            },
            quantity: 1,
          },
        ],
        metadata,
        success_url: options.successUrl,
        cancel_url: options.cancelUrl,
      });

      return {
        sessionId: session.id,
        url: session.url,
      };
    }

    if (options.kind === "subscription") {
      if (!options.priceId) {
        throw new Error("Missing priceId for subscription checkout");
      }

      const session = await this.stripe.checkout.sessions.create({
        customer: options.customerId,
        customer_email: options.customerId ? undefined : options.email,
        mode: "subscription",
        line_items: [
          {
            price: options.priceId,
            quantity: 1,
          },
        ],
        metadata: {
          userId: options.userId,
          ...options.metadata,
        },
        subscription_data: {
          metadata: {
            userId: options.userId,
            ...options.metadata,
          },
        },
        success_url: options.successUrl,
        cancel_url: options.cancelUrl,
      });

      return {
        sessionId: session.id,
        url: session.url,
      };
    }

    throw new Error(`Unsupported checkout kind: ${options.kind}`);
  }

  async parseWebhook(
    payload: string,
    signature: string,
    secret: string,
    cryptoProvider?: unknown
  ): Promise<NormalizedWebhookEvent> {
    const event = (await this.stripe.webhooks.constructEventAsync(
      payload,
      signature,
      secret,
      undefined,
      cryptoProvider
    )) as {
      id: string;
      type: string;
      created?: number;
      data: { object: Record<string, unknown> };
    };

    const obj = event.data?.object || {};
    let normalizedType: NormalizedEventType = "unknown";

    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      normalizedType = "checkout.completed";
    } else if (
      event.type === "checkout.session.async_payment_failed" ||
      event.type === "checkout.session.expired"
    ) {
      normalizedType = "checkout.failed";
    } else if (event.type === "charge.refunded") {
      normalizedType = "charge.refunded";
    } else if (event.type === "charge.dispute.created") {
      normalizedType = "charge.disputed";
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated"
    ) {
      normalizedType = "subscription.updated";
    } else if (event.type === "customer.subscription.deleted") {
      normalizedType = "subscription.deleted";
    }

    const metadata = (obj.metadata as Record<string, string>) || {};
    const paymentRef = (obj.payment_intent as string) || (obj.id as string) || undefined;
    const amountCents = typeof obj.amount_total === "number" ? obj.amount_total : undefined;
    const currency = typeof obj.currency === "string" ? obj.currency : undefined;
    const sessionId = (obj.id as string)?.startsWith("cs_") ? (obj.id as string) : undefined;
    const customerId = (obj.customer as string) || undefined;
    const paymentStatus = (obj.payment_status as string) || (obj.status as string) || undefined;

    // Subscription details
    const subscriptionId =
      (obj.subscription as string) ||
      (event.type.startsWith("customer.subscription.") ? (obj.id as string) : undefined);
    const subscriptionStatus = typeof obj.status === "string" ? obj.status : undefined;
    let currentPeriodEnd =
      typeof obj.current_period_end === "number"
        ? new Date(obj.current_period_end * 1000).toISOString()
        : null;

    const isoFromUnix = (value: unknown) =>
      typeof value === "number" ? new Date(value * 1000).toISOString() : null;
    let subscriptionStartedAt: string | null = null;
    let periodStart: string | null = null;
    let periodEnd: string | null = null;

    let subscriptionTier: string | undefined = undefined;
    let billingCycle: string | undefined = undefined;
    // Cancellation fields: only defined for subscription events (persisted additively).
    let cancelAtPeriodEnd: boolean | undefined = undefined;
    let cancelAt: string | null | undefined = undefined;
    let canceledAt: string | null | undefined = undefined;

    if (event.type.startsWith("customer.subscription.")) {
      const items = (obj.items as { data?: Array<Record<string, unknown>> })?.data;
      const firstItem = items?.[0];
      subscriptionStartedAt = isoFromUnix(obj.start_date);
      periodStart = isoFromUnix(obj.current_period_start ?? firstItem?.current_period_start);
      periodEnd = isoFromUnix(obj.current_period_end ?? firstItem?.current_period_end);
      // Newer Stripe API versions carry the period only on the item; never store null for it.
      currentPeriodEnd = currentPeriodEnd ?? periodEnd;
      cancelAtPeriodEnd = obj.cancel_at_period_end === true;
      cancelAt = isoFromUnix(obj.cancel_at);
      canceledAt = isoFromUnix(obj.canceled_at);
      const priceObj = firstItem?.price as Record<string, unknown> | undefined;
      const recurring = priceObj?.recurring as { interval?: string } | undefined;
      if (recurring?.interval === "year") {
        billingCycle = "annual";
      } else if (recurring?.interval === "month") {
        billingCycle = "monthly";
      }

      const lookupKey = typeof priceObj?.lookup_key === "string" ? priceObj.lookup_key : "";
      const priceMeta = (priceObj?.metadata as Record<string, string>) || {};
      const subMeta = metadata;

      if (
        subMeta.tier === "pro_host" ||
        priceMeta.tier === "pro_host" ||
        lookupKey.includes("pro_host")
      ) {
        subscriptionTier = "pro_host";
      } else if (
        subMeta.tier === "home_chef" ||
        priceMeta.tier === "home_chef" ||
        lookupKey.includes("home_chef")
      ) {
        subscriptionTier = "home_chef";
      } else if (subMeta.tier) {
        subscriptionTier = subMeta.tier;
      }
    }

    // Charge events: cumulative refund facts and the invoice when the payload still names it.
    const charge: Partial<NormalizedWebhookEvent["data"]> = {};
    if (event.type.startsWith("charge.") && typeof obj.id === "string" && obj.object === "charge") {
      const refunds = (obj.refunds as { data?: Array<{ id?: string; created?: number }> } | null)
        ?.data;
      const latest = refunds?.length
        ? refunds.reduce((a, b) => ((b.created ?? 0) > (a.created ?? 0) ? b : a))
        : null;
      const invoice = obj.invoice;
      Object.assign(charge, {
        chargeId: obj.id,
        chargeAmountCents: typeof obj.amount === "number" ? obj.amount : undefined,
        amountRefundedCents:
          typeof obj.amount_refunded === "number" ? obj.amount_refunded : undefined,
        invoiceId:
          typeof invoice === "string"
            ? invoice
            : invoice && typeof invoice === "object"
              ? ((invoice as { id?: string }).id ?? null)
              : null,
        receiptUrl: typeof obj.receipt_url === "string" ? obj.receipt_url : null,
        chargeCreatedAt: isoFromUnix(obj.created),
        refundedAt: isoFromUnix(latest?.created) ?? isoFromUnix(event.created),
        ...(latest?.id ? { refundId: latest.id } : {}),
      });
    }

    return {
      id: event.id,
      type: normalizedType,
      rawType: event.type,
      data: {
        sessionId,
        paymentRef,
        amountCents,
        currency,
        customerId,
        subscriptionId,
        subscriptionStatus,
        subscriptionTier,
        billingCycle,
        currentPeriodEnd,
        cancelAtPeriodEnd,
        cancelAt,
        canceledAt,
        subscriptionStartedAt,
        periodStart,
        periodEnd,
        metadata,
        paymentStatus,
        ...charge,
      },
    };
  }

  async refund(paymentRef: string, reason?: string): Promise<{ refundId: string }> {
    if (!this.stripe.refunds?.create) {
      throw new Error("Refund operation not supported by Stripe instance");
    }
    const refund = await this.stripe.refunds.create({
      payment_intent: paymentRef,
      reason,
    });
    return { refundId: refund.id };
  }
}
