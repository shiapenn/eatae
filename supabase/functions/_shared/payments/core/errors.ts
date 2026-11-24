/** ## Modification Guide: typed payment error hierarchy for validation, missing adapters, and capability mismatches. */
// PROVISIONAL, not frozen until P1-WP06 freeze

export class PaymentError extends Error {
  readonly code: string;

  constructor(message: string, code = "PAYMENT_ERROR") {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
  }
}

export class ValidationError extends PaymentError {
  readonly field?: string;

  constructor(message: string, field?: string) {
    super(message, "VALIDATION_ERROR");
    this.field = field;
  }
}

export class ProviderNotSupportedError extends PaymentError {
  readonly provider: string;

  constructor(provider: string) {
    super(`Provider '${provider}' is not supported`, "PROVIDER_NOT_SUPPORTED");
    this.provider = provider;
  }
}

export class AdapterAlreadyRegisteredError extends PaymentError {
  readonly provider: string;

  constructor(provider: string) {
    super(`Adapter for provider '${provider}' is already registered`, "ADAPTER_ALREADY_REGISTERED");
    this.provider = provider;
  }
}

export class AdapterNotFoundError extends PaymentError {
  readonly provider: string;

  constructor(provider: string) {
    super(`Adapter for provider '${provider}' was not found in registry`, "ADAPTER_NOT_FOUND");
    this.provider = provider;
  }
}

export class CapabilityNotSupportedError extends PaymentError {
  readonly provider: string;
  readonly capability: string;

  constructor(provider: string, capability: string) {
    super(
      `Capability '${capability}' is not supported by adapter for provider '${provider}'`,
      "CAPABILITY_NOT_SUPPORTED"
    );
    this.provider = provider;
    this.capability = capability;
  }
}

export class AdapterCapabilityMismatchError extends PaymentError {
  readonly provider: string;
  readonly mismatch: string;

  constructor(provider: string, mismatch: string) {
    super(
      `Adapter capability mismatch for provider '${provider}': ${mismatch}`,
      "ADAPTER_CAPABILITY_MISMATCH"
    );
    this.provider = provider;
    this.mismatch = mismatch;
  }
}

export type SignatureVerificationFailureReason =
  "header_missing" | "header_malformed" | "timestamp_out_of_tolerance" | "hmac_mismatch";

export class SignatureVerificationError extends PaymentError {
  readonly reason?: SignatureVerificationFailureReason;

  constructor(
    message = "Webhook signature verification failed",
    reason?: SignatureVerificationFailureReason
  ) {
    super(message, "SIGNATURE_VERIFICATION_FAILED");
    this.reason = reason;
  }
}

export class ProviderLookupError extends PaymentError {
  readonly paymentIntentId?: string;

  constructor(message: string, paymentIntentId?: string) {
    super(message, "PROVIDER_LOOKUP_ERROR");
    this.paymentIntentId = paymentIntentId;
  }
}

export class EnvironmentMismatchError extends PaymentError {
  readonly expectedLivemode: boolean;
  readonly actualLivemode: boolean;

  constructor(message: string, expectedLivemode?: boolean, actualLivemode?: boolean) {
    super(message, "ENVIRONMENT_MISMATCH");
    this.expectedLivemode = expectedLivemode ?? false;
    this.actualLivemode = actualLivemode ?? false;
  }
}
