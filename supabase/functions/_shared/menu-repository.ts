/**
 * ## Modification Guide
 * Design: menu-contract owns all response projections; no raw rows to public callers.
 * Logic: server repository implements the resolver and atomic generation persistence.
 * Data: REST transport uses service credentials supplied only inside Edge Functions.
 */
import type {
  AccessRepository,
  MenuAccessFacts,
  PurchaseFacts,
  SubscriptionFacts,
} from "./resolver.ts";
import { createSettingsReader, type SettingsRow } from "./settings.ts";
import { object, type JsonObject } from "./menu-contract.ts";

export class RepositoryUnavailableError extends Error {}
export class MenuRepository implements AccessRepository {
  private readSettings;
  private recordCache = new Map<string, Promise<JsonObject | null>>();

  constructor(
    private url: string,
    private serviceKey: string,
    private transport: typeof fetch = fetch
  ) {
    this.readSettings = createSettingsReader(() =>
      this.rows<SettingsRow>("app_settings", { select: "key,value,version" })
    );
  }
  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    // New Supabase secret keys (sb_secret_*) are opaque API keys, not JWTs (R8);
    // send them only on `apikey` rather than as an Authorization Bearer JWT.
    const serviceAuthHeaders: Record<string, string> = this.serviceKey.startsWith("sb_secret_")
      ? { apikey: this.serviceKey }
      : { apikey: this.serviceKey, Authorization: `Bearer ${this.serviceKey}` };
    const response = await this.transport(`${this.url}/rest/v1/${path}`, {
      ...init,
      signal: AbortSignal.timeout(15000),
      headers: {
        ...serviceAuthHeaders,
        "Content-Type": "application/json",
        ...init.headers,
      },
    });
    if (!response.ok)
      throw new RepositoryUnavailableError(`Repository unavailable (${response.status})`);
    return (await response.json()) as T;
  }
  rows<T>(table: string, params: Record<string, string>): Promise<T[]> {
    return this.request<T[]>(`${table}?${new URLSearchParams(params)}`);
  }
  record(menuId: string): Promise<JsonObject | null> {
    if (!this.recordCache.has(menuId)) {
      this.recordCache.set(
        menuId,
        this.rows<JsonObject>("saved_menus", {
          id: `eq.${menuId}`,
          select: "*",
          limit: "1",
        }).then((rows) => rows[0] ?? null)
      );
    }
    return this.recordCache.get(menuId)!;
  }
  async menu(menuId: string): Promise<MenuAccessFacts | null> {
    const row = await this.record(menuId);
    if (!row) return null;
    if (row.status !== "saved" && row.status !== "deleted")
      throw new RepositoryUnavailableError("Invalid menu status");
    return {
      id: String(row.id),
      ownerId: typeof row.user_id === "string" ? row.user_id : null,
      isShared: row.is_shared === true,
      status: row.status,
    };
  }
  settings() {
    return this.readSettings(true);
  }
  async subscription(userId: string): Promise<SubscriptionFacts | null> {
    const rows = await this.rows<JsonObject>("billing_subscriptions", {
      user_id: `eq.${userId}`,
      select: "tier,status,current_period_end",
      order: "updated_at.desc",
      limit: "1",
    });
    const row = rows[0];
    if (!row) return null;
    const rawStatus = String(row.status);
    if (
      !["free", "home_chef", "pro_host"].includes(String(row.tier)) ||
      !["active", "trialing", "past_due", "canceled", "paused", "expired", "ended"].includes(
        rawStatus
      )
    )
      throw new RepositoryUnavailableError("Invalid subscription");
    const status: SubscriptionFacts["status"] =
      rawStatus === "paused" || rawStatus === "expired" || rawStatus === "ended"
        ? "canceled"
        : (rawStatus as SubscriptionFacts["status"]);
    return {
      tier: row.tier as SubscriptionFacts["tier"],
      status,
      currentPeriodEnd: typeof row.current_period_end === "string" ? row.current_period_end : null,
    };
  }
  async purchase(userId: string, menuId: string): Promise<PurchaseFacts | null> {
    const rows = await this.rows<JsonObject>("payments", {
      user_id: `eq.${userId}`,
      menu_id: `eq.${menuId}`,
      kind: "eq.menu_pass",
      status: "eq.paid",
      select: "user_id,menu_id,status",
      limit: "1",
    });
    const row = rows[0];
    return row
      ? { userId: String(row.user_id), menuId: String(row.menu_id), status: "paid" }
      : null;
  }
  recipes(menuId: string) {
    return this.rows<{ dish_index: number; recipe: unknown }>("menu_recipes", {
      menu_id: `eq.${menuId}`,
      select: "dish_index,recipe",
      order: "dish_index.asc",
    });
  }
  policy() {
    return this.rows<{ version: number; policy: unknown }>("option_policy_current", {
      select: "version,policy",
      limit: "1",
    });
  }
  async begin(userId: string, requestId: string, hash: string, provenance: JsonObject) {
    return object(
      await this.request("rpc/begin_generation_request", {
        method: "POST",
        body: JSON.stringify({
          p_user: userId,
          p_request: requestId,
          p_input_hash: hash,
          p_provenance: provenance,
        }),
      })
    );
  }
  async finish(
    userId: string,
    requestId: string,
    input: unknown,
    overview: unknown,
    recipes: unknown,
    latency: number
  ) {
    return object(
      await this.request("rpc/finish_generation_request", {
        method: "POST",
        body: JSON.stringify({
          p_user: userId,
          p_request: requestId,
          p_input: input,
          p_overview: overview,
          p_recipes: recipes,
          p_latency: latency,
        }),
      })
    );
  }
  fail(userId: string, requestId: string) {
    return this.request("rpc/fail_generation_request", {
      method: "POST",
      body: JSON.stringify({ p_user: userId, p_request: requestId }),
    });
  }
  async persist(userId: string | null, input: unknown, overview: unknown, recipes: unknown) {
    const result = await this.request<unknown>("rpc/persist_generated_menu", {
      method: "POST",
      body: JSON.stringify({
        p_user: userId,
        p_input: input,
        p_overview: overview,
        p_recipes: recipes,
      }),
    });
    return object(Array.isArray(result) ? result[0] : result);
  }
}
