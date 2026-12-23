import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import { createPaddleApiClient } from "../_shared/payments/paddle/client.ts";
import { resolveSupabaseEnv } from "../_shared/payments/supabase-env.ts";
import {
  handleSyncCatalog,
  upsertCatalogEntriesWithSwap,
  type CatalogPriceListItem,
  type CatalogSwapStore,
  type ExistingCatalogPriceSlot,
  type SyncCatalogDeps,
} from "./handler.ts";

const {
  url: supabaseUrl,
  publishableKey: supabasePublishableKey,
  serviceKey: supabaseServiceKey,
} = resolveSupabaseEnv();
const paddleApiKeySandbox = (Deno.env.get("PADDLE_API_KEY_SANDBOX") ?? "").trim();
const paddleApiKeyLive = (Deno.env.get("PADDLE_API_KEY_LIVE") ?? "").trim();

const authClient = createClient(supabaseUrl, supabasePublishableKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const catalogStore: CatalogSwapStore = {
  findExistingByPriceIds: async ({ provider, livemode, providerPriceIds }) => {
    if (providerPriceIds.length === 0) return [];
    const { data, error } = await serviceClient
      .from("catalog_prices")
      .select("provider_price_id, product_key, cycle, currency")
      .eq("provider", provider)
      .eq("livemode", livemode)
      .in("provider_price_id", providerPriceIds);
    if (error) throw new Error(error.message);
    return (data ?? []) as ExistingCatalogPriceSlot[];
  },
  deactivateConflictingActive: async ({ provider, livemode, entry, updatedAt }) => {
    const { data, error } = await serviceClient
      .from("catalog_prices")
      .update({ active: false, updated_at: updatedAt })
      .eq("provider", provider)
      .eq("livemode", livemode)
      .eq("product_key", entry.productKey)
      .eq("cycle", entry.cycle)
      .eq("currency", entry.currency)
      .eq("active", true)
      .neq("provider_price_id", entry.providerPriceId)
      .select("id");
    if (error) throw new Error(error.message);
    return (data ?? [])
      .map((row) => (row as { id?: unknown }).id)
      .filter((id): id is string => typeof id === "string" && id.length > 0);
  },
  upsertRows: async (rows) => {
    const { error } = await serviceClient
      .from("catalog_prices")
      .upsert(rows, { onConflict: "provider,livemode,provider_price_id" });
    if (error) throw new Error(error.message);
  },
  reactivateByIds: async (ids, updatedAt) => {
    const { error } = await serviceClient
      .from("catalog_prices")
      .update({ active: true, updated_at: updatedAt })
      .in("id", ids);
    if (error) throw new Error(error.message);
  },
};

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
  listCatalogEntries: async ({ provider, livemode }) => {
    const { data, error } = await serviceClient
      .from("catalog_prices")
      .select("product_key, cycle, currency, amount_cents, provider_price_id, active, updated_at")
      .eq("provider", provider)
      .eq("livemode", livemode)
      .order("product_key", { ascending: true })
      .order("cycle", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as CatalogPriceListItem[];
  },
  getPaddlePrice: async (priceId, livemode) => {
    const apiKey = livemode ? paddleApiKeyLive : paddleApiKeySandbox;
    const client = createPaddleApiClient({ apiKey, livemode });
    return await client.getPrice(priceId);
  },
  upsertCatalogEntries: ({ provider, livemode, entries }) =>
    upsertCatalogEntriesWithSwap(catalogStore, { provider, livemode, entries }),
  logger: {
    info: (msg, meta) => console.info(JSON.stringify({ event: msg, ...meta })),
    error: (msg, meta) => console.error(JSON.stringify({ event: msg, ...meta })),
  },
};

Deno.serve(async (req: Request) => {
  try {
    return await handleSyncCatalog(req, deps);
  } catch (err) {
    return unhandledErrorResponse("sync-catalog", err, buildCorsHeaders(req));
  }
});
