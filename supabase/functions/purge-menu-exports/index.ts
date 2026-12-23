/**
 * ## Modification Guide
 * Policy: API key (`apikey`, e.g. sb_publishable_* per R8) or legacy Bearer header +
 * a single-use `x-cleanup-code` issued in the database by public.issue_export_cleanup_code()
 * (weekly cron job `eatae-export-cleanup`) and consumed atomically by the service-only
 * consume_export_cleanup_code RPC. Never log the code, apikey, or Authorization header.
 * Logic: `dry_run` defaults to true and returns the counts it would delete; no
 * menu/purchase/ledger mutations.
 * Data: Storage created_at and exports.retention_days; lookup errors abort,
 * unknown paths stay untouched, individual removal failures do not stop others.
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { EXPORT_CLEANUP_VERSION, cleanupCodeAuthorized } from "../_shared/menu-export-cleanup.ts";
import { runExportCleanup } from "../_shared/export-retention.ts";
import type { SettingsRow } from "../_shared/settings.ts";
Deno.serve(async (req) => {
  const json = (body: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify({ ...body, version: EXPORT_CLEANUP_VERSION }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  console.log(`[purge-menu-exports v=${EXPORT_CLEANUP_VERSION}] request`);
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL"),
    key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY");
  if (!url || !key) return json({ error: "export_cleanup_unavailable" }, 503);
  const db = createClient(url, key, { auth: { persistSession: false } });
  const authorized = await cleanupCodeAuthorized({
    auth: req.headers.get("authorization"),
    apiKey: req.headers.get("apikey"),
    code: req.headers.get("x-cleanup-code"),
    consume: async (code) => {
      const { data, error } = await db.rpc("consume_export_cleanup_code", { p_code: code });
      if (error) throw new Error("code_check_unavailable");
      return data === true;
    },
  });
  if (!authorized) return json({ error: "service_authorization_required" }, 403);
  try {
    const body = await req.json().catch(() => null);
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).some((k) => k !== "dry_run") ||
      (body.dry_run !== undefined && typeof body.dry_run !== "boolean")
    )
      return json({ error: "invalid_request" }, 400);
    const storage = db.storage.from("menu-exports");
    const { data: settingRows, error: settingsError } = await db
      .from("app_settings")
      .select("key,value,version")
      .eq("key", "exports.retention_days");
    if (settingsError || !settingRows) throw new Error("export_settings_unavailable");
    const settings = new Map<string, SettingsRow>(
      settingRows.map((row) => [row.key, row as SettingsRow])
    );
    const findExisting = async (ids: string[]) => {
      const { data, error } = await db.from("saved_menus").select("id").in("id", ids);
      if (error || !data) throw new Error("menu_existence_unavailable");
      return new Set(data.map((m) => m.id));
    };
    const report = await runExportCleanup(
      { storage, existingMenus: findExisting, settings },
      body.dry_run !== false
    );
    console.log(
      `[purge-menu-exports v=${EXPORT_CLEANUP_VERSION}] scanned=${report.scanned} candidates=${report.candidates} skipped=${report.skippedUnmapped} removed=${report.removed} failed=${report.failed} retention_days=${report.retentionDays} dryRun=${report.dryRun}`
    );
    return json(report);
  } catch {
    console.warn(
      `[purge-menu-exports v=${EXPORT_CLEANUP_VERSION}] cleanup unavailable; no absence inferred from errors`
    );
    return json({ error: "export_cleanup_unavailable" }, 503);
  }
});
