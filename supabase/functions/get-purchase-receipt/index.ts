import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import { createPaddleApiClient } from "../_shared/payments/paddle/client.ts";
import { createStripeRestClient } from "../_shared/payments/stripe/client.ts";
import { resolveSupabaseEnv } from "../_shared/payments/supabase-env.ts";
import {
  handleGetPurchaseReceipt,
  resolvePaddleReceiptUrl,
  resolveStripeReceiptUrl,
  type GetPurchaseReceiptDeps,
} from "./handler.ts";

const {
  url: supabaseUrl,
  publishableKey: supabasePublishableKey,
  serviceKey: supabaseServiceKey,
} = resolveSupabaseEnv();

const authClient = createClient(supabaseUrl, supabasePublishableKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const deps: GetPurchaseReceiptDeps = {
  authenticate: async (req) => {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return null;
    const token = authHeader.slice(7);
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data?.user?.id) return null;
    return data.user.id;
  },
  findPaymentForReceipt: async (paymentId, userId) => {
    const columns =
      "id,user_id,provider,livemode,status,provider_session_id,provider_payment_ref,receipt_url";
    const { data, error } = await serviceClient
      .from("payments")
      .select(columns)
      .eq("id", paymentId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(`payments receipt lookup failed: ${error.message}`);
    let row = data;
    if (!row) {
      const { data: legacy, error: legacyError } = await serviceClient
        .from("menu_purchases")
        .select("provider_session_id")
        .eq("id", paymentId)
        .eq("user_id", userId)
        .maybeSingle();
      if (legacyError) throw new Error(`legacy receipt lookup failed: ${legacyError.message}`);
      if (legacy?.provider_session_id) {
        const { data: bySession, error: bySessionError } = await serviceClient
          .from("payments")
          .select(columns)
          .eq("provider_session_id", legacy.provider_session_id)
          .eq("user_id", userId)
          .maybeSingle();
        if (bySessionError) {
          throw new Error(`payments session receipt lookup failed: ${bySessionError.message}`);
        }
        row = bySession;
      }
    }
    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      provider: row.provider,
      livemode: Boolean(row.livemode),
      status: row.status,
      providerSessionId: row.provider_session_id ?? null,
      providerPaymentRef: row.provider_payment_ref ?? null,
      receiptUrl: row.receipt_url ?? null,
    };
  },
  fetchProviderReceiptUrl: async (payment) => {
    if (!payment.providerSessionId && !payment.providerPaymentRef) return null;
    if (payment.provider === "stripe") {
      const apiKey = payment.livemode
        ? (Deno.env.get("STRIPE_SECRET_KEY_LIVE") ?? "").trim()
        : (Deno.env.get("STRIPE_SECRET_KEY_SANDBOX") ?? "").trim();
      if (!apiKey) throw new Error("stripe_secret_unavailable");
      const client = createStripeRestClient({ apiKey });
      return resolveStripeReceiptUrl(client, {
        sessionId: payment.providerSessionId,
        paymentRef: payment.providerPaymentRef,
      });
    }
    if (payment.provider === "paddle") {
      const apiKey = payment.livemode
        ? (Deno.env.get("PADDLE_API_KEY_LIVE") ?? "").trim()
        : (Deno.env.get("PADDLE_API_KEY_SANDBOX") ?? "").trim();
      if (!apiKey) throw new Error("paddle_secret_unavailable");
      const client = createPaddleApiClient({ apiKey, livemode: payment.livemode });
      return resolvePaddleReceiptUrl(client, {
        sessionId: payment.providerSessionId,
        paymentRef: payment.providerPaymentRef,
      });
    }
    return null;
  },
  cacheReceiptUrl: async (paymentId, receiptUrl) => {
    await serviceClient
      .from("payments")
      .update({ receipt_url: receiptUrl })
      .eq("id", paymentId)
      .is("receipt_url", null);
  },
  logger: {
    error: (msg, meta) => console.error(JSON.stringify({ level: "error", msg, ...meta })),
  },
};

Deno.serve(async (req: Request) => {
  try {
    return await handleGetPurchaseReceipt(req, deps);
  } catch (err) {
    return unhandledErrorResponse("get-purchase-receipt", err, buildCorsHeaders(req));
  }
});
