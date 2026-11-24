import { buildCorsHeaders } from "../_shared/cors.ts";
import { failureReference } from "../_shared/failure.ts";
import {
  PaddlePriceNotFoundError,
  type PaddlePriceDetails,
} from "../_shared/payments/paddle/client.ts";

export const SYNC_CATALOG_VERSION = "2026-11-24-p3-wp02b-v1";

export type CatalogProductKey = "menu_pass" | "subscription.home_chef" | "subscription.pro_host";

export type CatalogCycle = "one_time" | "monthly" | "annual";

export interface CatalogSyncEntry {
  productKey: CatalogProductKey;
  cycle: CatalogCycle;
  currency: string;
  amountCents: number;
  providerPriceId: string;
  providerProductId: string | null;
  active: boolean;
}

export interface CatalogPriceRow {
  product_key: CatalogProductKey;
  cycle: CatalogCycle;
  provider: string;
  livemode: boolean;
  currency: string;
  amount_cents: number;
  provider_price_id: string;
  provider_product_id: string | null;
  active: boolean;
  updated_at: string;
}

export interface ExistingCatalogPriceSlot {
  provider_price_id: string;
  product_key: string;
  cycle: string;
  currency: string;
}

export class PriceIdInUseError extends Error {
  readonly code = "price_id_in_use";
  constructor(message = "provider_price_id is already assigned to a different catalog slot") {
    super(message);
    this.name = "PriceIdInUseError";
  }
}

export const PROVIDER_PRICE_ID_PREFIX: Record<"stripe" | "paddle", string> = {
  stripe: "price_",
  paddle: "pri_",
};

export function hasValidProviderPriceIdPrefix(
  provider: "stripe" | "paddle",
  providerPriceId: string
): boolean {
  const prefix = PROVIDER_PRICE_ID_PREFIX[provider];
  return providerPriceId.startsWith(prefix) && providerPriceId.length > prefix.length;
}

export interface CatalogSwapStore {
  findExistingByPriceIds: (params: {
    provider: string;
    livemode: boolean;
    providerPriceIds: string[];
  }) => Promise<ExistingCatalogPriceSlot[]>;
  deactivateConflictingActive: (params: {
    provider: string;
    livemode: boolean;
    entry: CatalogSyncEntry;
    updatedAt: string;
  }) => Promise<string[]>;
  upsertRows: (rows: CatalogPriceRow[]) => Promise<void>;
  reactivateByIds: (ids: string[], updatedAt: string) => Promise<void>;
}

/**
 * Performs an active-row swap followed by upsert.
 * Rejects any provider_price_id already bound to a different (product_key, cycle, currency)
 * before writing anything. Collects exact deactivated IDs and re-activates them if upsert fails.
 */
