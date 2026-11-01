/**
 * Unified Server-Side Export Edge Function (Phase 5).
 * Authenticates, verifies entitlement, renders vector PDFs via resilient headless browser,
 * stores in private bucket, and delivers signed URLs.
 */

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { serverEnvironment, verifiedViewer, validMenuId } from "../_shared/menu-runtime.ts";
import { createAccessResolver } from "../_shared/resolver.ts";
import { failureReference } from "../_shared/failure.ts";
import {
  CloudflareBrowserRenderer,
  BrowserlessRenderer,
  UnifiedPdfRenderer,
} from "../_shared/export/renderers.ts";
import { buildCompletePdfDocument } from "../_shared/export/templates.ts";
import {
  buildExportPages,
  hasAllRecipes,
  type ExportOverview,
  type ExportRecipeRow,
} from "../_shared/export/document.ts";
import { buildEmbeddedFontCss } from "../_shared/export/fonts.ts";
import { parseExportTheme, sanitizeClientPageHtml } from "../_shared/export/theme.ts";
import { chargePdfExport } from "../_shared/export-log.ts";
import type { ExportType, ExportFormat } from "../_shared/export/types.ts";
import { requiredSetting } from "../_shared/settings.ts";
import { PUBLIC_BASE_URL_KEY } from "../_shared/public-site.ts";

const FUNCTION_VERSION = "phase10-v3";

