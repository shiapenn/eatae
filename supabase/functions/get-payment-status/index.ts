import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import { resolveSupabaseEnv } from "../_shared/payments/supabase-env.ts";
import { handleGetPaymentStatus, type GetPaymentStatusDeps } from "./handler.ts";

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

const deps: GetPaymentStatusDeps = {
  authenticate: async (req) => {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return null;
    const token = authHeader.slice(7);
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data?.user?.id) return null;
    return data.user.id;
  },
  findPaymentByIdForUser: async (paymentId, userId) => {
    const { data, error } = await serviceClient
      .from("payments")
      .select("id,user_id,provider,kind,status,amount_cents,currency,menu_id,paid_at,receipt_url")
      .eq("id", paymentId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(`payments lookup failed: ${error.message}`);
    if (!data) return null;
    return {
      id: data.id,
      userId: data.user_id,
      provider: data.provider,
      kind: data.kind,
      status: data.status,
      amountCents: data.amount_cents,
      currency: data.currency,
      menuId: data.menu_id ?? null,
      paidAt: data.paid_at ?? null,
      receiptUrl: data.receipt_url ?? null,
    };
  },
  findPaymentBySessionForUser: async (sessionId, userId) => {
    const { data, error } = await serviceClient
      .from("payments")
      .select("id,user_id,provider,kind,status,amount_cents,currency,menu_id,paid_at,receipt_url")
      .eq("provider_session_id", sessionId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(`payments session lookup failed: ${error.message}`);
    if (!data) return null;
    return {
      id: data.id,
      userId: data.user_id,
      provider: data.provider,
      kind: data.kind,
      status: data.status,
      amountCents: data.amount_cents,
      currency: data.currency,
      menuId: data.menu_id ?? null,
      paidAt: data.paid_at ?? null,
      receiptUrl: data.receipt_url ?? null,
    };
  },
  logger: {
    error: (msg, meta) => console.error(JSON.stringify({ level: "error", msg, ...meta })),
  },
};

Deno.serve(async (req: Request) => {
  try {
    return await handleGetPaymentStatus(req, deps);
  } catch (err) {
    return unhandledErrorResponse("get-payment-status", err, buildCorsHeaders(req));
  }
});
