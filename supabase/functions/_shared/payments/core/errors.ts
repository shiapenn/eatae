/** ## Modification Guide: runtime-independent neutral payment core; frozen contract types and provider routing. */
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

export class SignatureVerificationError extends PaymentError {
  constructor(message = "Webhook signature verification failed") {
    super(message, "SIGNATURE_VERIFICATION_FAILED");
  }
}
