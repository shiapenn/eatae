/**
 * Sitemap generator — runs on predev/prebuild, writes public/sitemap.xml.
 *
 * ## Modification Guide
 * - **New public route**: add it to `entries` below AND to `src/config/seo.ts`.
 * - **Private routes** (/menu, /account, /admin) are deliberately excluded: shared
 *   menus are access-by-link personal documents, not public content. They are also
 *   Disallowed in public/robots.txt and marked noindex in the app, so the three
 *   signals agree.
 * - **lastmod** is intentionally omitted: this project has no authoritative
 *   per-page change timestamp, and a build-time date would be meaningless.
 */
import { writeFileSync } from "fs";
import { resolve } from "path";

const BASE_URL = "https://eatae.xyz";

interface SitemapEntry {
  path: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

const LEGAL_SLUGS = ["terms", "privacy", "cookies", "ai-disclaimer", "refund"];

const entries: SitemapEntry[] = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/pricing", changefreq: "monthly", priority: "0.8" },
  { path: "/support", changefreq: "monthly", priority: "0.5" },
  ...LEGAL_SLUGS.map((slug) => ({
    path: `/legal/${slug}`,
    changefreq: "yearly" as const,
    priority: "0.3",
  })),
];

function generateSitemap(list: SitemapEntry[]) {
  const urls = list.map((e) =>
    [
      `  <url>`,
      `    <loc>${BASE_URL}${e.path}</loc>`,
      e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
      e.priority ? `    <priority>${e.priority}</priority>` : null,
      `  </url>`,
    ]
      .filter(Boolean)
      .join("\n")
  );

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...urls,
    `</urlset>`,
    ``,
  ].join("\n");
}

writeFileSync(resolve("public/sitemap.xml"), generateSitemap(entries));
console.log(`sitemap.xml written (${entries.length} entries)`);
