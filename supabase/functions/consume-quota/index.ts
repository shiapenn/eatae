/**
 * consume-quota — atomic weekly quota check-and-increment for signed-in users.
 *
 * ## Modification Guide
 * - **Logic**: `consume_usage_quota_for(p_kind, p_user)` in the database holds the
 *   whole rule set (tier lookup, weekly reset, conditional increment). It is
 *   SECURITY DEFINER and executable by `service_role` only, so the quota cannot be
 *   bypassed by calling the database directly.
 * - **Auth**: a valid user JWT is required; the user id comes from that token only.
 * - **Kinds**: "menu" | "pdf".
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";
import { buildCorsHeaders } from "../_shared/cors.ts";

const VALID_KINDS = new Set(["menu", "pdf"]);

Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token || token === anonKey) return json({ error: "Unauthorized" }, 401);

    const authClient = createClient(supabaseUrl, anonKey);
    const { data: userData } = await authClient.auth.getUser(token);
    const userId = userData.user?.id;
    if (!userId) return json({ error: "Unauthorized" }, 401);

    const { kind } = (await req.json().catch(() => ({}))) as { kind?: unknown };
    if (typeof kind !== "string" || !VALID_KINDS.has(kind)) {
      return json({ error: "Invalid quota kind" }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const { data, error } = await admin.rpc("consume_usage_quota_for", {
      p_kind: kind,
      p_user: userId,
    });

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
});
