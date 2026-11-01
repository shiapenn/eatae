/**
 * ## Modification Guide
 * Policy: gateway JWT + either (service credential + CRON_SECRET) or the Vault-held
 * `eatae_export_cron_secret`, verified by the service-only verify_export_cleanup_secret RPC.
 * The weekly cron job calls public.invoke_export_cleanup(false); dry runs pass true.
 * Logic: dry-run by default; no menu/purchase/ledger mutations.
 * Data: Storage created_at and exports.retention_days; lookup errors abort,
 * unknown paths stay untouched, individual removal failures do not stop others.
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import {
  EXPORT_CLEANUP_VERSION,
  cleanupCallerAuthorized,
} from "../_shared/menu-export-cleanup.ts";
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
    key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "export_cleanup_unavailable" }, 503);
  const db = createClient(url, key, { auth: { persistSession: false } });
  const authorized = await cleanupCallerAuthorized({
    auth: req.headers.get("authorization"),
    header: req.headers.get("x-cron-secret"),
    serviceKey: key,
    sharedSecret: Deno.env.get("CRON_SECRET"),
    vaultSecretMatches: async (secret) => {
      const { data, error } = await db.rpc("verify_export_cleanup_secret", { p_secret: secret });
      if (error) throw new Error("secret_check_unavailable");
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
      Object.keys(body).some((k) => k !== "dryRun") ||
      (body.dryRun !== undefined && typeof body.dryRun !== "boolean")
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
      body.dryRun !== false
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