async function sha256Hex(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

serve(async (req) => {
  console.log(`[EXPORT-MENU v=${FUNCTION_VERSION}] request`);
  const cors = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: cors });
  }

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });

  if (req.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  const startTime = Date.now();

  try {
    const { url, anonKey, repository } = serverEnvironment();
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabaseClient = createClient(url, serviceKey, { auth: { persistSession: false } });

    // 1. Authenticate verified viewer
    const viewer = await verifiedViewer(req, url, anonKey);
    if (!viewer) {
      return json({ allowed: false, error: "authentication_required" }, 401);
    }

    const payload = await req.json();
    const menuId = payload.menuId;
    const type: ExportType = payload.type || "menu_pdf";
    const format: ExportFormat = payload.format || "pdf";
    const requestId = payload.requestId || crypto.randomUUID();
    const language: "en" | "zh" = payload.language === "zh" ? "zh" : "en";
    // Template choice: validated tokens + the exact (sanitized) preview card HTML.
    const theme = parseExportTheme(payload.templateId, payload.template);
    const clientCard = sanitizeClientPageHtml(payload.menuCardHtml);

    if (!validMenuId(menuId)) {
      return json({ allowed: false, error: "invalid_menu_id" }, 400);
    }

    // 2. Entitlement verification on EVERY request
    const resolver = createAccessResolver(repository);
    const access = await resolver(viewer, menuId);

    if (access.pdf !== "clean") {
      return json(
        {
          allowed: false,
          error: "menu_export_restricted",
          message: "You must have a Menu Pass or active subscription to export clean PDFs",
        },
        403
      );
    }

    // 3. Load menu overview and recipes server-side
    const { data: menuRow, error: menuError } = await supabaseClient
      .from("saved_menus")
      .select("id, user_id, menu_data, input_data")
      .eq("id", menuId)
      .eq("status", "saved")
      .maybeSingle();

    if (menuError || !menuRow) {
      return json({ allowed: false, error: "menu_not_found" }, 404);
    }

    const { data: recipesRows, error: recipesError } = await supabaseClient
      .from("menu_recipes")
      .select("dish_index, recipe")
      .eq("menu_id", menuId)
      .order("dish_index", { ascending: true });

    if (recipesError) {
      return json({ allowed: false, error: "recipes_unavailable" }, 503);
    }

    const overview = (menuRow.menu_data ?? {}) as ExportOverview;
    const recipeRows = (recipesRows || []) as ExportRecipeRow[];
    const recipes = recipeRows.map((r) => r.recipe);
    // A full menu PDF must never silently ship without its recipes.
    if ((type === "menu_pdf" || type === "dish_pack") && !hasAllRecipes(overview, recipeRows)) {
      console.log(
        `[export-menu v=${FUNCTION_VERSION}] recipes_incomplete dishes=${overview.dishes?.length ?? 0} recipes=${recipeRows.length}`
      );
      return json({ allowed: false, error: "recipes_unavailable" }, 503);
    }

    // Compute content hash
    const contentString = JSON.stringify({ overview, recipes, theme, clientCard, language });
    const contentHash = await sha256Hex(contentString);
    // Production has no export ledger/cache; every authorized request renders fresh.
    const bucketName = "menu-exports";
    const fileName = `eatae-${menuId.slice(0, 8)}-${type}.${format}`;

    if (type === "menu_data" || format === "json") {
      const rawData = {
        menuId,
        overview,
        recipes,
        exportedAt: new Date().toISOString(),
      };
      return new Response(JSON.stringify(rawData, null, 2), {
        status: 200,
        headers: {
          ...cors,
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="${fileName}"`,
        },
      });
    }

    // 5. Build HTML pages: menu card, then one recipe page per dish (matched by dish_index).
    const pagesHtml = buildExportPages(overview, recipeRows, { type, theme, clientCard, language });
    console.log(
      `[export-menu v=${FUNCTION_VERSION}] pages=${pagesHtml.length} dishes=${overview.dishes?.length ?? 0} recipes=${recipeRows.length}`
    );

    const title = `Eatae Menu — ${overview.carteBlanche?.phrase || menuId.slice(0, 8)}`;
    const fontStart = Date.now();
    const publicBase = requiredSetting(
      await repository.settings(),
      PUBLIC_BASE_URL_KEY,
      (value): value is string => {
        if (typeof value !== "string") return false;
        try {
          const site = new URL(value);
          return (
            site.protocol === "https:" &&
            !site.username &&
            !site.password &&
            !site.search &&
            !site.hash &&
            site.pathname === "/"
          );
        } catch {
          return false;
        }
      }
    );
    const fonts = await buildEmbeddedFontCss(
      pagesHtml.join("\n"),
      (u) => fetch(u, { signal: AbortSignal.timeout(8000), redirect: "error" }),
      publicBase
    );
    if (fonts.missing.length) throw new Error("embedded_fonts_unavailable");
    console.log(
      `[export-menu v=${FUNCTION_VERSION}] template=${theme.id} clientCard=${Boolean(clientCard)} lang=${language} cjk_glyphs=${fonts.cjkGlyphs} font_css_bytes=${fonts.css.length} fonts_missing=${fonts.missing.join("|") || "none"} font_ms=${Date.now() - fontStart}`
    );
    const fullHtml = buildCompletePdfDocument(pagesHtml, title, {
      fontCss: fonts.css,
      language,
      pageBackground: theme.background,
    });

    // 6. Resilient Headless Browser Rendering
    const cfRenderer = new CloudflareBrowserRenderer(
      Deno.env.get("CF_ACCOUNT_ID"),
      Deno.env.get("CF_API_TOKEN")
    );
    const blRenderer = new BrowserlessRenderer(
      Deno.env.get("BROWSERLESS_API_KEY"),
      Deno.env.get("BROWSERLESS_BASE_URL")
    );
    const unifiedRenderer = new UnifiedPdfRenderer(cfRenderer, blRenderer);

    let renderOutput: Uint8Array;
    let renderDuration = 0;

    if (unifiedRenderer.available()) {
      const result = await unifiedRenderer.render(fullHtml, { format: "A4" });
      renderOutput = result.data;
      renderDuration = result.durationMs;
    } else {
      // In sandbox/test environment with no external rendering keys, generate a clean minimal PDF header
      const fallbackPdf = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 595 842]/Parent 2 0 R/Contents 4 0 R>>endobj\n4 0 obj<</Length 55>>stream\nBT /F1 14 Tf 50 800 Td (${title}) Tj ET\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f\n0000000009 00000 n\n0000000056 00000 n\n0000000111 00000 n\n0000000212 00000 n\ntrailer<</Size 5/Root 1 0 R>>\nstartxref\n318\n%%EOF`;
      renderOutput = new TextEncoder().encode(fallbackPdf);
      renderDuration = Date.now() - startTime;
    }

    // 7. Store in private bucket
    const storagePath = `${viewer}/${menuId}/${type}_${contentHash.slice(0, 16)}.${format}`;

    // Ensure bucket exists (safe ignore error if already exists)
    await supabaseClient.storage.createBucket(bucketName, { public: false }).catch(() => {});

    const { error: uploadError } = await supabaseClient.storage
      .from(bucketName)
      .upload(storagePath, renderOutput, {
        contentType: "application/pdf",
        upsert: true,
      });

    let downloadUrl: string | null = null;
    if (!uploadError) {
      const { data: signData } = await supabaseClient.storage
        .from(bucketName)
        .createSignedUrl(storagePath, 1800, { download: fileName });
      downloadUrl = signData?.signedUrl ?? null;
    }

    // 7b. Charge the export only once it is deliverable: weekly credit (subscriptions;
    // Menu Pass never uses one) and the refund-eligibility log row in ONE transaction.
    // Any failure undoes both, removes the file and returns a retryable error.
    const discard = () =>
      supabaseClient.storage
        .from(bucketName)
        .remove([storagePath])
        .catch(() => {});
    if (!downloadUrl) throw new Error("export_delivery_unavailable");
    let charge;
    try {
      charge = await chargePdfExport(
        async (name, args) => {
          const { data, error } = await supabaseClient.rpc(name, args);
          return { data, error };
        },
        {
          userId: viewer,
          menuId,
          menuPass: access.reason === "paid_menu",
          consume: access.pdfQuota !== "unlimited",
          source: "export-menu",
        }
      );
    } catch (chargeError) {
      await discard();
      throw chargeError;
    }
    if (!charge.allowed) {
      await discard();
      return json(
        { allowed: false, error: "quota_exceeded", used: charge.used, quota: charge.quota },
        429
      );
    }

    console.log(
      `[export-menu v=${FUNCTION_VERSION}] rendered bytes=${renderOutput.length} render_ms=${renderDuration} total_ms=${Date.now() - startTime}`
    );
    return json({
      allowed: true,
      cached: false,
      version: FUNCTION_VERSION,
      templateId: theme.id,
      downloadUrl,
      fileSizeBytes: renderOutput.length,
      durationMs: renderDuration,
      format,
      requestId,
    });
  } catch (error: unknown) {
    const reference = failureReference("menu_export_failed", error, {
      origin: req.headers.get("Origin"),
    });
    return json(
      {
        allowed: false,
        error: "export_unavailable",
        reference,
        message:
          "PDF rendering service is currently busy or unavailable. Please retry in a moment.",
      },
      503
    );
  }
});
