/** ## Modification Guide: runtime-independent neutral payment event schema validation, DB ingest parameter mapping, and event type assertions. */
// PROVISIONAL, not frozen until P1-WP06 freeze

import {
  type NormalizedPaymentEvent,
  type NormalizedPaymentDetails,
  type NormalizedSubscriptionDetails,
  type IngestPaymentEventParams,
  type SubscriptionStatus,
  ALLOWED_SUBSCRIPTION_STATUSES,
  NORMALIZED_EVENT_TYPES,
  SUPPORTED_PAYMENT_PROVIDERS,
} from "./types.ts";
import { ValidationError } from "./errors.ts";

export const PAYMENT_CONTRACT_VERSION = 1;
export { ALLOWED_SUBSCRIPTION_STATUSES, type SubscriptionStatus };

const ISO_4217_REGEX = /^[A-Z]{3}$/;
const ISO_8601_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validates that an amount is a non-negative integer number of cents
 * consistent with database CHECK constraints (0036:53, 0036:178-183).
 */
export function validateIntegerCents(amount: unknown, fieldName = "amountCents"): number {
  if (
    typeof amount !== "number" ||
    !Number.isInteger(amount) ||
    !Number.isFinite(amount) ||
    amount < 0
  ) {
    throw new ValidationError(
      `${fieldName} must be a non-negative integer number of cents`,
      fieldName
    );
  }
  return amount;
}

/**
 * Validates that a currency code is a 3-letter uppercase ISO 4217 code.
 * Lowercase strings are rejected without silent coercion.
 */
export function validateIsoCurrency(currency: unknown, fieldName = "currency"): string {
  if (typeof currency !== "string" || !ISO_4217_REGEX.test(currency)) {
    throw new ValidationError(
      `${fieldName} must be a valid 3-letter uppercase ISO 4217 code`,
      fieldName
    );
  }
  return currency;
}

/**
 * Validates that an occurredAt string matches strict ISO 8601 representation and parses as a valid date.
 */
export function validateOccurredAt(occurredAt: unknown, fieldName = "occurredAt"): string {
  if (
    typeof occurredAt !== "string" ||
    !ISO_8601_REGEX.test(occurredAt) ||
    isNaN(Date.parse(occurredAt))
  ) {
    throw new ValidationError(`${fieldName} must be a valid ISO 8601 timestamp string`, fieldName);
  }
  return occurredAt;
}

/**
 * Validates that an ID is a properly formatted canonical UUID string.
 * Prevents runtime SQL cast failures for (v_norm->>'userId')::uuid and (v_payment->>'menuId')::uuid.
 */
export function validateUuid(id: unknown, fieldName: string): string {
  if (typeof id !== "string" || !UUID_REGEX.test(id)) {
    throw new ValidationError(`${fieldName} must be a valid UUID string`, fieldName);
  }
  return id;
}

/**
 * Table-driven per-event validation derived from database branches and table constraints in 0036 & 0038:
 * - (a) Customer identification: checkout.completed (0038:253), payment.succeeded (0038:286),
 *       subscription.created/updated (0038:349) raise unknown_customer if v_user_id IS NULL and no
 *       payment_customers mapping exists; events must supply userId or providerCustomerId.
 * - (b) Subscription lifecycle: subscription.created/updated require status (0036:107),
 *       cancelAtPeriodEnd (0036:110), currentPeriodStart, and currentPeriodEnd (0038:357 ends_at).
 * - (c) Refund amount: payment.refunded requires positive refunded amount (0036:181, 0038:400).
 * - (d) Menu pass entitlement: checkout.completed for one-time purchases (no providerSubscriptionId)
 *       requires menuId so public.entitlements can be granted (0038:244, 267).
 */
