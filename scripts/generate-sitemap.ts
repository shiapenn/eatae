/**
 * Sitemap generator — runs on predev/prebuild, writes public/sitemap.xml.
 *
 * ## Modification Guide
 * - **New public route**: add it to `SITEMAP_ENTRIES` below AND to `src/config/seo.ts`.
 * - **Private routes** (/menu, /account, /admin, /checkout) are deliberately excluded:
 *   shared menus are access-by-link personal documents, not public content. They are also
 *   Disallowed in public/robots.txt, sent `X-Robots-Tag: noindex, nofollow` at the edge,
 *   and marked noindex in the app, so all signals agree.
 * - **lastmod** is intentionally omitted: this project has no authoritative
 *   per-page change timestamp, and a build-time date would be meaningless.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_BASE_URL = "https://eatae.xyz";

export interface SitemapEntry {
  path: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

export const LEGAL_SLUGS = ["terms", "privacy", "cookies", "ai-disclaimer", "refund"] as const;

export const PRIVATE_PATH_PREFIXES = ["/menu", "/account", "/admin", "/checkout"] as const;

export const SITEMAP_ENTRIES: readonly SitemapEntry[] = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/pricing", changefreq: "monthly", priority: "0.8" },
  { path: "/support", changefreq: "monthly", priority: "0.5" },
  ...LEGAL_SLUGS.map((slug) => ({
    path: `/legal/${slug}`,
    changefreq: "yearly" as const,
    priority: "0.3",
  })),
];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isPrivatePath(path: string): boolean {
  return PRIVATE_PATH_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export function resolveBaseUrl(configured?: string): string {
  if (typeof configured === "string" && configured.trim().length > 0) {
    try {
      const parsed = new URL(configured.trim());
      if (
        parsed.protocol === "https:" &&
        !parsed.username &&
        !parsed.password &&
        !parsed.search &&
        !parsed.hash &&
        parsed.pathname === "/"
      ) {
        return parsed.origin;
      }
    } catch {
      // Fall back to canonical production origin on malformed overrides.
    }
  }
  return DEFAULT_BASE_URL;
}

export function generateSitemap(
  list: readonly SitemapEntry[],
  baseUrl: string = DEFAULT_BASE_URL
): string {
  const origin = resolveBaseUrl(baseUrl);
  const urls = list.map((entry) => {
    if (!entry.path.startsWith("/")) {
      throw new Error(`Sitemap entry path must start with '/': ${entry.path}`);
    }
    if (isPrivatePath(entry.path)) {
      throw new Error(`Private route must not be included in sitemap: ${entry.path}`);
    }
    return [
      `  <url>`,
      `    <loc>${escapeXml(`${origin}${entry.path}`)}</loc>`,
      entry.changefreq ? `    <changefreq>${entry.changefreq}</changefreq>` : null,
      entry.priority ? `    <priority>${entry.priority}</priority>` : null,
      `  </url>`,
    ]
      .filter(Boolean)
      .join("\n");
  });

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...urls,
    `</urlset>`,
    ``,
  ].join("\n");
}

const isMainModule =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const baseUrl = resolveBaseUrl(process.env.SITEMAP_BASE_URL);
  writeFileSync(resolve("public/sitemap.xml"), generateSitemap(SITEMAP_ENTRIES, baseUrl));
  console.log(`sitemap.xml written (${SITEMAP_ENTRIES.length} entries, base: ${baseUrl})`);
}
