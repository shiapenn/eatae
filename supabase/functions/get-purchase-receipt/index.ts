import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import { createStripeRestClient } from "../_shared/payments/stripe/client.ts";
import { handleGetPurchaseReceipt, type GetPurchaseReceiptDeps } from "./handler.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const authClient = createClient(supabaseUrl, supabaseAnonKey, {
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
    const { data, error } = await serviceClient
      .from("payments")
      .select("id,user_id,provider,livemode,status,provider_session_id,receipt_url")
      .eq("id", paymentId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(`payments receipt lookup failed: ${error.message}`);
    if (!data) return null;
    return {
      id: data.id,
      userId: data.user_id,
      provider: data.provider,
      livemode: Boolean(data.livemode),
      status: data.status,
      providerSessionId: data.provider_session_id ?? null,
      receiptUrl: data.receipt_url ?? null,
    };
  },
  fetchProviderReceiptUrl: async (payment) => {
    if (payment.provider !== "stripe" || !payment.providerSessionId) return null;
    const apiKey = payment.livemode
      ? (Deno.env.get("STRIPE_SECRET_KEY_LIVE") ?? Deno.env.get("STRIPE_SECRET_KEY") ?? "")
      : (Deno.env.get("STRIPE_SECRET_KEY_SANDBOX") ?? "");
    if (!apiKey) throw new Error("stripe_secret_unavailable");
    const client = createStripeRestClient({ apiKey });
    const session = await client.retrieveCheckoutSession?.(payment.providerSessionId);
    const intent = session?.payment_intent as Record<string, unknown> | undefined;
    const latestCharge = intent?.latest_charge as Record<string, unknown> | undefined;
    return typeof latestCharge?.receipt_url === "string" ? latestCharge.receipt_url : null;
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
