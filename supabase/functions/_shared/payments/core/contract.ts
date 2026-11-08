/** ## Modification Guide: runtime-independent neutral payment event schema validation, DB ingest parameter mapping, and event type assertions. */
// PROVISIONAL, not frozen until P1-WP06 freeze

import {
  type NormalizedPaymentEvent,
  type IngestPaymentEventParams,
  NORMALIZED_EVENT_TYPES,
  SUPPORTED_PAYMENT_PROVIDERS,
} from "./types.ts";
import { ValidationError } from "./errors.ts";

export const PAYMENT_CONTRACT_VERSION = 1;

const ISO_4217_REGEX = /^[A-Z]{3}$/;
const ISO_8601_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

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
 * Table-driven per-event validation derived from database branches in public.apply_payment_event:
 * - checkout.completed (0038:215): requires payment with providerSessionId or providerPaymentRef, amountCents, currency
 * - checkout.failed, checkout.expired (0038:275): requires payment with providerSessionId or providerPaymentRef
 * - payment.succeeded (0038:284): requires payment with providerPaymentRef, amountCents, currency
 * - subscription.created, subscription.updated (0038:304): requires subscription with providerSubscriptionId, providerPriceId
 * - subscription.canceled (0038:370): requires subscription with providerSubscriptionId
 * - payment.refunded (0038:387): requires payment with providerPaymentRef or providerSessionId
 * - payment.disputed (0038:456): requires payment with providerPaymentRef or providerSessionId
 * - payment.dispute_resolved (0038:496): requires payment with providerPaymentRef or providerSessionId
 * - unknown (0038:504): no mandatory fields (status set to ignored)
 */
export function validateEventPayloadForType(event: NormalizedPaymentEvent): void {
  switch (event.type) {
    case "checkout.completed": {
      if (!event.payment) {
        throw new ValidationError("checkout.completed requires payment details", "payment");
      }
      const { providerSessionId, providerPaymentRef, amountCents, currency } = event.payment;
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
      break;
    }
    case "subscription.created":
    case "subscription.updated": {
      if (!event.subscription) {
        throw new ValidationError(`${event.type} requires subscription details`, "subscription");
      }
      const { providerSubscriptionId, providerPriceId } = event.subscription;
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
    case "payment.refunded":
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
 * Converts a validated NormalizedPaymentEvent into 1:1 parameter object
 * matching the database function public.ingest_payment_event:
 * (p_provider, p_provider_event_id, p_livemode, p_raw, p_normalized)
 *
 * p_raw must be explicitly provided (purged after 90 days per retention policy)
 * while p_normalized retains permanent audit structured facts.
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
    p_normalized: event,
  };
}
