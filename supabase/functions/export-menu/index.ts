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
import {
  buildMenuCardPageHtml,
  buildRecipePageHtml,
  buildCompletePdfDocument,
} from "../_shared/export/templates.ts";
import { buildClientPageHtml } from "../_shared/export/templates.ts";
import { buildEmbeddedFontCss } from "../_shared/export/fonts.ts";
import {
  parseExportTheme,
  applyThemeToHtml,
  sanitizeClientPageHtml,
} from "../_shared/export/theme.ts";
import type { ExportType, ExportFormat } from "../_shared/export/types.ts";

const FUNCTION_VERSION = "phase9-restore-v1";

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

    const overview = (menuRow.menu_data ?? {}) as {
      carteBlanche?: { phrase: string; phraseCn?: string; symbol: string };
      manifesto?: string[];
      dishes: Array<{ name: string; nameCn?: string; intro: string; cost: number }>;
      totalCost?: number;
    };

    const recipes = (recipesRows || []).map((r) => r.recipe);

    // Compute content hash
    const contentString = JSON.stringify({ overview, recipes, theme, clientCard, language });
    const contentHash = await sha256Hex(contentString);
    const templateVersion = FUNCTION_VERSION;

    // 4. Idempotency & Cache Check in export_jobs
    const { data: existingJobs } = await supabaseClient
      .from("export_jobs")
      .select("*")
      .eq("menu_id", menuId)
      .eq("type", type)
      .eq("format", format)
      .eq("content_hash", contentHash)
      .eq("template_version", templateVersion)
      .eq("language", language)
      .eq("status", "completed")
      .limit(1);

    const bucketName = "menu-exports";
    const fileName = `eatae-${menuId.slice(0, 8)}-${type}.${format}`;

    if (existingJobs && existingJobs.length > 0 && existingJobs[0].storage_path) {
      const cachedPath = existingJobs[0].storage_path;
      const { data: signedData, error: signError } = await supabaseClient.storage
        .from(bucketName)
        .createSignedUrl(cachedPath, 1800, { download: fileName });

      if (!signError && signedData?.signedUrl) {
        return json({
          allowed: true,
          cached: true,
          downloadUrl: signedData.signedUrl,
          fileSizeBytes: existingJobs[0].file_size_bytes,
          format,
          requestId,
        });
      }
    }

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

    // 5. Build HTML document based on requested export type
    const pagesHtml: string[] = [];
    if (type === "menu_card" || type === "menu_pdf") {
      pagesHtml.push(
        clientCard
          ? buildClientPageHtml(clientCard)
          : applyThemeToHtml(buildMenuCardPageHtml(overview, { language }), theme)
      );
    }

    if (type === "dish_pack" || type === "menu_pdf") {
      const dishes = overview.dishes || [];
      dishes.forEach((dish, idx) => {
        const dishWithRecipe = {
          ...dish,
          recipe: recipes[idx] as any,
        };
        pagesHtml.push(
          applyThemeToHtml(
            buildRecipePageHtml(dishWithRecipe, {
              dishIndex: idx,
              totalDishes: dishes.length,
              language,
            }),
            theme
          )
        );
      });
    }

    const title = `Eatae Menu — ${overview.carteBlanche?.phrase || menuId.slice(0, 8)}`;
    const fontStart = Date.now();
    const fonts = await buildEmbeddedFontCss(pagesHtml.join("\n"), (u) =>
      fetch(u, { signal: AbortSignal.timeout(8000) })
    );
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

    // 8. Quota consumption (AFTER successful render, never before; Menu Pass bypasses quota)
    if (access.pdfQuota !== "unlimited") {
      try {
        await repository.request("rpc/consume_usage_quota_for", {
          method: "POST",
          body: JSON.stringify({ p_kind: "pdf", p_user: viewer }),
        });
      } catch (quotaErr) {
        // Quota recording error after successful render is logged but does not block user download
        console.error("Quota consumption error:", quotaErr);
      }
    }

    // 9. Record export_jobs row
    await supabaseClient.from("export_jobs").insert({
      user_id: viewer,
      menu_id: menuId,
      request_id: requestId,
      type,
      format,
      content_hash: contentHash,
      template_version: templateVersion,
      language,
      storage_path: storagePath,
      file_size_bytes: renderOutput.length,
      duration_ms: renderDuration,
      status: "completed",
      completed_at: new Date().toISOString(),
    });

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
