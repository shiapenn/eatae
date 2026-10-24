/**
 * ## Modification Guide
 * - **Limits**: The database's get_tier_limits function owns the numeric limits.
 * - **Logic**: Keep consumption atomic in consume_usage_quota_for; do not restore
 *   client execution grants or trust a user id supplied in the request body.
 * - **Data Source**: index.ts supplies a service client and the verified JWT user id.
 */
export interface MenuQuotaResult {
  allowed: boolean;
  used: number;
  quota: number;
  tier: string;
}

interface QuotaClient {
  rpc(
    name: "consume_usage_quota_for",
    params: { p_kind: "menu"; p_user: string }
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export class MenuQuotaCheckError extends Error {}

export async function consumeMenuQuota(
  client: QuotaClient,
  verifiedUserId: string
): Promise<MenuQuotaResult> {
  if (!verifiedUserId) throw new MenuQuotaCheckError("Verified user is required");

  const { data, error } = await client.rpc("consume_usage_quota_for", {
    p_kind: "menu",
    p_user: verifiedUserId,
  });
  if (error) throw new MenuQuotaCheckError(error.message);

  const row = Array.isArray(data) ? data[0] : data;
  if (
    !row ||
    typeof row.allowed !== "boolean" ||
    !Number.isInteger(row.used) ||
    !Number.isInteger(row.quota) ||
    typeof row.tier !== "string"
  ) {
    throw new MenuQuotaCheckError("Invalid quota response");
  }

  return { allowed: row.allowed, used: row.used, quota: row.quota, tier: row.tier };
}
