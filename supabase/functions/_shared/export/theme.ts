/**
 * Export theme + client page sanitation (Phase 9).
 *
 * ## Modification Guide
 * - Design tweak: the server recipe palette lives in SERVER_PALETTE; templates map
 *   onto it in applyThemeToHtml (no colour literals belong in the edge handler).
 * - The client menu card HTML is the WYSIWYG preview the user approved. It is
 *   sanitized here (no scripts, handlers, frames or remote URLs) before rendering.
 * - Runtime-independent so vitest tests the exact logic.
 */

export interface ExportTheme {
  id: string;
  background: string;
  textColor: string;
  accentColor: string;
}

export const DEFAULT_THEME: ExportTheme = {
  id: "server-default",
  background: "#FAFAF7",
  textColor: "#2D2926",
  accentColor: "#C5A880",
};

const SERVER_PALETTE = {
  page: "#FAFAF7",
  ink: "#2D2926",
  inkMid: "#59534E",
  inkLight: "#8C827A",
  accent: "#C5A880",
  rule: "#E5DFD5",
  ruleLight: "#EFEAE3",
};

const COLOR = /^(#[0-9a-fA-F]{3,8}|(hsl|hsla|rgb|rgba)\(\s*[\d.\s,%deg/]+\))$/;
const GRADIENT =
  /^linear-gradient\(\s*[\d.]+deg\s*(,\s*(hsl|hsla|rgb|rgba)\([\d.\s,%/]+\)\s*[\d.]*%?\s*|,\s*#[0-9a-fA-F]{3,8}\s*[\d.]*%?\s*)+\)$/;
const TEMPLATE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function isSafeColor(value: unknown): value is string {
  return typeof value === "string" && value.length <= 120 && COLOR.test(value.trim());
}

export function isSafeBackground(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 300 &&
    (COLOR.test(value.trim()) || GRADIENT.test(value.trim()))
  );
}

/** Validate a client-supplied template; invalid input falls back to DEFAULT_THEME. */
export function parseExportTheme(templateId: unknown, template: unknown): ExportTheme {
  const t = (template ?? {}) as Record<string, unknown>;
  if (typeof templateId !== "string" || !TEMPLATE_ID.test(templateId)) return DEFAULT_THEME;
  if (!isSafeBackground(t.background) || !isSafeColor(t.textColor) || !isSafeColor(t.accentColor))
    return DEFAULT_THEME;
  return {
    id: templateId,
    background: t.background.trim(),
    textColor: t.textColor.trim(),
    accentColor: t.accentColor.trim(),
  };
}

const mix = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/** Map the server palette onto the chosen template's tokens. */
export function applyThemeToHtml(html: string, theme: ExportTheme): string {
  const map: Record<string, string> = {
    [SERVER_PALETTE.ink]: theme.textColor,
    [SERVER_PALETTE.inkMid]: mix(theme.textColor, 78),
    [SERVER_PALETTE.inkLight]: mix(theme.textColor, 55),
    [SERVER_PALETTE.accent]: theme.accentColor,
    [SERVER_PALETTE.rule]: mix(theme.textColor, 14),
    [SERVER_PALETTE.ruleLight]: mix(theme.textColor, 9),
  };
  let out = html;
  for (const [from, to] of Object.entries(map)) out = out.split(from).join(to);
  return out;
}

export const MAX_CLIENT_PAGE_BYTES = 3_000_000;

/** Strip active content and remote references from the client menu card HTML. */
export function sanitizeClientPageHtml(html: unknown): string | null {
  if (typeof html !== "string" || html.length === 0 || html.length > MAX_CLIENT_PAGE_BYTES)
    return null;
  let out = html
    .replace(
      /<\s*(script|iframe|object|embed|link|meta|base|form|style|foreignObject)\b[\s\S]*?<\s*\/\s*\1\s*>/gi,
      ""
    )
    .replace(
      /<\s*(script|iframe|object|embed|link|meta|base|form|input|foreignObject)\b[^>]*>/gi,
      ""
    )
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "")
    .replace(/url\(([^)]*)\)/gi, (m, inner: string) =>
      /^\s*['"]?\s*(data:|#)/i.test(inner) ? m : "none"
    )
    .replace(/\s(href|src|xlink:href)\s*=\s*("(?!data:|#)[^"]*"|'(?!data:|#)[^']*')/gi, "");
  out = out.replace(/@import[^;]*;?/gi, "");
  return out;
}