export function validateEventPayloadForType(event: NormalizedPaymentEvent): void {
  // Validate UUID strings when present across all events
  if (event.userId !== undefined && event.userId !== null) {
    validateUuid(event.userId, "userId");
  }
  if (event.payment?.menuId !== undefined && event.payment.menuId !== null) {
    validateUuid(event.payment.menuId, "payment.menuId");
  }

  // Customer linkage check: events creating payments/subscriptions raise unknown_customer without user linkage
  const hasCustomerLinkage = Boolean(
    (event.userId && event.userId.trim() !== "") ||
    (event.providerCustomerId && event.providerCustomerId.trim() !== "") ||
    (event.subscription?.providerCustomerId && event.subscription.providerCustomerId.trim() !== "")
  );

  switch (event.type) {
    case "checkout.completed": {
      if (!event.payment) {
        throw new ValidationError("checkout.completed requires payment details", "payment");
      }
      const {
        providerSessionId,
        providerPaymentRef,
        amountCents,
        currency,
        providerSubscriptionId,
        menuId,
      } = event.payment;

      if (!providerSessionId && !providerPaymentRef) {
        throw new ValidationError(
          "checkout.completed requires providerSessionId or providerPaymentRef",
          "payment.providerSessionId"
        );
      }
      if (amountCents === undefined || amountCents === null) {
        throw new ValidationError("checkout.completed requires amountCents", "payment.amountCents");
      }
      if (!currency) {
        throw new ValidationError("checkout.completed requires currency", "payment.currency");
      }
      // In 0038:253-254, checkout.completed raises unknown_customer (P0002) if v_user_id is NULL when writing payments/entitlements.
      if (!hasCustomerLinkage) {
        throw new ValidationError(
          "checkout.completed requires userId or providerCustomerId for customer association",
          "userId"
        );
      }

      // One-off Menu Pass checkouts require menuId to grant entitlement (0038:244, 267)
      const isSubscriptionCheckout = Boolean(
        providerSubscriptionId || event.subscription?.providerSubscriptionId
      );
      if (!isSubscriptionCheckout && !menuId) {
        throw new ValidationError(
          "checkout.completed for menu_pass requires menuId",
          "payment.menuId"
        );
      }
      break;
    }
    case "checkout.failed":
    case "checkout.expired": {
      if (!event.payment) {
        throw new ValidationError(`${event.type} requires payment details`, "payment");
      }
      const { providerSessionId, providerPaymentRef } = event.payment;
      if (!providerSessionId && !providerPaymentRef) {
        throw new ValidationError(
          `${event.type} requires providerSessionId or providerPaymentRef`,
          "payment.providerSessionId"
        );
      }
      break;
    }
    case "payment.succeeded": {
      if (!event.payment) {
        throw new ValidationError("payment.succeeded requires payment details", "payment");
      }
      const { providerPaymentRef, amountCents, currency } = event.payment;
      if (!providerPaymentRef) {
        throw new ValidationError(
          "payment.succeeded requires providerPaymentRef",
          "payment.providerPaymentRef"
        );
      }
      if (amountCents === undefined || amountCents === null) {
        throw new ValidationError("payment.succeeded requires amountCents", "payment.amountCents");
      }
      if (!currency) {
        throw new ValidationError("payment.succeeded requires currency", "payment.currency");
      }
      // In 0038:286-287, payment.succeeded raises unknown_customer (P0002) if v_user_id is NULL when recording payment row.
      if (!hasCustomerLinkage) {
        throw new ValidationError(
          "payment.succeeded requires userId or providerCustomerId for customer association",
          "userId"
        );
      }
      break;
    }
    case "subscription.created":
    case "subscription.updated": {
      if (!event.subscription) {
        throw new ValidationError(`${event.type} requires subscription details`, "subscription");
      }
      const {
        providerSubscriptionId,
        providerPriceId,
        status,
        cancelAtPeriodEnd,
        currentPeriodStart,
        currentPeriodEnd,
      } = event.subscription;

      if (!providerSubscriptionId || providerSubscriptionId.trim() === "") {
        throw new ValidationError(
          `${event.type} requires providerSubscriptionId`,
          "subscription.providerSubscriptionId"
        );
      }
      if (!providerPriceId || providerPriceId.trim() === "") {
        throw new ValidationError(
          `${event.type} requires providerPriceId`,
          "subscription.providerPriceId"
        );
      }
      if (
        !status ||
        typeof status !== "string" ||
        !ALLOWED_SUBSCRIPTION_STATUSES.includes(status as SubscriptionStatus)
      ) {
        throw new ValidationError(
          `${event.type} requires valid subscription status (${ALLOWED_SUBSCRIPTION_STATUSES.join(", ")})`,
          "subscription.status"
        );
      }
      if (typeof cancelAtPeriodEnd !== "boolean") {
        throw new ValidationError(
          `${event.type} requires cancelAtPeriodEnd boolean`,
          "subscription.cancelAtPeriodEnd"
        );
      }

      // In 0038:349, unknown_customer is raised only when status IN ('active', 'trialing', 'past_due').
      // In 0036:109-110, current_period_start and current_period_end are nullable columns;
      // in 0038:355-357, entitlement starts_at/ends_at are granted only when status IN ('active', 'trialing', 'past_due').
      const isActiveOrTrialingOrPastDue =
        status === "active" || status === "trialing" || status === "past_due";

      if (isActiveOrTrialingOrPastDue) {
        if (!hasCustomerLinkage) {
          throw new ValidationError(
            `${event.type} with status '${status}' requires userId or providerCustomerId for customer association (0038:349)`,
            "userId"
          );
        }
        if (!currentPeriodStart) {
          throw new ValidationError(
            `${event.type} with status '${status}' requires currentPeriodStart timestamp`,
            "subscription.currentPeriodStart"
          );
        }
        validateOccurredAt(currentPeriodStart, "subscription.currentPeriodStart");
        if (!currentPeriodEnd) {
          throw new ValidationError(
            `${event.type} with status '${status}' requires currentPeriodEnd timestamp`,
            "subscription.currentPeriodEnd"
          );
        }
        validateOccurredAt(currentPeriodEnd, "subscription.currentPeriodEnd");
      } else {
        // Optional timestamps when present must still be valid ISO 8601
        if (currentPeriodStart) {
          validateOccurredAt(currentPeriodStart, "subscription.currentPeriodStart");
        }
        if (currentPeriodEnd) {
          validateOccurredAt(currentPeriodEnd, "subscription.currentPeriodEnd");
        }
      }
      break;
    }
    case "subscription.canceled": {
      const subId =
        event.subscription?.providerSubscriptionId || event.payment?.providerSubscriptionId;
      if (!subId || subId.trim() === "") {
        throw new ValidationError(
          "subscription.canceled requires providerSubscriptionId",
          "subscription.providerSubscriptionId"
        );
      }
      break;
    }
    case "payment.refunded": {
      if (!event.payment) {
        throw new ValidationError("payment.refunded requires payment details", "payment");
      }
      const { providerPaymentRef, providerSessionId, amountCents } = event.payment;
      if (!providerPaymentRef && !providerSessionId) {
        throw new ValidationError(
          "payment.refunded requires providerPaymentRef or providerSessionId",
          "payment.providerPaymentRef"
        );
      }
      // Note: amountCents is the refunded amount (SQL 404/421); refundedAmountCents alone is not accepted by SQL.
      // In 0038:404 and 0038:421, apply_payment_event sets refunded_amount_cents from v_amount_cents
      // (extracted from payment.amountCents, NOT refundedAmountCents).
      // The validator requires amountCents > 0; refundedAmountCents alone is not accepted by SQL.
      if (typeof amountCents !== "number" || amountCents <= 0) {
        throw new ValidationError(
          "payment.refunded requires payment.amountCents > 0 (SQL apply_payment_event reads amountCents as refunded_amount_cents)",
          "payment.amountCents"
        );
      }
      break;
    }
    case "payment.disputed":
    case "payment.dispute_resolved": {
      if (!event.payment) {
        throw new ValidationError(`${event.type} requires payment details`, "payment");
      }
      const { providerPaymentRef, providerSessionId } = event.payment;
      if (!providerPaymentRef && !providerSessionId) {
        throw new ValidationError(
          `${event.type} requires providerPaymentRef or providerSessionId`,
          "payment.providerPaymentRef"
        );
      }
      break;
    }
    case "unknown":
      break;
  }
}

