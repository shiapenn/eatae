import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import { handleSyncCatalog, type SyncCatalogDeps } from "./handler.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const authClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const deps: SyncCatalogDeps = {
  authenticateAdmin: async (req) => {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return { status: "unauthenticated" };
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) return { status: "unauthenticated" };
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data?.user?.id) return { status: "unauthenticated" };

    const { data: roleRow, error: roleError } = await serviceClient
      .from("user_roles")
      .select("role")
      .eq("user_id", data.user.id)
      .eq("role", "admin")
      .maybeSingle();
    if (roleError || !roleRow) return { status: "forbidden" };

    return { status: "ok", userId: data.user.id };
  },
  upsertCatalogEntries: async ({ provider, livemode, entries }) => {
    const nowIso = new Date().toISOString();

    // Active-row swap: deactivate any existing active price for the same tuple before upserting a new active price_id
    for (const e of entries) {
      if (!e.active) continue;
      const { error: deactivateError } = await serviceClient
        .from("catalog_prices")
        .update({ active: false, updated_at: nowIso })
        .eq("provider", provider)
        .eq("livemode", livemode)
        .eq("product_key", e.productKey)
        .eq("cycle", e.cycle)
        .eq("currency", e.currency)
        .eq("active", true)
        .neq("provider_price_id", e.providerPriceId);
      if (deactivateError) throw new Error(deactivateError.message);
    }

    const rows = entries.map((e) => ({
      product_key: e.productKey,
      cycle: e.cycle,
      provider,
      livemode,
      currency: e.currency,
      amount_cents: e.amountCents,
      provider_price_id: e.providerPriceId,
      provider_product_id: e.providerProductId,
      active: e.active,
      updated_at: nowIso,
    }));
    const { error } = await serviceClient
      .from("catalog_prices")
      .upsert(rows, { onConflict: "provider,livemode,provider_price_id" });
    if (error) throw new Error(error.message);
    return rows.length;
  },
};

Deno.serve(async (req: Request) => {
  try {
    return await handleSyncCatalog(req, deps);
  } catch (err) {
    return unhandledErrorResponse("sync-catalog", err, buildCorsHeaders(req));
  }
});
