import { buildCorsHeaders } from "../_shared/cors.ts";
import { failureReference } from "../_shared/failure.ts";

export const SYNC_CATALOG_VERSION = "2026-11-15-p2-wp04b-v1";

export interface CatalogSyncEntry {
  kind: "menu_pass" | "subscription";
  tier: "free" | "home_chef" | "pro_host" | null;
  billingCycle: "monthly" | "annual" | null;
  currency: string;
  amountCents: number;
  providerPriceId: string;
  providerProductId: string | null;
  active: boolean;
}

export interface SyncCatalogDeps {
  authenticateAdmin: (
    req: Request
  ) => Promise<
    { status: "ok"; userId: string } | { status: "unauthenticated" } | { status: "forbidden" }
  >;
  upsertCatalogEntries: (params: {
    provider: string;
    livemode: boolean;
    entries: CatalogSyncEntry[];
  }) => Promise<number>;
  logger?: {
    error?: (msg: string, meta?: Record<string, unknown>) => void;
  };
}

const CURRENCY_RE = /^[A-Z]{3}$/;

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function parseEntry(raw: unknown): CatalogSyncEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const kind = obj.kind;
  if (kind !== "menu_pass" && kind !== "subscription") return null;

  const tier = obj.tier === undefined || obj.tier === null ? null : obj.tier;
  if (tier !== null && tier !== "free" && tier !== "home_chef" && tier !== "pro_host") {
    return null;
  }

  const billingCycle =
    obj.billing_cycle === undefined || obj.billing_cycle === null ? null : obj.billing_cycle;
  if (billingCycle !== null && billingCycle !== "monthly" && billingCycle !== "annual") {
    return null;
  }

  if (kind === "subscription" && (!tier || tier === "free" || !billingCycle)) {
    return null;
  }

  const currency = typeof obj.currency === "string" ? obj.currency.trim().toUpperCase() : "";
  if (!CURRENCY_RE.test(currency)) return null;

  const amountCents = obj.amount_cents;
  if (typeof amountCents !== "number" || !Number.isInteger(amountCents) || amountCents <= 0) {
    return null;
  }

  const providerPriceId =
    typeof obj.provider_price_id === "string" ? obj.provider_price_id.trim() : "";
  if (!providerPriceId) return null;

  const providerProductId =
    typeof obj.provider_product_id === "string" && obj.provider_product_id.trim()
      ? obj.provider_product_id.trim()
      : null;

  return {
    kind,
    tier: tier as CatalogSyncEntry["tier"],
    billingCycle: billingCycle as CatalogSyncEntry["billingCycle"],
    currency,
    amountCents,
    providerPriceId,
    providerProductId,
    active: obj.active !== false,
  };
}

export async function handleSyncCatalog(req: Request, deps: SyncCatalogDeps): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse(
      405,
      { code: "method_not_allowed", version: SYNC_CATALOG_VERSION },
      corsHeaders
    );
  }

  let authResult: Awaited<ReturnType<SyncCatalogDeps["authenticateAdmin"]>>;
  try {
    authResult = await deps.authenticateAdmin(req);
  } catch {
    return jsonResponse(
      401,
      { code: "authentication_required", version: SYNC_CATALOG_VERSION },
      corsHeaders
    );
  }
  if (authResult.status === "unauthenticated") {
    return jsonResponse(
      401,
      { code: "authentication_required", version: SYNC_CATALOG_VERSION },
      corsHeaders
    );
  }
  if (authResult.status === "forbidden") {
    return jsonResponse(
      403,
      { code: "admin_required", version: SYNC_CATALOG_VERSION },
      corsHeaders
    );
  }

  let body: Record<string, unknown>;
  try {
    const raw = await req.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("invalid_body");
    }
    body = raw as Record<string, unknown>;
  } catch {
    return jsonResponse(
      400,
      { code: "invalid_request_body", version: SYNC_CATALOG_VERSION },
      corsHeaders
    );
  }

  const provider =
    typeof body.provider === "string" ? body.provider.trim().toLowerCase() : "stripe";
  if (provider !== "stripe" && provider !== "paddle") {
    return jsonResponse(
      400,
      { code: "invalid_provider", version: SYNC_CATALOG_VERSION },
      corsHeaders
    );
  }
  if (typeof body.livemode !== "boolean") {
    return jsonResponse(
      400,
      { code: "invalid_livemode", version: SYNC_CATALOG_VERSION },
      corsHeaders
    );
  }

  if (!Array.isArray(body.entries) || body.entries.length === 0) {
    return jsonResponse(
      400,
      { code: "entries_required", version: SYNC_CATALOG_VERSION },
      corsHeaders
    );
  }

  const entries: CatalogSyncEntry[] = [];
  for (const item of body.entries) {
    const parsed = parseEntry(item);
    if (!parsed) {
      return jsonResponse(
        400,
        { code: "invalid_catalog_entry", version: SYNC_CATALOG_VERSION },
        corsHeaders
      );
    }
    entries.push(parsed);
  }

  try {
    const synced = await deps.upsertCatalogEntries({
      provider,
      livemode: body.livemode,
      entries,
    });
    return jsonResponse(
      200,
      { ok: true, provider, livemode: body.livemode, synced, version: SYNC_CATALOG_VERSION },
      corsHeaders
    );
  } catch {
    const reference = failureReference("sync-catalog", "upsert_failed");
    deps.logger?.error?.("catalog_sync_failed", { reference, provider });
    return jsonResponse(
      503,
      { code: "catalog_sync_unavailable", reference, version: SYNC_CATALOG_VERSION },
      corsHeaders
    );
  }
}
