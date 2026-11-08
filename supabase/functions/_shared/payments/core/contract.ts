/** ## Modification Guide: runtime-independent neutral payment core; frozen contract types and provider routing. */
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

/**
 * Validates that an amount is an integer number of cents (no fractions, non-negative if specified).
 */
export function validateIntegerCents(amount: unknown, fieldName = "amountCents"): number {
  if (typeof amount !== "number" || !Number.isInteger(amount) || !Number.isFinite(amount)) {
    throw new ValidationError(`${fieldName} must be an integer number of cents`, fieldName);
  }
  return amount;
}

/**
 * Validates that a currency code is a 3-letter uppercase ISO 4217 code.
 */
export function validateIsoCurrency(currency: unknown, fieldName = "currency"): string {
  if (typeof currency !== "string" || !ISO_4217_REGEX.test(currency.toUpperCase())) {
    throw new ValidationError(`${fieldName} must be a valid 3-letter ISO 4217 code`, fieldName);
  }
  return currency.toUpperCase();
}

/**
 * Validates that an occurredAt string is a valid ISO 8601 timestamp.
 */
export function validateOccurredAt(occurredAt: unknown, fieldName = "occurredAt"): string {
  if (typeof occurredAt !== "string" || isNaN(Date.parse(occurredAt))) {
    throw new ValidationError(`${fieldName} must be a valid ISO 8601 timestamp string`, fieldName);
  }
  return occurredAt;
}

/**
 * Validates full NormalizedPaymentEvent constraints:
 * - provider is supported
 * - providerEventId is non-empty string
 * - livemode is boolean
 * - occurredAt is valid ISO timestamp
 * - amountCents/taxCents are integers if present
 * - currency is 3-letter ISO code if present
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
}

/**
 * Converts a validated NormalizedPaymentEvent into 1:1 parameter object
 * matching the database function public.ingest_payment_event:
 * (p_provider, p_provider_event_id, p_livemode, p_raw, p_normalized)
 */
export function toIngestParams(event: NormalizedPaymentEvent): IngestPaymentEventParams {
  validateNormalizedPaymentEvent(event);
  return {
    p_provider: event.provider,
    p_provider_event_id: event.providerEventId,
    p_livemode: event.livemode,
    p_raw: event.raw ?? {},
    p_normalized: event,
  };
}
