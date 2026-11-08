/** ## Modification Guide: runtime-independent neutral payment core; frozen contract types and provider routing. */
// PROVISIONAL, not frozen until P1-WP06 freeze

import {
  type CheckoutRouteRequest,
  type CheckoutRouteDecision,
  type PaymentProvider,
  SUPPORTED_PAYMENT_PROVIDERS,
} from "./types.ts";
import { ProviderNotSupportedError, ValidationError } from "./errors.ts";
import { validateIntegerCents } from "./contract.ts";

export interface RouteRule {
  priority: number;
  provider: PaymentProvider;
  matches(req: CheckoutRouteRequest): boolean;
  reason: string;
}

/**
 * PaymentRouter determines provider selection based on configured routing rules
 * and optional caller override.
 */
export class PaymentRouter {
  private rules: RouteRule[] = [];

  constructor(rules?: RouteRule[]) {
    if (rules) {
      this.rules = [...rules].sort((a, b) => a.priority - b.priority);
    }
  }

  addRule(rule: RouteRule): void {
    if (!SUPPORTED_PAYMENT_PROVIDERS.includes(rule.provider)) {
      throw new ProviderNotSupportedError(rule.provider);
    }
    this.rules.push(rule);
    this.rules.sort((a, b) => a.priority - b.priority);
  }

  resolveRoute(request: CheckoutRouteRequest): CheckoutRouteDecision {
    if (!request.productKey || typeof request.productKey !== "string") {
      throw new ValidationError("productKey must be a non-empty string", "productKey");
    }
    validateIntegerCents(request.priceCents, "priceCents");

    // Explicit override takes precedence if supported
    if (request.providerOverride) {
      if (!SUPPORTED_PAYMENT_PROVIDERS.includes(request.providerOverride)) {
        throw new ProviderNotSupportedError(request.providerOverride);
      }
      return {
        provider: request.providerOverride,
        priority: 0,
        reason: "caller_override",
      };
    }

    // Match first passing rule in priority order
    for (const rule of this.rules) {
      if (rule.matches(request)) {
        return {
          provider: rule.provider,
          priority: rule.priority,
          reason: rule.reason,
        };
      }
    }

    // Default fallback (priority 20 stripe per db seed)
    return {
      provider: "stripe",
      priority: 20,
      reason: "default_fallback",
    };
  }
}
