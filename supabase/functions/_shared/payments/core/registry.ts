/** ## Modification Guide: in-memory provider adapter registration, lookup, and capability requirement checking. */
// PROVISIONAL, not frozen until P1-WP06 freeze

import {
  type Capability,
  type PaymentAdapter,
  type PaymentProvider,
  SUPPORTED_PAYMENT_PROVIDERS,
} from "./types.ts";
import {
  AdapterAlreadyRegisteredError,
  AdapterNotFoundError,
  CapabilityNotSupportedError,
  ProviderNotSupportedError,
} from "./errors.ts";

export class PaymentAdapterRegistry {
  private readonly adapters = new Map<PaymentProvider, PaymentAdapter>();

  register(adapter: PaymentAdapter): void {
    if (!SUPPORTED_PAYMENT_PROVIDERS.includes(adapter.provider)) {
      throw new ProviderNotSupportedError(adapter.provider);
    }
    if (this.adapters.has(adapter.provider)) {
      throw new AdapterAlreadyRegisteredError(adapter.provider);
    }
    this.adapters.set(adapter.provider, adapter);
  }

  get(provider: PaymentProvider): PaymentAdapter {
    const adapter = this.adapters.get(provider);
    if (!adapter) {
      throw new AdapterNotFoundError(provider);
    }
    return adapter;
  }

  require(provider: PaymentProvider, capability: Capability): PaymentAdapter {
    const adapter = this.get(provider);
    if (!adapter.capabilities.has(capability)) {
      throw new CapabilityNotSupportedError(provider, capability);
    }
    return adapter;
  }

  has(provider: PaymentProvider): boolean {
    return this.adapters.has(provider);
  }

  list(): readonly PaymentAdapter[] {
    return Array.from(this.adapters.values());
  }

  clear(): void {
    this.adapters.clear();
  }
}
