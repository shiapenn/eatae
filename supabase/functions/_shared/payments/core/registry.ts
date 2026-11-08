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
  AdapterCapabilityMismatchError,
  AdapterNotFoundError,
  CapabilityNotSupportedError,
  ProviderNotSupportedError,
} from "./errors.ts";

const CAPABILITY_MEMBER_MAP: readonly [Capability, keyof PaymentAdapter][] = [
  ["checkout", "checkout"],
  ["webhook", "webhook"],
  ["manage", "manage"],
  ["refund", "refund"],
  ["reconcile", "reconcile"],
] as const;

export class PaymentAdapterRegistry {
  private readonly adapters = new Map<PaymentProvider, PaymentAdapter>();

  register(adapter: PaymentAdapter): void {
    if (!SUPPORTED_PAYMENT_PROVIDERS.includes(adapter.provider)) {
      throw new ProviderNotSupportedError(adapter.provider);
    }
    if (this.adapters.has(adapter.provider)) {
      throw new AdapterAlreadyRegisteredError(adapter.provider);
    }

    // Enforce strict bidirectional agreement between declared capabilities and adapter members
    for (const [capability, member] of CAPABILITY_MEMBER_MAP) {
      const hasCapability = adapter.capabilities.has(capability);
      const hasMember = adapter[member] !== undefined && adapter[member] !== null;

      if (hasCapability && !hasMember) {
        throw new AdapterCapabilityMismatchError(
          adapter.provider,
          `Capability '${capability}' is declared in capabilities set but adapter.${member} is not implemented`
        );
      }
      if (!hasCapability && hasMember) {
        throw new AdapterCapabilityMismatchError(
          adapter.provider,
          `Adapter member '${member}' is implemented but capability '${capability}' is not declared in capabilities set`
        );
      }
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
