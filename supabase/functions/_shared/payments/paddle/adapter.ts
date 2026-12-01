/** ## Modification Guide: Paddle PaymentAdapter implementing webhook signature verification, Phase 0 fixture event normalization, and Paddle server-side checkout transactions (P3-WP02c). */
import type {
  Capability,
  CheckoutCapability,
  CheckoutRequest,
  ManageCapability,
  NormalizedPaymentDetails,
  NormalizedPaymentEvent,
  NormalizedSubscriptionDetails,
  PaymentAdapter,
  Presentation,
  ReconcileCapability,
  SubscriptionStatus,
  WebhookCapability,
} from "../core/types.ts";
import {
  ProviderLookupError,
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
import { type PaddleApiClient, PaddleNotFoundError } from "./client.ts";
import { verifyPaddleWebhookSignature } from "./signature.ts";

function extractPaddleHttpStatus(err: unknown): number | null {
  if (err instanceof PaddleNotFoundError) return 404;
  if (err instanceof Error) {
    const match = /\bHTTP\s+(\d{3})\b/.exec(err.message);
    if (match) return Number(match[1]);
  }
  return null;
}

export interface PaddleAdapterLogger {
  info: (msg: string, meta?: Record<string, unknown>) => void;
}

export interface PaddleAdapterOptions {
  webhookSecret: string;
  livemode?: boolean;
  toleranceSeconds?: number;
  nowSeconds?: number;
  apiClient?: PaddleApiClient;
  logger?: PaddleAdapterLogger;
  onCustomerResolved?: (params: {
    userId: string;
    providerCustomerId: string;
    livemode: boolean;
  }) => Promise<void> | void;
}

function parseSignedPaddleIntegerCents(value: unknown, fieldName: string): number {
  if (typeof value === "number" && Number.isInteger(value) && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    const parsed = parseInt(value.trim(), 10);
    if (Number.isSafeInteger(parsed)) {
      return parsed;
    }
  }
  throw new ValidationError(`${fieldName} must be an integer cents value`, fieldName);
}

function parsePaddleIntegerCents(value: unknown, fieldName: string): number {
  return validateIntegerCents(parseSignedPaddleIntegerCents(value, fieldName), fieldName);
}

function parseItemQuantity(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    const parsed = parseInt(value.trim(), 10);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

function classifyNonPositiveLineItems(
  data: Record<string, unknown>,
  details: Record<string, unknown>
): "zero_quantity_line_item" | "no_positive_line_item" | null {
  const rawItems = Array.isArray(data.items)
    ? data.items
    : Array.isArray(details.line_items)
      ? details.line_items
      : null;
  if (!rawItems || rawItems.length === 0) {
    return null;
  }
  let hasPositive = false;
  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) continue;
    const qty = parseItemQuantity((rawItem as Record<string, unknown>).quantity);
    if (qty === null) continue;
    if (qty === 0) {
      return "zero_quantity_line_item";
    }
    if (qty > 0) {
      hasPositive = true;
    }
  }
  return hasPositive ? null : "no_positive_line_item";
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
  readonly checkout?: CheckoutCapability;
  readonly manage?: ManageCapability;
  readonly reconcile?: ReconcileCapability;
  private readonly webhookSecret: string;
  private readonly livemode: boolean;
  private readonly toleranceSeconds?: number;
  private readonly nowSeconds?: number;
  private readonly apiClient?: PaddleApiClient;
  private readonly logger: PaddleAdapterLogger;
  private readonly onCustomerResolved?: PaddleAdapterOptions["onCustomerResolved"];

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
    this.apiClient = options.apiClient;
    this.logger = options.logger ?? {
      info: (msg, meta) => console.info(JSON.stringify({ level: "info", msg, ...meta })),
    };
    this.onCustomerResolved = options.onCustomerResolved;

    const caps = new Set<Capability>(["webhook"]);
    this.webhook = {
      verifyAndNormalize: (rawBody: string, headers: Headers) =>
        this.verifyAndNormalizeInternal(rawBody, headers),
    };
    if (this.apiClient) {
      caps.add("checkout");
      this.checkout = {
        createCheckout: (req: CheckoutRequest) => this.createCheckoutInternal(req),
      };
      caps.add("manage");
      this.manage = {
        cancel: (subId, mode) => this.cancelInternal(subId, mode),
        resume: (subId) => this.resumeInternal(subId),
        changePlan: (subId, newProviderPriceId, timing) =>
          this.changePlanInternal(subId, newProviderPriceId, timing),
        managementLinks: (
          subId: string,
          customerId: string,
          options?: { returnUrl?: string; flowType?: "subscription_cancel" | "subscription_update" }
        ) => this.managementLinksInternal(subId, customerId, options),
      } as ManageCapability;
      caps.add("reconcile");
      this.reconcile = {
        getSubscription: (subId) => this.getSubscriptionInternal(subId),
        getPayment: (paymentRef) => this.getPaymentInternal(paymentRef),
      };
    }
    this.capabilities = caps;
  }

  private async getSubscriptionInternal(
    subId: string
  ): Promise<NormalizedSubscriptionDetails | null> {
    if (!this.apiClient) {
      throw new ProviderLookupError("Paddle API client is not configured");
    }
    try {
      const sub = await this.apiClient.getSubscription(subId);
      const normStatus = mapPaddleSubscriptionStatus(sub.status);
      if (!normStatus) {
        throw new ValidationError(
          `Unsupported Paddle subscription status '${sub.status}'`,
          "status"
        );
      }
      return {
        providerSubscriptionId: sub.id,
        providerCustomerId: sub.customer_id,
        providerPriceId: sub.priceId ?? null,
        status: normStatus,
        currentPeriodStart: sub.current_billing_period?.starts_at ?? null,
        currentPeriodEnd: sub.current_billing_period?.ends_at ?? null,
        cancelAtPeriodEnd: sub.scheduled_change?.action === "cancel",
        canceledAt: sub.canceled_at ?? null,
      };
    } catch (err) {
      if (err instanceof PaddleNotFoundError) return null;
      throw err;
    }
  }

  private async getPaymentInternal(paymentRef: string): Promise<NormalizedPaymentDetails | null> {
    if (!this.apiClient) {
      throw new ProviderLookupError("Paddle API client is not configured");
    }
    try {
      const txn = await this.apiClient.getTransaction(paymentRef);
      // Only settled Paddle transactions ("completed" or "paid") represent completed payments.
      // Unsettled statuses ("draft", "ready", "billed", "canceled", "past_due") return null so
      // reconcile never prematurely marks an unpaid/abandoned transaction as paid.
      if (txn.status !== "completed" && txn.status !== "paid") {
        return null;
      }
      if (txn.grand_total_cents === null || txn.grand_total_cents === undefined) {
        throw new ValidationError(
          `Paddle transaction '${txn.id}' is missing or invalid details.totals.grand_total`,
          "details.totals.grand_total"
        );
      }
      if (txn.grand_total_tax_cents === null || txn.grand_total_tax_cents === undefined) {
        throw new ValidationError(
          `Paddle transaction '${txn.id}' is missing or invalid details.totals.grand_total_tax`,
          "details.totals.grand_total_tax"
        );
      }
      if (txn.grand_total_cents <= 0 || txn.grand_total_tax_cents < 0) {
        return null;
      }
      const amountCents = validateIntegerCents(txn.grand_total_cents, "details.totals.grand_total");
      const taxCents = validateIntegerCents(
        txn.grand_total_tax_cents,
        "details.totals.grand_total_tax"
      );
      const currency = validateIsoCurrency(txn.currency_code ?? "", "currency_code");
      const customData = txn.custom_data ?? {};
      const menuId = optionalUuid(customData.menu_id) ?? optionalUuid(customData.menuId);
      return {
        providerSessionId: txn.id,
        providerPaymentRef: txn.id,
        providerSubscriptionId: txn.subscription_id ?? null,
        amountCents,
        taxCents,
        currency,
        menuId,
      };
    } catch (err) {
      if (err instanceof PaddleNotFoundError) return null;
      throw err;
    }
  }

  private async cancelInternal(subId: string, mode: "period_end" | "immediately"): Promise<void> {
    if (!this.apiClient) {
      throw new ProviderLookupError("Paddle API client is not configured");
    }
    const effectiveFrom = mode === "immediately" ? "immediately" : "next_billing_period";
    await this.apiClient.cancelSubscription(subId, effectiveFrom);
  }

  private async resumeInternal(subId: string): Promise<void> {
    if (!this.apiClient) {
      throw new ProviderLookupError("Paddle API client is not configured");
    }
    const sub = await this.apiClient.getSubscription(subId);
    if (sub.status === "canceled") {
      throw new ValidationError(
        `Paddle subscription '${subId}' is already canceled`,
        "subscription_canceled"
      );
    }
    if (sub.scheduled_change?.action === "cancel") {
      await this.apiClient.updateSubscription(subId, { scheduled_change: null });
    }
  }

  private async changePlanInternal(
    subId: string,
    newProviderPriceId: string,
    timing: "now_prorated" | "next_renewal"
  ): Promise<void> {
    if (!this.apiClient) {
      throw new ProviderLookupError("Paddle API client is not configured");
    }
    if (timing === "next_renewal") {
      throw new ValidationError(
        "Paddle subscription downgrade is not supported directly",
        "paddle_downgrade_unsupported"
      );
    }
    await this.apiClient.changeSubscriptionPrice(subId, newProviderPriceId, "prorated_immediately");
  }

  private async managementLinksInternal(
    subId: string,
    customerId: string,
    options?: { returnUrl?: string; flowType?: "subscription_cancel" | "subscription_update" }
  ): Promise<{
    updatePaymentUrl?: string;
    portalUrl?: string;
    cancelUrl?: string;
    updatePaymentTransactionId?: string;
    presentation?: "overlay" | "redirect";
    source: "update_transaction" | "portal_session" | "management_urls";
  }> {
    if (!this.apiClient) {
      throw new ProviderLookupError("Paddle API client is not configured");
    }
    if (options?.flowType !== "subscription_cancel") {
      // Primary (P3-WP07): $0 update-payment-method transaction -> opens our /checkout/paddle overlay.
      if (this.apiClient.getUpdatePaymentMethodTransaction) {
        try {
          const txn = await this.apiClient.getUpdatePaymentMethodTransaction(subId);
          if (txn?.transactionId) {
            return {
              updatePaymentTransactionId: txn.transactionId,
              updatePaymentUrl: txn.checkoutUrl ?? undefined,
              portalUrl: txn.checkoutUrl ?? undefined,
              presentation: "overlay",
              source: "update_transaction",
            };
          }
          this.logger.info("paddle_update_payment_method_tx_failed", {
            tag: "paddle_update_payment_method_tx_failed",
            httpStatus: 404,
          });
        } catch (err) {
          this.logger.info("paddle_update_payment_method_tx_failed", {
            tag: "paddle_update_payment_method_tx_failed",
            httpStatus: extractPaddleHttpStatus(err),
          });
          // Fall through to pre-authenticated portal session fallback.
        }
      }
      // Fallback (P3-WP07): pre-authenticated customer portal session (no email magic link).
      if (customerId && this.apiClient.createCustomerPortalSession) {
        try {
          const session = await this.apiClient.createCustomerPortalSession(customerId, [subId]);
          const sessionUrl = session?.updatePaymentMethodUrl ?? session?.overviewUrl ?? undefined;
          if (sessionUrl) {
            return {
              updatePaymentUrl: sessionUrl,
              portalUrl: sessionUrl,
              presentation: "redirect",
              source: "portal_session",
            };
          }
          this.logger.info("paddle_portal_session_failed", {
            tag: "paddle_portal_session_failed",
            httpStatus: 404,
          });
        } catch (err) {
          this.logger.info("paddle_portal_session_failed", {
            tag: "paddle_portal_session_failed",
            httpStatus: extractPaddleHttpStatus(err),
          });
          // Fall through to subscription management_urls.
        }
      }
    }
    const sub = await this.apiClient.getSubscription(subId);
    const updatePaymentUrl = sub.management_urls.update_payment_method ?? undefined;
    const cancelUrl = sub.management_urls.cancel ?? undefined;
    const portalUrl =
      options?.flowType === "subscription_cancel"
        ? (cancelUrl ?? updatePaymentUrl)
        : (updatePaymentUrl ?? cancelUrl);
    return {
      updatePaymentUrl,
      cancelUrl,
      portalUrl,
      presentation: "redirect",
      source: "management_urls",
    };
  }

  private async createCheckoutInternal(
    req: CheckoutRequest
  ): Promise<{ providerSessionId: string; presentation: Presentation }> {
    if (!this.apiClient) {
      throw new ProviderLookupError("Paddle API client is not configured");
    }
    const priceId = req.providerPriceId?.trim();
    if (!priceId) {
      throw new ValidationError("providerPriceId is required", "providerPriceId");
    }
    if (req.kind === "menu_pass" && (!req.menuId || req.menuId.trim().length === 0)) {
      throw new ValidationError("menuId is required for menu_pass checkout", "menuId");
    }

    let customerId = req.providerCustomerId?.trim() || "";
    if (!customerId) {
      const email = req.email?.trim() || "";
      if (!email) {
        throw new ValidationError(
          "email is required to create or look up a Paddle customer",
          "email"
        );
      }
      const existing = await this.apiClient.findCustomerByEmail(email);
      const customer = existing ?? (await this.apiClient.createCustomer({ email }));
      customerId = customer.id;
    }

    if (this.onCustomerResolved) {
      await this.onCustomerResolved({
        userId: req.userId,
        providerCustomerId: customerId,
        livemode: this.livemode,
      });
    }

    const customData: Record<string, string> = {
      user_id: req.userId,
      payment_id: req.paymentId,
      kind: req.kind,
    };
    if (req.kind === "menu_pass" && req.menuId) {
      customData.menu_id = req.menuId;
    }

    const txn = await this.apiClient.createTransaction({
      priceId,
      customerId,
      customData,
    });
    const checkoutUrl = txn.checkout?.url?.trim() ?? "";
    if (!checkoutUrl) {
      throw new ProviderLookupError("Paddle transaction response missing checkout.url");
    }

    return {
      providerSessionId: txn.id,
      presentation: { type: "redirect", url: checkoutUrl },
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
      const origin = typeof data.origin === "string" ? data.origin : "";
      const signedGrandTotal = parseSignedPaddleIntegerCents(
        totals.grand_total,
        "details.totals.grand_total"
      );
      const signedGrandTotalTax = parseSignedPaddleIntegerCents(
        totals.grand_total_tax,
        "details.totals.grand_total_tax"
      );
      const signedTotal =
        totals.total !== undefined && totals.total !== null
          ? parseSignedPaddleIntegerCents(totals.total, "details.totals.total")
          : null;
      const currency = validateIsoCurrency(
        typeof data.currency_code === "string" ? data.currency_code : "",
        "currency_code"
      );

      const lineIssue = classifyNonPositiveLineItems(data, details);
      const nonChargeReason =
        lineIssue ??
        (signedGrandTotal < 0 || (signedTotal !== null && signedTotal < 0)
          ? "negative_total"
          : signedGrandTotal === 0 || (signedTotal !== null && signedTotal === 0)
            ? "zero_total"
            : signedGrandTotalTax < 0
              ? "negative_tax"
              : null);

      if (nonChargeReason) {
        // Non-charge Paddle transactions (proration credits, Edit billing date, net-zero changes)
        // map to unknown with a PII-free reason code so they are stored as ignored rather than HTTP 500.
        this.logger.info("Paddle non-charge transaction.completed mapped to unknown", {
          tag: "PADDLE_EVENT_IGNORED",
          provider: this.provider,
          livemode,
          providerEventId,
          eventType,
          origin: origin || null,
          reason: nonChargeReason,
        });
        return {
          provider: this.provider,
          providerEventId,
          type: "unknown",
          livemode,
          occurredAt,
        };
      }

      const amountCents = validateIntegerCents(signedGrandTotal, "details.totals.grand_total");
      const taxCents = validateIntegerCents(signedGrandTotalTax, "details.totals.grand_total_tax");
      const subId = typeof data.subscription_id === "string" ? data.subscription_id : null;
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

    if (eventType === "transaction.payment_failed") {
      const origin = typeof data.origin === "string" ? data.origin : "";
      const subId =
        typeof data.subscription_id === "string" && data.subscription_id.trim().length > 0
          ? data.subscription_id.trim()
          : null;
      const isCheckoutOrigin = (origin === "api" || origin === "web") && subId === null;
      if (!isCheckoutOrigin) {
        // Non-checkout payment failures (renewals, plan updates, subscription charges) are tracked
        // via subscription.past_due / subscription.updated rather than checkout.failed.
        this.logger.info("Paddle non-checkout transaction.payment_failed mapped to unknown", {
          tag: "PADDLE_EVENT_IGNORED",
          provider: this.provider,
          livemode,
          providerEventId,
          eventType,
          origin: origin || null,
          reason: "non_checkout_payment_failed",
        });
        return {
          provider: this.provider,
          providerEventId,
          type: "unknown",
          livemode,
          occurredAt,
        };
      }
      const txnId =
        typeof data.id === "string" && data.id.trim().length > 0 ? data.id.trim() : null;
      const details = (data.details as Record<string, unknown>) ?? {};
      const totals = (details.totals as Record<string, unknown>) ?? {};
      const signedFailedTotal =
        totals.total !== undefined && totals.total !== null
          ? parseSignedPaddleIntegerCents(totals.total, "details.totals.total")
          : null;
      const amountCents =
        signedFailedTotal !== null && signedFailedTotal >= 0
          ? validateIntegerCents(signedFailedTotal, "details.totals.total")
          : null;
      const currency =
        typeof data.currency_code === "string" && data.currency_code.trim().length > 0
          ? validateIsoCurrency(data.currency_code, "currency_code")
          : null;
      const menuId = optionalUuid(customData.menu_id) ?? optionalUuid(customData.menuId);

      return {
        provider: this.provider,
        providerEventId,
        type: "checkout.failed",
        livemode,
        occurredAt,
        userId,
        providerCustomerId,
        payment: {
          providerSessionId: txnId,
          providerPaymentRef: txnId,
          providerSubscriptionId: null,
          amountCents,
          currency,
          menuId,
        },
      };
    }

    if (
      eventType === "subscription.created" ||
      eventType === "subscription.activated" ||
      eventType === "subscription.updated" ||
      eventType === "subscription.past_due"
    ) {
      const normStatus =
        eventType === "subscription.past_due"
          ? (mapPaddleSubscriptionStatus(data.status) ?? "past_due")
          : mapPaddleSubscriptionStatus(data.status);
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
            providerSubscriptionId:
              typeof data.subscription_id === "string" && data.subscription_id.trim().length > 0
                ? data.subscription_id.trim()
                : null,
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