/**
 * Validates full NormalizedPaymentEvent constraints:
 * - provider is supported
 * - providerEventId is non-empty string
 * - livemode is boolean
 * - occurredAt is valid ISO timestamp
 * - amountCents/taxCents are non-negative integers if present
 * - currency is uppercase 3-letter ISO code if present
 * - type-specific required fields match apply_payment_event expectations
 */
export function validateNormalizedPaymentEvent(event: NormalizedPaymentEvent): void {
  if (!event || typeof event !== "object") {
    throw new ValidationError("event must be a non-null object", "event");
  }
  if (!SUPPORTED_PAYMENT_PROVIDERS.includes(event.provider)) {
    throw new ValidationError(`Unsupported provider: ${event.provider}`, "provider");
  }
  if (typeof event.providerEventId !== "string" || event.providerEventId.trim() === "") {
    throw new ValidationError("providerEventId must be a non-empty string", "providerEventId");
  }
  if (typeof event.livemode !== "boolean") {
    throw new ValidationError("livemode must be a boolean", "livemode");
  }
  validateOccurredAt(event.occurredAt);

  if (!NORMALIZED_EVENT_TYPES.includes(event.type)) {
    throw new ValidationError(`Invalid normalized event type: ${event.type}`, "type");
  }

  if (event.payment) {
    if (event.payment.amountCents !== undefined && event.payment.amountCents !== null) {
      validateIntegerCents(event.payment.amountCents, "payment.amountCents");
    }
    if (event.payment.taxCents !== undefined && event.payment.taxCents !== null) {
      validateIntegerCents(event.payment.taxCents, "payment.taxCents");
    }
    if (
      event.payment.refundedAmountCents !== undefined &&
      event.payment.refundedAmountCents !== null
    ) {
      validateIntegerCents(event.payment.refundedAmountCents, "payment.refundedAmountCents");
    }
    if (event.payment.currency) {
      validateIsoCurrency(event.payment.currency, "payment.currency");
    }
  }

  validateEventPayloadForType(event);
}

