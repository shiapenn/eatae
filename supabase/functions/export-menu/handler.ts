/**
 * Unified Server-Side Export Edge Function Handler (Phase 5).
 * Authenticates, verifies entitlement, renders vector PDFs via resilient headless browser,
 * stores in private bucket, and delivers signed URLs.
 */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { UUID_PATTERN } from "../_shared/menu-export-cleanup.ts";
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
import { chargePdfExport, type ExportUseArgs } from "../_shared/export-log.ts";
import type { ExportType } from "../_shared/export/types.ts";
import { requiredSetting, type SettingsRow } from "../_shared/settings.ts";
import { PUBLIC_BASE_URL_KEY } from "../_shared/public-site.ts";

export const EXPORT_MENU_VERSION = "phase10-v4";

export const ALLOWED_EXPORT_TYPES = ["menu_pdf", "menu_card", "dish_pack", "menu_data"] as const;
export const ALLOWED_EXPORT_FORMATS = ["pdf", "json"] as const;
export const EXPORT_RATE_LIMIT = { windowSeconds: 600, maxCount: 20 } as const;

export type AllowedExportType = (typeof ALLOWED_EXPORT_TYPES)[number];
export type AllowedExportFormat = (typeof ALLOWED_EXPORT_FORMATS)[number];

export interface CheckRateLimitArgs {
  p_key: string;
  p_window_seconds: number;
  p_max_count: number;
}

export type ExportMenuRpc = (
  name: "use_pdf_export_for" | "check_rate_limit",
  args: ExportUseArgs | CheckRateLimitArgs
) => PromiseLike<{ data: unknown; error: unknown }>;

export interface WeeklyPdfUsageRow {
  weekly_pdfs: number;
  week_start_date: string;
}

export interface ExportMenuRepository extends AccessRepository {
  settings(): Promise<Map<string, SettingsRow>>;
}

export interface ExportMenuDeps {
  verifyViewer: (req: Request) => Promise<string | null>;
  isAdmin?: (req: Request) => Promise<boolean>;
  repository: () => ExportMenuRepository;
  loadWeeklyPdfUsage?: (
    userId: string
  ) => Promise<{ data: WeeklyPdfUsageRow | null; error: unknown }>;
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
  rpc: ExportMenuRpc;
  now?: () => Date;
}

const validMenuId = (id: unknown): id is string =>
  typeof id === "string" && UUID_PATTERN.test(id);

const ALLOWED_TYPE_SET = new Set<string>(ALLOWED_EXPORT_TYPES);
const ALLOWED_FORMAT_SET = new Set<string>(ALLOWED_EXPORT_FORMATS);

const isNonNegativeInt = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/** Runtime allowlist validation for `type` and `format` (prevents path traversal and format smuggling). */
export function parseExportTypeAndFormat(
  rawType: unknown,
  rawFormat: unknown
):
  | { type: AllowedExportType; format: AllowedExportFormat }
  | { error: "invalid_export_type" | "invalid_export_format" } {
  let type: AllowedExportType;
  if (rawType === undefined) {
    type = "menu_pdf";
  } else if (typeof rawType === "string" && ALLOWED_TYPE_SET.has(rawType)) {
    type = rawType as AllowedExportType;
  } else {
    return { error: "invalid_export_type" };
  }

  let format: AllowedExportFormat;
  if (rawFormat === undefined) {
    format = type === "menu_data" ? "json" : "pdf";
  } else if (typeof rawFormat === "string" && ALLOWED_FORMAT_SET.has(rawFormat)) {
    format = rawFormat as AllowedExportFormat;
  } else {
    return { error: "invalid_export_format" };
  }

  if (type === "menu_data" && format !== "json") {
    return { error: "invalid_export_format" };
  }
  if (type !== "menu_data" && format !== "pdf") {
    return { error: "invalid_export_format" };
  }
  return { type, format };
}

/** Strip quotes, separators, path segments, and control characters from Content-Disposition filenames. */
export function sanitizeContentDispositionFilename(raw: string): string {
  const cleaned = raw
    .replace(/[^A-Za-z0-9._-]/g, "_")
    .replace(/\.{2,}/g, "_")
    .replace(/^[._]+/, "");
  return cleaned || "eatae-export";
}

/** Match PostgreSQL `date_trunc('week', now() AT TIME ZONE 'UTC')::date` (ISO Monday start). */
export function currentUtcWeekStartDate(now: Date = new Date()): string {
  const day = now.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + diffToMonday)
  );
  return monday.toISOString().slice(0, 10);
}

