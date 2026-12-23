/**
 * consume-quota — atomic weekly quota check-and-increment for signed-in users.
 *
 * ## Modification Guide
 * - **Logic**: `consume_usage_quota_for(p_kind, p_user)` in the database holds the
 *   whole rule set (tier lookup, weekly reset, conditional increment). It is
 *   SECURITY DEFINER and executable by `service_role` only.
 * - **Auth**: a valid user JWT is required; the user id comes from that token only.
 * - **Kinds**: "menu" | "pdf".
 */
import { buildCorsHeaders } from "../_shared/cors.ts";

const VALID_KINDS = new Set(["menu", "pdf"]);

export interface ConsumeQuotaDeps {
  anonKey: string;
  getUserId: (token: string) => Promise<string | null>;
  consumeQuota: (
    kind: string,
    userId: string
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

export async function handleConsumeQuota(req: Request, deps: ConsumeQuotaDeps): Promise<Response> {
  const cors = buildCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (
      !token ||
      (deps.anonKey && token === deps.anonKey) ||
      token.startsWith("sb_publishable_") ||
      token.startsWith("sb_secret_")
    ) {
      return json({ error: "Unauthorized" }, 401);
    }

    const userId = await deps.getUserId(token);
    if (!userId) return json({ error: "Unauthorized" }, 401);

    const { kind } = (await req.json().catch(() => ({}))) as { kind?: unknown };
    if (typeof kind !== "string" || !VALID_KINDS.has(kind)) {
      return json({ error: "Invalid quota kind" }, 400);
    }

    const { data, error } = await deps.consumeQuota(kind, userId);

    if (error) {
      console.error("[consume-quota] RPC error:", error.message);
      return json({ error: "Quota check failed" }, 500);
    }

    const result = Array.isArray(data) ? data[0] : data;
    if (!result?.allowed) {
      return json({ ...result, allowed: false }, 429);
    }

    return json(result);
  } catch (err) {
    console.error("[consume-quota] Unexpected error:", err);
    return json({ error: "Quota check failed" }, 500);
  }
}
