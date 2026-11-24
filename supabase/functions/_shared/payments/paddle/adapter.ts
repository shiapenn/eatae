/** ## Modification Guide: Paddle PaymentAdapter skeleton (P3-WP01) implementing webhook signature verification and Phase 0 fixture event normalization. */
import type {
  Capability,
  NormalizedPaymentDetails,
  NormalizedPaymentEvent,
  NormalizedSubscriptionDetails,
  PaymentAdapter,
  SubscriptionStatus,
  WebhookCapability,
} from "../core/types.ts";
import {
  SignatureVerificationError,
  type SignatureVerificationFailureReason,
  ValidationError,
} from "../core/errors.ts";
import {
  validateIntegerCents,
  validateIsoCurrency,
  validateNormalizedPaymentEvent,
  validateUuid,
} from "../core/contract.ts";
import { verifyPaddleWebhookSignature } from "./signature.ts";

export interface PaddleAdapterOptions {
  webhookSecret: string;
  livemode?: boolean;
  toleranceSeconds?: number;
  nowSeconds?: number;
}

function parsePaddleIntegerCents(value: unknown, fieldName: string): number {
  if (typeof value === "number" && Number.isInteger(value)) {
    return validateIntegerCents(value, fieldName);
  }
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    return validateIntegerCents(parseInt(value.trim(), 10), fieldName);
  }
  throw new ValidationError(`${fieldName} must be an integer cents value`, fieldName);
}

function optionalUuid(value: unknown): string | null {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  return validateUuid(value.trim(), "custom_data.id");
}

function mapPaddleSubscriptionStatus(status: unknown): SubscriptionStatus | null {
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
    default:
      return null;
  }
}

export class PaddlePaymentAdapter implements PaymentAdapter {
  readonly provider = "paddle" as const;
  readonly capabilities: ReadonlySet<Capability>;
  readonly webhook: WebhookCapability;
  private readonly webhookSecret: string;
  private readonly livemode: boolean;
  private readonly toleranceSeconds?: number;
  private readonly nowSeconds?: number;

  constructor(options: PaddleAdapterOptions) {
    if (
      !options.webhookSecret ||
      typeof options.webhookSecret !== "string" ||
      options.webhookSecret.trim().length === 0
    ) {
      throw new ValidationError("PaddlePaymentAdapter requires a non-empty webhookSecret string");
    }
    this.webhookSecret = options.webhookSecret;
    this.livemode = options.livemode ?? false;
    this.toleranceSeconds = options.toleranceSeconds;
    this.nowSeconds = options.nowSeconds;

    // P3-WP01 skeleton exposes webhook capability only; checkout/manage/refund/reconcile follow in P3-WP02/P3-WP03.
    this.capabilities = new Set<Capability>(["webhook"]);
    this.webhook = {
      verifyAndNormalize: (rawBody: string, headers: Headers) =>
        this.verifyAndNormalizeInternal(rawBody, headers),
    };
  }

