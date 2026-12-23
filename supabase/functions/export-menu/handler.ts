/**
 * Unified Server-Side Export Edge Function Handler (Phase 5).
 * Authenticates, verifies entitlement, renders vector PDFs via resilient headless browser,
 * stores in private bucket, and delivers signed URLs.
 */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { validMenuId } from "../_shared/menu-runtime.ts";
import { createAccessResolver, type AccessRepository } from "../_shared/resolver.ts";
import { failureReference } from "../_shared/failure.ts";
import { buildCompletePdfDocument } from "../_shared/export/templates.ts";
import {
  buildExportPages,
  hasAllRecipes,
  type ExportOverview,
  type ExportRecipeRow,
} from "../_shared/export/document.ts";
import { buildEmbeddedFontCss } from "../_shared/export/fonts.ts";
import { parseExportTheme, sanitizeClientPageHtml } from "../_shared/export/theme.ts";
import { chargePdfExport, type ExportUseRpc } from "../_shared/export-log.ts";
import type { ExportType, ExportFormat } from "../_shared/export/types.ts";
import { requiredSetting, type SettingsRow } from "../_shared/settings.ts";
import { PUBLIC_BASE_URL_KEY } from "../_shared/public-site.ts";

export const EXPORT_MENU_VERSION = "phase10-v3";

export interface ExportMenuRepository extends AccessRepository {
  settings(): Promise<Map<string, SettingsRow>>;
}

export interface ExportMenuDeps {
  verifyViewer: (req: Request) => Promise<string | null>;
  repository: () => ExportMenuRepository;
  loadSavedMenu: (menuId: string) => Promise<{
    data: { id: string; user_id: string; menu_data: unknown; input_data: unknown } | null;
    error: unknown;
  }>;
  loadRecipes: (menuId: string) => Promise<{ data: ExportRecipeRow[] | null; error: unknown }>;
  fetchFontAsset?: (url: string) => Promise<Response>;
  isRendererAvailable: () => boolean;
  renderPdf: (
    html: string
  ) => Promise<{ data: Uint8Array; durationMs: number; rendererName: string }>;
  storeAndSignPdf: (args: {
    bucketName: string;
    storagePath: string;
    fileName: string;
    pdfBytes: Uint8Array;
  }) => Promise<string | null>;
  removeStoredPdf: (bucketName: string, storagePath: string) => Promise<void>;
  rpc: ExportUseRpc;
}

async function sha256Hex(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function handleExportMenu(req: Request, deps: ExportMenuDeps): Promise<Response> {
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
    // 1. Authenticate verified viewer
    const viewer = await deps.verifyViewer(req);
    if (!viewer) {
      return json({ allowed: false, error: "authentication_required" }, 401);
    }

    const payload = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!payload || typeof payload !== "object") {
      return json({ allowed: false, error: "invalid_menu_id" }, 400);
    }

    const menuId = payload.menuId;
    const type: ExportType = (payload.type as ExportType) || "menu_pdf";
    const format: ExportFormat = (payload.format as ExportFormat) || "pdf";
    const requestId =
      typeof payload.requestId === "string" && payload.requestId
        ? payload.requestId
        : crypto.randomUUID();
    const language: "en" | "zh" = payload.language === "zh" ? "zh" : "en";
    const theme = parseExportTheme(payload.templateId, payload.template);
    const clientCard = sanitizeClientPageHtml(payload.menuCardHtml);

    if (!validMenuId(menuId)) {
      return json({ allowed: false, error: "invalid_menu_id" }, 400);
    }

    // 2. Entitlement verification on EVERY request
    const repository = deps.repository();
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
    const { data: menuRow, error: menuError } = await deps.loadSavedMenu(menuId);
    if (menuError || !menuRow) {
      return json({ allowed: false, error: "menu_not_found" }, 404);
    }

    const { data: recipesRows, error: recipesError } = await deps.loadRecipes(menuId);
    if (recipesError) {
      return json({ allowed: false, error: "recipes_unavailable" }, 503);
    }

    const overview = (menuRow.menu_data ?? {}) as ExportOverview;
    const recipeRows = (recipesRows || []) as ExportRecipeRow[];
    const recipes = recipeRows.map((r) => r.recipe);
    if ((type === "menu_pdf" || type === "dish_pack") && !hasAllRecipes(overview, recipeRows)) {
      console.log(
        `[export-menu v=${EXPORT_MENU_VERSION}] recipes_incomplete dishes=${overview.dishes?.length ?? 0} recipes=${recipeRows.length}`
      );
      return json({ allowed: false, error: "recipes_unavailable" }, 503);
    }

    const contentString = JSON.stringify({ overview, recipes, theme, clientCard, language });
    const contentHash = await sha256Hex(contentString);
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

    // 5. Build HTML pages
    const pagesHtml = buildExportPages(overview, recipeRows, { type, theme, clientCard, language });
    console.log(
      `[export-menu v=${EXPORT_MENU_VERSION}] pages=${pagesHtml.length} dishes=${overview.dishes?.length ?? 0} recipes=${recipeRows.length}`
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
    const fontFetcher =
      deps.fetchFontAsset ??
      ((u: string) => fetch(u, { signal: AbortSignal.timeout(8000), redirect: "error" }));
    const fonts = await buildEmbeddedFontCss(pagesHtml.join("\n"), fontFetcher, publicBase);
    if (fonts.missing.length) throw new Error("embedded_fonts_unavailable");
    console.log(
      `[export-menu v=${EXPORT_MENU_VERSION}] template=${theme.id} clientCard=${Boolean(clientCard)} lang=${language} cjk_glyphs=${fonts.cjkGlyphs} font_css_bytes=${fonts.css.length} fonts_missing=${fonts.missing.join("|") || "none"} font_ms=${Date.now() - fontStart}`
    );
    const fullHtml = buildCompletePdfDocument(pagesHtml, title, {
      fontCss: fonts.css,
      language,
      pageBackground: theme.background,
    });

    // 6. Resilient Headless Browser Rendering
    if (!deps.isRendererAvailable()) throw new Error("renderer_unavailable");
    const result = await deps.renderPdf(fullHtml);
    const renderOutput: Uint8Array = result.data;
    const renderDuration = result.durationMs;

    // 7. Store in private bucket
    const storagePath = `${viewer}/${menuId}/${type}_${contentHash.slice(0, 16)}.${format}`;
    const downloadUrl = await deps.storeAndSignPdf({
      bucketName,
      storagePath,
      fileName,
      pdfBytes: renderOutput,
    });

    const discard = () => deps.removeStoredPdf(bucketName, storagePath).catch(() => {});
    if (!downloadUrl) throw new Error("export_delivery_unavailable");

    let charge;
    try {
      charge = await chargePdfExport(deps.rpc, {
        userId: viewer,
        menuId,
        menuPass: access.reason === "paid_menu",
        consume: access.pdfQuota !== "unlimited",
        source: "export-menu",
      });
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
      `[export-menu v=${EXPORT_MENU_VERSION}] rendered renderer=${result.rendererName} bytes=${renderOutput.length} render_ms=${renderDuration} total_ms=${Date.now() - startTime}`
    );
    return json({
      allowed: true,
      cached: false,
      version: EXPORT_MENU_VERSION,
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
}
