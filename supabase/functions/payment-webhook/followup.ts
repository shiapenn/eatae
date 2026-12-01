/**
 * Followup executor for payment-webhook.
 * Handles post-apply provider side effects (e.g. canceling a subscription after a refund).
 * Failure throws so payment-webhook/handler.ts does not mark followups done and leaves them retryable.
 */
import { createStripeRestClient } from "../_shared/payments/stripe/client.ts";
import {
  createPaddleApiClient,
  PADDLE_SUBSCRIPTION_ALREADY_CANCELED_CODE,
  type PaddleApiClient,
  PaddleApiError,
} from "../_shared/payments/paddle/client.ts";
import type { WebhookConfig } from "./config.ts";
import type { PaymentEventFollowup } from "./handler.ts";

export interface FollowupExecutorDeps {
  createStripeClient?: typeof createStripeRestClient;
  createPaddleClient?: (opts: {
    apiKey: string;
    livemode: boolean;
  }) => Pick<PaddleApiClient, "cancelSubscription" | "getSubscription">;
  logger?: {
    error: (msg: string, meta?: Record<string, unknown>) => void;
  };
}

/**
 * Success only for Paddle's documented already-canceled error code (exact match), or when a verification
 * GET /subscriptions/{id} returns status "canceled". Every other error is rethrown so the followup stays
 * recorded and retryable. See PADDLE_SUBSCRIPTION_ALREADY_CANCELED_CODE for the source and [UNVERIFIED] note.
 */

export function createFollowupExecutor(
  config: Pick<
    WebhookConfig,
    "stripeSecretKeyLive" | "stripeSecretKeySandbox" | "paddleApiKeyLive" | "paddleApiKeySandbox"
  >,
  deps: FollowupExecutorDeps = {}
) {
  const makeStripeClient = deps.createStripeClient ?? createStripeRestClient;
  const makePaddleClient = deps.createPaddleClient ?? createPaddleApiClient;

  return async (
    provider: string,
    environment: "live" | "sandbox",
    followup: PaymentEventFollowup,
    eventId: string
  ): Promise<void> => {
    if (followup.action !== "cancel_subscription" || !followup.provider_subscription_id) {
      return;
    }

    const subId = followup.provider_subscription_id;

    if (provider === "stripe") {
      const apiKey =
        environment === "live" ? config.stripeSecretKeyLive : config.stripeSecretKeySandbox;
      if (!apiKey) {
        throw new Error(
          `Missing Stripe secret key for ${environment} cancel_subscription followup`
        );
      }
      const client = makeStripeClient({ apiKey });
      try {
        await client.cancelSubscription(subId, {
          prorate: false,
          invoiceNow: false,
          idempotencyKey: `cancel_sub:${eventId}:${subId}`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("resource_missing") || msg.includes("subscription_canceled")) {
          return;
        }
        throw err;
      }
      return;
    }

    if (provider === "paddle") {
      const livemode = environment === "live";
      const apiKey = livemode ? config.paddleApiKeyLive : config.paddleApiKeySandbox;
      if (!apiKey) {
        deps.logger?.error("Missing Paddle API key for cancel_subscription followup", {
          provider,
          environment,
          eventId,
          subscriptionId: subId,
        });
        throw new Error(`Missing Paddle API key for ${environment} cancel_subscription followup`);
      }
      const client = makePaddleClient({ apiKey, livemode });
      try {
        await client.cancelSubscription(subId, "immediately");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          err instanceof PaddleApiError &&
          err.providerErrorCode === PADDLE_SUBSCRIPTION_ALREADY_CANCELED_CODE
        ) {
          return;
        }
        // Any other error: only a GET that positively returns status "canceled" counts as success.
        try {
          const current = await client.getSubscription(subId);
          if (current.status === "canceled") {
            return;
          }
        } catch {
          // Preserve original cancel error below.
        }
        deps.logger?.error("Paddle cancel_subscription followup failed", {
          provider,
          environment,
          eventId,
          subscriptionId: subId,
          error: msg,
        });
        throw err;
      }
    }
  };
}
