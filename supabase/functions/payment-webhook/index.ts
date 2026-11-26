// Unified Payment Webhook Edge Function (P2-WP03)
// Entry point for Supabase Edge Functions runtime.
// Wires Deno.serve with real database client, environment secrets, and adapters.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import { StripePaymentAdapter } from "../_shared/payments/stripe/adapter.ts";
import { createStripeRestClient } from "../_shared/payments/stripe/client.ts";
import { createStripeInvoiceResolver } from "../_shared/payments/stripe/resolver.ts";
import { PaddlePaymentAdapter } from "../_shared/payments/paddle/adapter.ts";
import { loadConfigFromEnv, isRouteEnabled, isSandboxUserAllowlisted } from "./config.ts";
import {
  handleWebhookRequest,
  type PaymentEventFollowup,
  type WebhookHandlerDeps,
} from "./handler.ts";
import type {
  PaymentAdapter,
  IngestPaymentEventParams,
  NormalizedPaymentEvent,
} from "../_shared/payments/core/types.ts";

const config = loadConfigFromEnv();

const supabase = createClient(
  config.supabaseUrl ?? Deno.env.get("SUPABASE_URL") ?? "",
  config.supabaseServiceRoleKey ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  { auth: { persistSession: false } }
);

// Instantiate adapters per (provider, environment) with injected secrets and resolvers
const adapters = new Map<string, PaymentAdapter>();

if (config.stripeWebhookSecretSandbox) {
  const invoiceResolver = config.stripeSecretKeySandbox
    ? createStripeInvoiceResolver({ apiKey: config.stripeSecretKeySandbox })
    : undefined;

  adapters.set(
    "stripe:sandbox",
    new StripePaymentAdapter({
      webhookSecret: config.stripeWebhookSecretSandbox,
      resolveInvoiceIdForPaymentIntent: invoiceResolver,
    })
  );
}

if (config.stripeWebhookSecretLive) {
  const invoiceResolver = config.stripeSecretKeyLive
    ? createStripeInvoiceResolver({ apiKey: config.stripeSecretKeyLive })
    : undefined;

  adapters.set(
    "stripe:live",
    new StripePaymentAdapter({
      webhookSecret: config.stripeWebhookSecretLive,
      resolveInvoiceIdForPaymentIntent: invoiceResolver,
    })
  );
}

if (config.paddleWebhookSecretSandbox) {
  adapters.set(
    "paddle:sandbox",
    new PaddlePaymentAdapter({
      webhookSecret: config.paddleWebhookSecretSandbox,
      livemode: false,
    })
  );
}

if (config.paddleWebhookSecretLive) {
  adapters.set(
    "paddle:live",
    new PaddlePaymentAdapter({
      webhookSecret: config.paddleWebhookSecretLive,
      livemode: true,
    })
  );
}

// Injected live dependencies
const deps: WebhookHandlerDeps = {
  getAdapter: (provider: string, environment: "live" | "sandbox"): PaymentAdapter | null => {
    const key = `${provider.toLowerCase()}:${environment.toLowerCase()}`;
    return adapters.get(key) ?? null;
  },

  isRouteEnabled: (provider: string, environment: "live" | "sandbox"): boolean => {
    return isRouteEnabled(config.enabledRoutes, provider, environment);
  },

  isSandboxUserAllowlisted: (userId: string | null | undefined): boolean => {
    return isSandboxUserAllowlisted(config.sandboxUserIds, userId);
  },

  resolveUserIdByCustomer: async (
    provider: string,
    livemode: boolean,
    providerCustomerId: string
  ): Promise<string | null> => {
    const { data, error } = await supabase
      .from("payment_customers")
      .select("user_id")
      .eq("provider", provider)
      .eq("livemode", livemode)
      .eq("provider_customer_id", providerCustomerId)
      .maybeSingle();

    if (error) {
      throw new Error(`Database payment_customers lookup failed: ${error.message}`);
    }

    return typeof data?.user_id === "string" ? data.user_id : null;
  },

  ingestEvent: async (params: IngestPaymentEventParams) => {
    const { data, error } = await supabase.rpc("ingest_payment_event", {
      p_provider: params.p_provider,
      p_provider_event_id: params.p_provider_event_id,
      p_livemode: params.p_livemode,
      p_raw: params.p_raw,
      p_normalized: params.p_normalized,
    });

    if (error) {
      throw new Error(`Database ingest_payment_event failed: ${error.message}`);
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.event_id) {
      throw new Error("ingest_payment_event returned empty or invalid response");
    }

    return {
      eventId: row.event_id,
      isNew: Boolean(row.is_new),
      eventStatus: row.event_status ?? "received",
    };
  },

  applyEvent: async (eventId: string) => {
    const { data, error } = await supabase.rpc("apply_payment_event", {
      p_event_id: eventId,
    });
    if (error) {
      throw new Error(`Database apply_payment_event failed: ${error.message}`);
    }
    const record = data as { followups?: unknown } | null | undefined;
    return Array.isArray(record?.followups) ? (record.followups as PaymentEventFollowup[]) : [];
  },

  executeFollowup: async (provider, environment, followup, eventId) => {
    if (
      followup.action !== "cancel_subscription" ||
      provider !== "stripe" ||
      !followup.provider_subscription_id
    ) {
      return;
    }
    const apiKey =
      environment === "live" ? config.stripeSecretKeyLive : config.stripeSecretKeySandbox;
    if (!apiKey) {
      throw new Error(`Missing Stripe secret key for ${environment} cancel_subscription followup`);
    }
    const client = createStripeRestClient({ apiKey });
    const subId = followup.provider_subscription_id;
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
  },

  getPendingFollowups: async (eventId: string) => {
    const { data, error } = await supabase
      .from("payment_events")
      .select("followups")
      .eq("id", eventId)
      .maybeSingle();
    if (error || !data) return [];
    return Array.isArray(data.followups) ? (data.followups as PaymentEventFollowup[]) : [];
  },

  markFollowupsDone: async (eventId: string) => {
    await supabase
      .from("payment_events")
      .update({ followups: [], updated_at: new Date().toISOString() })
      .eq("id", eventId);
  },

  markEventFailed: async (eventId: string, lastError: string) => {
    const { error } = await supabase
      .from("payment_events")
      .update({
        status: "failed",
        attempts: 10,
        last_error: lastError,
        updated_at: new Date().toISOString(),
      })
      .eq("id", eventId);
    if (error) {
      throw new Error(`Database markEventFailed failed: ${error.message}`);
    }
  },

  refreshNormalized: async (eventId: string, normalized: NormalizedPaymentEvent) => {
    const { error } = await supabase
      .from("payment_events")
      .update({
        normalized,
        updated_at: new Date().toISOString(),
      })
      .eq("id", eventId);
    if (error) {
      throw new Error(`Database refreshNormalized failed: ${error.message}`);
    }
  },

  logger: {
    info: (msg, meta) => console.log(JSON.stringify({ level: "info", msg, ...meta })),
    warn: (msg, meta) => console.warn(JSON.stringify({ level: "warn", msg, ...meta })),
    error: (msg, meta) => console.error(JSON.stringify({ level: "error", msg, ...meta })),
  },
};

Deno.serve(async (req: Request) => {
  try {
    return await handleWebhookRequest(req, deps);
  } catch (err) {
    return unhandledErrorResponse("payment-webhook", err, {});
  }
});