async function authorizeExportPolicy(
  type: AllowedExportType,
  settings: Map<string, SettingsRow>,
  req: Request,
  isAdmin?: (req: Request) => Promise<boolean>
): Promise<{ ok: true } | { ok: false; error: "export_type_disabled" | "admin_required" }> {
  const enabledKey = `exports.${type}.enabled`;
  const audienceKey = `exports.${type}.audience`;
  const enabledRow = settings.get(enabledKey);
  const audienceRow = settings.get(audienceKey);

  // `menu_data` always fails closed unless explicitly enabled and authorized by audience policy.
  if (type === "menu_data") {
    if (enabledRow?.value !== true) {
      return { ok: false, error: "export_type_disabled" };
    }
    if (audienceRow?.value === "admin") {
      const allowed = isAdmin ? (await isAdmin(req)) === true : false;
      return allowed ? { ok: true } : { ok: false, error: "admin_required" };
    }
    if (audienceRow?.value === "user") {
      return { ok: true };
    }
    return { ok: false, error: "export_type_disabled" };
  }

  if (enabledRow && enabledRow.value !== true) {
    return { ok: false, error: "export_type_disabled" };
  }
  if (audienceRow) {
    if (audienceRow.value === "admin") {
      const allowed = isAdmin ? (await isAdmin(req)) === true : false;
      return allowed ? { ok: true } : { ok: false, error: "admin_required" };
    }
    if (audienceRow.value !== "user") {
      return { ok: false, error: "export_type_disabled" };
    }
  }
  return { ok: true };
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

  const json = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...cors,
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        ...extraHeaders,
      },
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
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ allowed: false, error: "invalid_menu_id" }, 400);
    }

    const menuId = payload.menuId;
    if (!validMenuId(menuId)) {
      return json({ allowed: false, error: "invalid_menu_id" }, 400);
    }

    const parsedTypeFormat = parseExportTypeAndFormat(payload.type, payload.format);
    if ("error" in parsedTypeFormat) {
      return json({ allowed: false, error: parsedTypeFormat.error }, 400);
    }
    const { type, format } = parsedTypeFormat;

    const requestId =
      typeof payload.requestId === "string" && payload.requestId
        ? payload.requestId
        : crypto.randomUUID();
    const language: "en" | "zh" = payload.language === "zh" ? "zh" : "en";
    const theme = parseExportTheme(payload.templateId, payload.template);
    const clientCard = sanitizeClientPageHtml(payload.menuCardHtml);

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

    const settings = await repository.settings();

    // 3. Enforce export type enabled/audience settings (fail-closed for menu_data)
    const policyCheck = await authorizeExportPolicy(type, settings, req, deps.isAdmin);
    if (!policyCheck.ok) {
      return json({ allowed: false, error: policyCheck.error }, 403);
    }

    // 4. Per-user rate limit BEFORE any heavy DB, font, or headless browser work
    const nowDate = deps.now ? deps.now() : new Date();
    const { data: rlData, error: rlError } = await deps.rpc("check_rate_limit", {
      p_key: `export-menu:user:${viewer}`,
      p_window_seconds: EXPORT_RATE_LIMIT.windowSeconds,
      p_max_count: EXPORT_RATE_LIMIT.maxCount,
    });
    const rlRow = (Array.isArray(rlData) ? rlData[0] : rlData) as Record<string, unknown> | null;
    if (rlError || !rlRow || typeof rlRow.allowed !== "boolean") {
      throw new Error("export_rate_limit_unavailable");
    }
    if (!rlRow.allowed) {
      const retryAfter = Math.max(
        1,
        EXPORT_RATE_LIMIT.windowSeconds -
          (Math.floor(nowDate.getTime() / 1000) % EXPORT_RATE_LIMIT.windowSeconds)
      );
      return json(
        {
          allowed: false,
          error: "rate_limit_exceeded",
          message: "Too many export requests. Please wait a few minutes and try again.",
        },
        429,
        { "Retry-After": String(retryAfter) }
      );
    }

    // 5. Read-only weekly PDF quota pre-check BEFORE loading fonts or rendering
    //    (atomic post-render chargePdfExport still commits the credit + audit log).
    if (type !== "menu_data" && access.pdfQuota !== "unlimited") {
      const quota = requiredSetting(
        settings,
        `limits.${access.tier}.weekly_pdfs`,
        isNonNegativeInt
      );
      let used = 0;
      if (deps.loadWeeklyPdfUsage) {
        const { data: usageRow, error: usageError } = await deps.loadWeeklyPdfUsage(viewer);
        if (usageError) {
          throw new Error("quota_check_unavailable");
        }
        const currentWeek = currentUtcWeekStartDate(nowDate);
        if (
          usageRow &&
          usageRow.week_start_date === currentWeek &&
          typeof usageRow.weekly_pdfs === "number" &&
          Number.isFinite(usageRow.weekly_pdfs)
        ) {
          used = usageRow.weekly_pdfs;
        }
      }
      if (used >= quota) {
        return json({ allowed: false, error: "quota_exceeded", used, quota }, 429);
      }
    }

    // 6. Load menu overview and recipes server-side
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
    const fileName = sanitizeContentDispositionFilename(
      `eatae-${menuId.slice(0, 8)}-${type}.${format}`
    );

    if (type === "menu_data") {
      const rawData = {
        menuId,
        overview,
        recipes,
        exportedAt: nowDate.toISOString(),
      };
      return new Response(JSON.stringify(rawData, null, 2), {
        status: 200,
        headers: {
          ...cors,
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Content-Disposition": `attachment; filename="${fileName}"`,
        },
      });
    }

    // 7. Build HTML pages
    const pagesHtml = buildExportPages(overview, recipeRows, {
      type: type as ExportType,
      theme,
      clientCard,
      language,
    });
    console.log(
      `[export-menu v=${EXPORT_MENU_VERSION}] pages=${pagesHtml.length} dishes=${overview.dishes?.length ?? 0} recipes=${recipeRows.length}`
    );

    const title = `Eatae Menu — ${overview.carteBlanche?.phrase || menuId.slice(0, 8)}`;
    const fontStart = Date.now();
    const publicBase = requiredSetting(settings, PUBLIC_BASE_URL_KEY, (value): value is string => {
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
    });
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

    // 8. Resilient Headless Browser Rendering
    if (!deps.isRendererAvailable()) throw new Error("renderer_unavailable");
    const result = await deps.renderPdf(fullHtml);
    const renderOutput: Uint8Array = result.data;
    const renderDuration = result.durationMs;

    // 9. Store in private bucket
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