export async function upsertCatalogEntriesWithSwap(
  store: CatalogSwapStore,
  params: {
    provider: string;
    livemode: boolean;
    entries: CatalogSyncEntry[];
    nowIso?: string;
  }
): Promise<number> {
  const entryByPriceId = new Map<string, CatalogSyncEntry>();
  for (const entry of params.entries) {
    const prev = entryByPriceId.get(entry.providerPriceId);
    if (
      prev &&
      (prev.productKey !== entry.productKey ||
        prev.cycle !== entry.cycle ||
        prev.currency !== entry.currency)
    ) {
      throw new PriceIdInUseError();
    }
    entryByPriceId.set(entry.providerPriceId, entry);
  }

  const existingRows = await store.findExistingByPriceIds({
    provider: params.provider,
    livemode: params.livemode,
    providerPriceIds: Array.from(entryByPriceId.keys()),
  });

  for (const existing of existingRows) {
    const incoming = entryByPriceId.get(existing.provider_price_id);
    if (!incoming) continue;
    if (
      existing.product_key !== incoming.productKey ||
      existing.cycle !== incoming.cycle ||
      existing.currency !== incoming.currency
    ) {
      throw new PriceIdInUseError();
    }
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const deactivatedIds: string[] = [];

  for (const entry of params.entries) {
    if (!entry.active) continue;
    const ids = await store.deactivateConflictingActive({
      provider: params.provider,
      livemode: params.livemode,
      entry,
      updatedAt: nowIso,
    });
    for (const id of ids) {
      if (!deactivatedIds.includes(id)) {
        deactivatedIds.push(id);
      }
    }
  }

  const rows: CatalogPriceRow[] = params.entries.map((e) => ({
    product_key: e.productKey,
    cycle: e.cycle,
    provider: params.provider,
    livemode: params.livemode,
    currency: e.currency,
    amount_cents: e.amountCents,
    provider_price_id: e.providerPriceId,
    provider_product_id: e.providerProductId,
    active: e.active,
    updated_at: nowIso,
  }));

  try {
    await store.upsertRows(rows);
  } catch (err) {
    if (deactivatedIds.length > 0) {
      await store.reactivateByIds(deactivatedIds, new Date().toISOString());
    }
    throw err;
  }

  return rows.length;
}

export interface CatalogPriceListItem {
  product_key: CatalogProductKey;
  cycle: CatalogCycle;
  currency: string;
  amount_cents: number;
  provider_price_id: string;
  active: boolean;
  updated_at: string;
}

export interface PaddlePriceMismatch {
  provider_price_id: string;
  field:
    | "provider_price_id"
    | "status"
    | "currency"
    | "amount_cents"
    | "cycle"
    | "provider_product_id"
    | "quantity_maximum";
  expected: string;
  actual: string;
}

export function mapPaddleBillingCycle(billingCycle: PaddlePriceDetails["billing_cycle"]): string {
  if (!billingCycle) return "one_time";
  if (billingCycle.interval === "month" && billingCycle.frequency === 1) return "monthly";
  if (billingCycle.interval === "year" && billingCycle.frequency === 1) return "annual";
  return `${billingCycle.interval}/${billingCycle.frequency}`;
}

export function validatePaddleCatalogEntry(
  entry: CatalogSyncEntry,
  remote: PaddlePriceDetails
): PaddlePriceMismatch[] {
  const mismatches: PaddlePriceMismatch[] = [];
  if (remote.status !== "active") {
    mismatches.push({
      provider_price_id: entry.providerPriceId,
      field: "status",
      expected: "active",
      actual: remote.status,
    });
  }
  const remoteCurrency = remote.unit_price.currency_code.trim().toUpperCase();
  if (remoteCurrency !== entry.currency) {
    mismatches.push({
      provider_price_id: entry.providerPriceId,
      field: "currency",
      expected: entry.currency,
      actual: remoteCurrency,
    });
  }
  const remoteAmountValid = /^\d+$/.test(remote.unit_price.amount);
  if (!remoteAmountValid || Number(remote.unit_price.amount) !== entry.amountCents) {
    mismatches.push({
      provider_price_id: entry.providerPriceId,
      field: "amount_cents",
      expected: String(entry.amountCents),
      actual: remote.unit_price.amount,
    });
  }
  const remoteCycle = mapPaddleBillingCycle(remote.billing_cycle);
  if (remoteCycle !== entry.cycle) {
    mismatches.push({
      provider_price_id: entry.providerPriceId,
      field: "cycle",
      expected: entry.cycle,
      actual: remoteCycle,
    });
  }
  if (entry.providerProductId && remote.product_id !== entry.providerProductId) {
    mismatches.push({
      provider_price_id: entry.providerPriceId,
      field: "provider_product_id",
      expected: entry.providerProductId,
      actual: remote.product_id,
    });
  }
  if (!remote.quantity || remote.quantity.minimum !== 1 || remote.quantity.maximum !== 1) {
    mismatches.push({
      provider_price_id: entry.providerPriceId,
      field: "quantity_maximum",
      expected: "1..1",
      actual: remote.quantity
        ? `${remote.quantity.minimum}..${remote.quantity.maximum}`
        : "missing",
    });
  }
  return mismatches;
}

export interface SyncCatalogDeps {
  authenticateAdmin: (
    req: Request
  ) => Promise<
    { status: "ok"; userId: string } | { status: "unauthenticated" } | { status: "forbidden" }
  >;
  listCatalogEntries?: (params: {
    provider: string;
    livemode: boolean;
  }) => Promise<CatalogPriceListItem[]>;
  getPaddlePrice?: (priceId: string, livemode: boolean) => Promise<PaddlePriceDetails>;
  upsertCatalogEntries: (params: {
    provider: string;
    livemode: boolean;
    entries: CatalogSyncEntry[];
    reason?: string;
  }) => Promise<number>;
  logger?: {
    info?: (msg: string, meta?: Record<string, unknown>) => void;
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

  const productKey = obj.product_key;
  if (
    productKey !== "menu_pass" &&
    productKey !== "subscription.home_chef" &&
    productKey !== "subscription.pro_host"
  ) {
    return null;
  }

  const cycle = obj.cycle;
  if (cycle !== "one_time" && cycle !== "monthly" && cycle !== "annual") {
    return null;
  }

  if (productKey === "menu_pass" && cycle !== "one_time") {
    return null;
  }
  if (productKey !== "menu_pass" && cycle === "one_time") {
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
    productKey,
    cycle,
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

  if (body.action === "list") {
    if (!deps.listCatalogEntries) {
      return jsonResponse(
        503,
        { code: "catalog_list_unavailable", version: SYNC_CATALOG_VERSION },
        corsHeaders
      );
    }
    try {
      const rows = await deps.listCatalogEntries({ provider, livemode: body.livemode });
      return jsonResponse(
        200,
        { ok: true, provider, livemode: body.livemode, rows, version: SYNC_CATALOG_VERSION },
        corsHeaders
      );
    } catch {
      const reference = failureReference("sync-catalog", "list_failed");
      deps.logger?.error?.("catalog_list_failed", { reference, provider });
      return jsonResponse(
        503,
        { code: "catalog_list_unavailable", reference, version: SYNC_CATALOG_VERSION },
        corsHeaders
      );
    }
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
    if (!hasValidProviderPriceIdPrefix(provider, parsed.providerPriceId)) {
      return jsonResponse(
        400,
        { code: "invalid_provider_price_id", version: SYNC_CATALOG_VERSION },
        corsHeaders
      );
    }
    entries.push(parsed);
  }

  if (provider === "paddle") {
    if (!deps.getPaddlePrice) {
      return jsonResponse(
        503,
        { code: "paddle_api_unavailable", version: SYNC_CATALOG_VERSION },
        corsHeaders
      );
    }
    const mismatches: PaddlePriceMismatch[] = [];
    for (const entry of entries) {
      let remote: PaddlePriceDetails;
      try {
        remote = await deps.getPaddlePrice(entry.providerPriceId, body.livemode);
      } catch (err) {
        if (err instanceof PaddlePriceNotFoundError) {
          mismatches.push({
            provider_price_id: entry.providerPriceId,
            field: "provider_price_id",
            expected: entry.providerPriceId,
            actual: "not_found",
          });
          continue;
        }
        const reference = failureReference("sync-catalog", "paddle_lookup_failed");
        deps.logger?.error?.("paddle_price_lookup_failed", { reference, provider });
        return jsonResponse(
          503,
          { code: "paddle_api_unavailable", reference, version: SYNC_CATALOG_VERSION },
          corsHeaders
        );
      }

      const entryMismatches = validatePaddleCatalogEntry(entry, remote);
      if (entryMismatches.length > 0) {
        mismatches.push(...entryMismatches);
      } else if (!entry.providerProductId) {
        entry.providerProductId = remote.product_id;
      }
    }

    if (mismatches.length > 0) {
      return jsonResponse(
        409,
        { code: "paddle_price_mismatch", mismatches, version: SYNC_CATALOG_VERSION },
        corsHeaders
      );
    }
  }

  const reason =
    typeof body.reason === "string" && body.reason.trim().length > 0
      ? body.reason.trim()
      : undefined;

  try {
    const synced = await deps.upsertCatalogEntries({
      provider,
      livemode: body.livemode,
      entries,
      reason,
    });
    deps.logger?.info?.("catalog_synced", {
      provider,
      livemode: body.livemode,
      synced,
      actorUserId: authResult.userId,
      reason: reason ?? null,
    });
    return jsonResponse(
      200,
      { ok: true, provider, livemode: body.livemode, synced, version: SYNC_CATALOG_VERSION },
      corsHeaders
    );
  } catch (err) {
    if (err instanceof PriceIdInUseError) {
      return jsonResponse(
        409,
        { code: "price_id_in_use", version: SYNC_CATALOG_VERSION },
        corsHeaders
      );
    }
    const reference = failureReference("sync-catalog", "upsert_failed");
    deps.logger?.error?.("catalog_sync_failed", { reference, provider });
    return jsonResponse(
      503,
      { code: "catalog_sync_unavailable", reference, version: SYNC_CATALOG_VERSION },
      corsHeaders
    );
  }
}