  private async verifyAndNormalizeInternal(
    rawBody: string,
    headers: Headers
  ): Promise<NormalizedPaymentEvent[]> {
    const signatureHeader = headers.get("paddle-signature") ?? headers.get("Paddle-Signature");
    const sigResult = await verifyPaddleWebhookSignature(
      rawBody,
      signatureHeader,
      this.webhookSecret,
      {
        toleranceSeconds: this.toleranceSeconds,
        nowSeconds: this.nowSeconds,
      }
    );

    if (!sigResult.ok) {
      if (sigResult.reason === "missing_secret") {
        throw new ValidationError("Paddle webhook secret is not configured", "webhookSecret");
      }
      const reasonMap: Record<string, SignatureVerificationFailureReason> = {
        missing_header: "header_missing",
        malformed_header: "header_malformed",
        stale_timestamp: "timestamp_out_of_tolerance",
        invalid_signature: "hmac_mismatch",
      };
      const reason: SignatureVerificationFailureReason | undefined = sigResult.reason
        ? reasonMap[sigResult.reason]
        : undefined;
      throw new SignatureVerificationError(
        `Paddle webhook signature verification failed: ${reason ?? "unknown"}`,
        reason
      );
    }

    let payload: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new ValidationError("Paddle webhook payload must be a JSON object");
      }
      payload = parsed as Record<string, unknown>;
    } catch (err) {
      if (err instanceof ValidationError) throw err;
      throw new ValidationError("Invalid JSON in Paddle webhook payload");
    }

    const event = this.normalizeEvent(payload);
    validateNormalizedPaymentEvent(event);
    return [event];
  }

  private normalizeEvent(payload: Record<string, unknown>): NormalizedPaymentEvent {
    const providerEventId =
      typeof payload.event_id === "string" && payload.event_id.trim().length > 0
        ? payload.event_id.trim()
        : typeof payload.id === "string" && payload.id.trim().length > 0
          ? payload.id.trim()
          : "";
    if (!providerEventId) {
      throw new ValidationError("Paddle event must include event_id", "event_id");
    }

    const occurredAt =
      typeof payload.occurred_at === "string" && payload.occurred_at.trim().length > 0
        ? payload.occurred_at.trim()
        : new Date().toISOString();
    const livemode = typeof payload.livemode === "boolean" ? payload.livemode : this.livemode;
    const eventType = typeof payload.event_type === "string" ? payload.event_type : "";
    const data =
      payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)
        ? (payload.data as Record<string, unknown>)
        : {};
    const customData =
      data.custom_data && typeof data.custom_data === "object" && !Array.isArray(data.custom_data)
        ? (data.custom_data as Record<string, unknown>)
        : {};

    const userId = optionalUuid(customData.user_id) ?? optionalUuid(customData.userId);
    const providerCustomerId =
      typeof data.customer_id === "string" && data.customer_id.trim().length > 0
        ? data.customer_id.trim()
        : null;

    if (eventType === "transaction.completed") {
      const details = (data.details as Record<string, unknown>) ?? {};
      const totals = (details.totals as Record<string, unknown>) ?? {};
      const amountCents = parsePaddleIntegerCents(totals.total, "details.totals.total");
      const taxCents =
        totals.tax !== undefined && totals.tax !== null
          ? parsePaddleIntegerCents(totals.tax, "details.totals.tax")
          : null;
      const currency = validateIsoCurrency(
        typeof data.currency_code === "string" ? data.currency_code : "",
        "currency_code"
      );
      const subId = typeof data.subscription_id === "string" ? data.subscription_id : null;
      const origin = typeof data.origin === "string" ? data.origin : "";
      const menuId = optionalUuid(customData.menu_id) ?? optionalUuid(customData.menuId);

      const payment: NormalizedPaymentDetails = {
        providerSessionId: typeof data.id === "string" ? data.id : null,
        providerPaymentRef: typeof data.id === "string" ? data.id : null,
        providerSubscriptionId: subId,
        amountCents,
        taxCents,
        currency,
        menuId,
      };

      return {
        provider: this.provider,
        providerEventId,
        type: origin === "subscription_recurring" ? "payment.succeeded" : "checkout.completed",
        livemode,
        occurredAt,
        userId,
        providerCustomerId,
        payment,
      };
    }

    if (
      eventType === "subscription.created" ||
      eventType === "subscription.activated" ||
      eventType === "subscription.updated"
    ) {
      const normStatus = mapPaddleSubscriptionStatus(data.status);
      if (!normStatus) {
        return {
          provider: this.provider,
          providerEventId,
          type: "unknown",
          livemode,
          occurredAt,
        };
      }

      const items = Array.isArray(data.items) ? (data.items as Array<Record<string, unknown>>) : [];
      const firstPrice = (items[0]?.price as Record<string, unknown>) ?? {};
      const providerPriceId = typeof firstPrice.id === "string" ? firstPrice.id : null;
      const billingPeriod = (data.current_billing_period as Record<string, unknown>) ?? {};
      const scheduledChange = (data.scheduled_change as Record<string, unknown>) ?? null;

      const subscription: NormalizedSubscriptionDetails = {
        providerSubscriptionId: typeof data.id === "string" ? data.id : null,
        providerCustomerId,
        providerPriceId,
        status: normStatus,
        currentPeriodStart:
          typeof billingPeriod.starts_at === "string" ? billingPeriod.starts_at : null,
        currentPeriodEnd: typeof billingPeriod.ends_at === "string" ? billingPeriod.ends_at : null,
        cancelAtPeriodEnd: scheduledChange?.action === "cancel",
      };

      return {
        provider: this.provider,
        providerEventId,
        type:
          eventType === "subscription.created" ? "subscription.created" : "subscription.updated",
        livemode,
        occurredAt,
        userId,
        providerCustomerId,
        subscription,
      };
    }

    if (eventType === "subscription.canceled") {
      return {
        provider: this.provider,
        providerEventId,
        type: "subscription.canceled",
        livemode,
        occurredAt,
        userId,
        providerCustomerId,
        subscription: {
          providerSubscriptionId: typeof data.id === "string" ? data.id : null,
          providerCustomerId,
          status: "canceled",
          canceledAt: typeof data.canceled_at === "string" ? data.canceled_at : occurredAt,
        },
      };
    }

    if (eventType === "adjustment.created" || eventType === "adjustment.updated") {
      if (data.action === "refund" && data.status === "approved") {
        const totals = (data.totals as Record<string, unknown>) ?? {};
        const amountCents = parsePaddleIntegerCents(totals.total, "details.totals.total");
        const currency = validateIsoCurrency(
          typeof data.currency_code === "string" ? data.currency_code : "",
          "currency_code"
        );
        return {
          provider: this.provider,
          providerEventId,
          type: "payment.refunded",
          livemode,
          occurredAt,
          userId,
          providerCustomerId,
          payment: {
            providerPaymentRef:
              typeof data.transaction_id === "string" ? data.transaction_id : null,
            amountCents,
            refundedAmountCents: amountCents,
            currency,
            refundId: typeof data.id === "string" ? data.id : null,
            reason: typeof data.reason === "string" ? data.reason : null,
          },
        };
      }
      return {
        provider: this.provider,
        providerEventId,
        type: "unknown",
        livemode,
        occurredAt,
      };
    }

    return {
      provider: this.provider,
      providerEventId,
      type: "unknown",
      livemode,
      occurredAt,
    };
  }
}
