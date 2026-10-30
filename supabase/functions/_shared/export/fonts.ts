/**
 * Export font embedding (Phase 9).
 *
 * ## Modification Guide
 * - Runtime-independent: no Deno/browser globals; the HTTP fetcher is injected so
 *   vitest exercises the same subsetting logic the edge function runs.
 * - Families: change EXPORT_FONT_FAMILIES (names must match the CSS stacks used by
 *   the client menu card and server recipe pages).
 * - Data source: Google Fonts CSS2 `text=` subsetting, fetched by the edge function,
 *   then inlined as data: URIs so the headless renderer needs no network access.
 */

export interface ExportFontFamily {
  family: string;
  /** CSS2 axis spec, e.g. "ital,wght@0,400;1,400". */
  axes: string;
  script: "latin" | "cjk";
}

export const EXPORT_FONT_FAMILIES: ExportFontFamily[] = [
  {
    family: "Cormorant Garamond",
    axes: "ital,wght@0,300;0,400;0,500;0,600;1,400",
    script: "latin",
  },
  { family: "DM Sans", axes: "wght@400;500;600", script: "latin" },
  { family: "Noto Serif SC", axes: "wght@400;500;600", script: "cjk" },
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
    const cp = ch.codePointAt(0)!;
    if (cp < 0x20) continue;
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
  return chars.map((c) => `U+${c.codePointAt(0)!.toString(16).toUpperCase()}`).join(", ");
}

export function googleCssUrl(family: ExportFontFamily, chars: string[]): string {
  const fam = family.family.replace(/ /g, "+");
  return `https://fonts.googleapis.com/css2?family=${fam}:${family.axes}&text=${encodeURIComponent(
    chars.join("")
  )}&display=block`;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

/** Inline every url(...) in a Google CSS response and pin it to `chars`. */
async function inlineCss(css: string, chars: string[], fetcher: FontFetcher): Promise<string> {
  const urls = [
    ...new Set([...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com[^)]+)\)/g)].map((m) => m[1])),
  ];
  const data = new Map<string, string>();
  await Promise.all(
    urls.map(async (u) => {
      const res = await fetcher(u);
      if (!res.ok) throw new Error("font_binary_unavailable");
      const mime = res.headers.get("content-type") || "font/ttf";
      data.set(u, `data:${mime};base64,${toBase64(new Uint8Array(await res.arrayBuffer()))}`);
    })
  );
  const range = unicodeRange(chars);
  return css
    .replace(/url\((https:\/\/fonts\.gstatic\.com[^)]+)\)/g, (_m, u) => `url(${data.get(u)})`)
    .replace(/@font-face\s*{/g, `@font-face { unicode-range: ${range};`);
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
  fetcher: FontFetcher
): Promise<EmbeddedFonts> {
  const { latin, cjk } = collectCodePoints(visibleText(html));
  const jobs: Array<{ family: ExportFontFamily; chars: string[] }> = [];
  for (const family of EXPORT_FONT_FAMILIES) {
    const chars = family.script === "cjk" ? cjk : latin;
    for (const part of chunk(chars, CJK_CHUNK_SIZE)) jobs.push({ family, chars: part });
  }
  const missing: string[] = [];
  const parts = await Promise.all(
    jobs.map(async ({ family, chars }) => {
      try {
        const res = await fetcher(googleCssUrl(family, chars));
        if (!res.ok) throw new Error("font_css_unavailable");
        return await inlineCss(await res.text(), chars, fetcher);
      } catch {
        missing.push(family.family);
        return "";
      }
    })
  );
  return {
    css: parts.join("\n"),
    families: [...new Set(jobs.map((j) => j.family.family))],
    cjkGlyphs: cjk.length,
    missing: [...new Set(missing)],
  };
}
