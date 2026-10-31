/**
 * Export font embedding (Phase 9).
 *
 * ## Modification Guide
 * - Runtime-independent: no Deno/browser globals; the HTTP fetcher is injected so
 *   vitest exercises the same subsetting logic the edge function runs.
 * - Families: change EXPORT_FONT_FAMILIES (names must match the CSS stacks used by
 *   the client menu card and server recipe pages).
 * - Data source: first-party /fonts assets from the configured public site. Select
 *   licensed Unicode subsets and inline data URIs; the renderer needs no network.
 */
import { LOCAL_FONT_FACES } from "./font-manifest.ts";

export interface ExportFontFamily {
  family: string;
  script: "latin" | "cjk";
}

export const EXPORT_FONT_FAMILIES: ExportFontFamily[] = [
  {
    family: "Cormorant Garamond",
    script: "latin",
  },
  { family: "DM Sans", script: "latin" },
  { family: "Noto Serif SC", script: "cjk" },
];

export const CJK_CHUNK_SIZE = 180;

export type FontFetcher = (url: string) => Promise<{
  ok: boolean;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
  headers: { get(name: string): string | null };
}>;

/** True for CJK ideographs, CJK punctuation and full-width forms. */
export function isCjkCodePoint(cp: number): boolean {
  return (
    (cp >= 0x2e80 && cp <= 0x9fff) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xff00 && cp <= 0xffef) ||
    (cp >= 0x20000 && cp <= 0x2fa1f)
  );
}

/** Extract visible text from HTML (tags, entities decoded minimally). */
export function visibleText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&bull;/g, "•");
}

export function collectCodePoints(text: string): { latin: string[]; cjk: string[] } {
  const latin = new Set<string>();
  const cjk = new Set<string>();
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp === undefined || cp < 0x20) continue;
    if (isCjkCodePoint(cp)) cjk.add(ch);
    else if (cp < 0x2e80) latin.add(ch);
  }
  // Always include printable ASCII so digits/labels never fall back.
  for (let cp = 0x20; cp < 0x7f; cp++) latin.add(String.fromCodePoint(cp));
  return { latin: [...latin].sort(), cjk: [...cjk].sort() };
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function unicodeRange(chars: string[]): string {
  return chars
    .flatMap((c) => {
      const cp = c.codePointAt(0);
      return cp === undefined ? [] : [`U+${cp.toString(16).toUpperCase()}`];
    })
    .join(", ");
}

export function fontRangeContains(range: string, cp: number): boolean {
  return range.split(",").some((part) => {
    const [start, end] = part.trim().replace(/^U\+/i, "").split("-");
    const low = Number.parseInt(start, 16),
      high = Number.parseInt(end ?? start, 16);
    return cp >= low && cp <= high;
  });
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export interface EmbeddedFonts {
  css: string;
  families: string[];
  cjkGlyphs: number;
  missing: string[];
}

/**
 * Build self-contained @font-face CSS for exactly the characters in `html`.
 * Failures are reported in `missing` (callers log them) rather than thrown.
 */
export async function buildEmbeddedFontCss(
  html: string,
  fetcher: FontFetcher,
  publicBase: string
): Promise<EmbeddedFonts> {
  const { latin, cjk } = collectCodePoints(visibleText(html));
  const base = new URL(publicBase);
  if (
    (base.protocol !== "https:" && base.hostname !== "localhost") ||
    base.username ||
    base.password
  )
    throw new Error("font_origin_invalid");
  const missing: string[] = [];
  const chars = [...latin, ...cjk];
  const jobs = LOCAL_FONT_FACES.flatMap((face) => {
    const covered = chars.filter((ch) => {
      const cp = ch.codePointAt(0);
      return cp !== undefined && fontRangeContains(face.unicodeRange, cp);
    });
    return covered.length ? [{ face, covered }] : [];
  });
  // Unknown CJK codepoints must not silently become a renderer-system font.
  if (
    cjk.some((ch) => {
      const cp = ch.codePointAt(0);
      return (
        cp !== undefined &&
        !jobs.some(
          ({ face }) => face.family === "Noto Serif SC" && fontRangeContains(face.unicodeRange, cp)
        )
      );
    })
  )
    missing.push("Noto Serif SC");
  const parts = await Promise.all(
    jobs.map(async ({ face, covered }) => {
      try {
        const res = await fetcher(new URL(face.path, base).href);
        if (!res.ok) throw new Error("font_binary_unavailable");
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (new TextDecoder().decode(bytes.subarray(0, 4)) !== "wOF2")
          throw new Error("font_binary_invalid");
        return `@font-face { font-family: '${face.family}'; font-style: ${face.style}; font-weight: ${face.weight}; font-display: swap; unicode-range: ${unicodeRange(covered)}; src: url(data:font/woff2;base64,${toBase64(bytes)}) format('woff2'); }`;
      } catch {
        missing.push(face.family);
        return "";
      }
    })
  );
  return {
    css: parts.join("\n"),
    families: [...new Set(jobs.map((j) => j.face.family))],
    cjkGlyphs: cjk.length,
    missing: [...new Set(missing)],
  };
}
