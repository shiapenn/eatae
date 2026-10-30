/**
 * ## Modification Guide
 * Policy: gateway JWT + server service credential + shared CRON_SECRET.
 * Logic: dry-run by default; no schedule or menu/purchase/ledger mutations.
 * Data: Storage API; lookup errors abort, unknown paths stay untouched.
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import {
  EXPORT_CLEANUP_VERSION,
  listExportObjects,
  orphanExportObjects,
  removeExportObjects,
  serviceCleanupAuthorized,
} from "../_shared/menu-export-cleanup.ts";
Deno.serve(async (req) => {
  const json = (body: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify({ ...body, version: EXPORT_CLEANUP_VERSION }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  console.log(`[purge-menu-exports v=${EXPORT_CLEANUP_VERSION}] request`);
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (
    !serviceCleanupAuthorized(
      req.headers.get("authorization"),
      req.headers.get("x-cron-secret"),
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
      Deno.env.get("CRON_SECRET")
    )
  )
    return json({ error: "service_authorization_required" }, 403);
  try {
    const body = await req.json().catch(() => null);
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).some((k) => k !== "dryRun") ||
      (body.dryRun !== undefined && typeof body.dryRun !== "boolean")
    )
      return json({ error: "invalid_request" }, 400);
    const url = Deno.env.get("SUPABASE_URL"),
      key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) throw new Error("configuration_unavailable");
    const db = createClient(url, key, { auth: { persistSession: false } }),
      storage = db.storage.from("menu-exports");
    const paths = await listExportObjects(storage);
    const findExisting = async (ids: string[]) => {
      const { data, error } = await db.from("saved_menus").select("id").in("id", ids);
      if (error || !data) throw new Error("menu_existence_unavailable");
      return new Set(data.map((m) => m.id));
    };
    const first = await orphanExportObjects(paths, findExisting),
      dryRun = body.dryRun !== false;
    const final = dryRun ? first : await orphanExportObjects(first.orphanPaths, findExisting);
    const removed = dryRun ? 0 : await removeExportObjects(storage, final.orphanPaths);
    console.log(
      `[purge-menu-exports v=${EXPORT_CLEANUP_VERSION}] scanned=${paths.length} candidates=${final.orphanPaths.length} skipped=${first.skippedUnmapped} removed=${removed} dryRun=${dryRun}`
    );
    return json({
      dryRun,
      scanned: paths.length,
      candidates: final.orphanPaths.length,
      skippedUnmapped: first.skippedUnmapped,
      removed,
    });
  } catch {
    console.warn(
      `[purge-menu-exports v=${EXPORT_CLEANUP_VERSION}] cleanup unavailable; no absence inferred from errors`
    );
    return json({ error: "export_cleanup_unavailable" }, 503);
  }
});
