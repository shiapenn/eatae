// Unified Payment Webhook Edge Function (P2-WP03)
// Entry point for Supabase Edge Functions runtime.
// Wires Deno.serve with real database client, environment secrets, and adapters.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import { StripePaymentAdapter } from "../_shared/payments/stripe/adapter.ts";
import { createStripeInvoiceResolver } from "../_shared/payments/stripe/resolver.ts";
import { loadConfigFromEnv, isRouteEnabled, isSandboxUserAllowlisted } from "./config.ts";
import { handleWebhookRequest, type WebhookHandlerDeps } from "./handler.ts";
import type { PaymentAdapter, IngestPaymentEventParams } from "../_shared/payments/core/types.ts";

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
    const { error } = await supabase.rpc("apply_payment_event", {
      p_event_id: eventId,
    });
    if (error) {
      throw new Error(`Database apply_payment_event failed: ${error.message}`);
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