/**
 * Builds a sanitized NormalizedPaymentEvent containing strictly whitelisted contract fields.
 * Prevents raw payload leaks, undeclared properties, and prototype properties from entering the database jsonb.
 */
export function projectNormalizedPaymentEvent(
  event: NormalizedPaymentEvent
): NormalizedPaymentEvent {
  const projected: NormalizedPaymentEvent = {
    provider: event.provider,
    providerEventId: event.providerEventId,
    type: event.type,
    livemode: event.livemode,
    occurredAt: event.occurredAt,
  };

  if (event.userId !== undefined && event.userId !== null) {
    projected.userId = event.userId;
  }
  if (event.providerCustomerId !== undefined && event.providerCustomerId !== null) {
    projected.providerCustomerId = event.providerCustomerId;
  }

  if (event.payment) {
    const payment: NormalizedPaymentDetails = {};
    if (event.payment.providerSessionId !== undefined) {
      payment.providerSessionId = event.payment.providerSessionId;
    }
    if (event.payment.providerPaymentRef !== undefined) {
      payment.providerPaymentRef = event.payment.providerPaymentRef;
    }
    if (event.payment.providerSubscriptionId !== undefined) {
      payment.providerSubscriptionId = event.payment.providerSubscriptionId;
    }
    if (event.payment.menuId !== undefined) {
      payment.menuId = event.payment.menuId;
    }
    if (event.payment.amountCents !== undefined) {
      payment.amountCents = event.payment.amountCents;
    }
    if (event.payment.currency !== undefined) {
      payment.currency = event.payment.currency;
    }
    if (event.payment.taxCents !== undefined) {
      payment.taxCents = event.payment.taxCents;
    }
    if (event.payment.refundedAmountCents !== undefined) {
      payment.refundedAmountCents = event.payment.refundedAmountCents;
    }
    if (event.payment.refundId !== undefined) {
      payment.refundId = event.payment.refundId;
    }
    if (event.payment.reason !== undefined) {
      payment.reason = event.payment.reason;
    }
    if (event.payment.receiptUrl !== undefined) {
      payment.receiptUrl = event.payment.receiptUrl;
    }
    projected.payment = payment;
  }

  if (event.subscription) {
    const subscription: NormalizedSubscriptionDetails = {};
    if (event.subscription.providerSubscriptionId !== undefined) {
      subscription.providerSubscriptionId = event.subscription.providerSubscriptionId;
    }
    if (event.subscription.providerCustomerId !== undefined) {
      subscription.providerCustomerId = event.subscription.providerCustomerId;
    }
    if (event.subscription.providerPriceId !== undefined) {
      subscription.providerPriceId = event.subscription.providerPriceId;
    }
    if (event.subscription.status !== undefined) {
      subscription.status = event.subscription.status;
    }
    if (event.subscription.currentPeriodStart !== undefined) {
      subscription.currentPeriodStart = event.subscription.currentPeriodStart;
    }
    if (event.subscription.currentPeriodEnd !== undefined) {
      subscription.currentPeriodEnd = event.subscription.currentPeriodEnd;
    }
    if (event.subscription.cancelAtPeriodEnd !== undefined) {
      subscription.cancelAtPeriodEnd = event.subscription.cancelAtPeriodEnd;
    }
    if (event.subscription.canceledAt !== undefined) {
      subscription.canceledAt = event.subscription.canceledAt;
    }
    projected.subscription = subscription;
  }

  return projected;
}

/**
 * Converts a validated NormalizedPaymentEvent into 1:1 parameter object
 * matching the database function public.ingest_payment_event:
 * (p_provider, p_provider_event_id, p_livemode, p_raw, p_normalized)
 *
 * p_raw must be explicitly provided (purged after 90 days per retention policy).
 * p_normalized is strictly projected to contract whitelist fields.
 */
export function toIngestParams(
  event: NormalizedPaymentEvent,
  raw: unknown
): IngestPaymentEventParams {
  if (raw === undefined || raw === null) {
    throw new ValidationError("raw payload must be provided", "raw");
  }
  validateNormalizedPaymentEvent(event);
  return {
    p_provider: event.provider,
    p_provider_event_id: event.providerEventId,
    p_livemode: event.livemode,
    p_raw: raw,
    p_normalized: projectNormalizedPaymentEvent(event),
  };
}
