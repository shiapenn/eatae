/**
 * Local emulation and configuration verification suite for WP6 Cloudflare hosting.
 *
 * Emulates Cloudflare Workers Static Assets (`not_found_handling = "single-page-application"`,
 * `run_worker_first` asset bypass + `_headers`) against the real built `dist/` directory,
 * and validates redirects, edge security headers, private-route noindex, crawler social
 * previews, sitemap generation, and zero retired-project references across WP6 owned files.
 *
 * Run: bun worker/hosting/test/hosting.test.mjs
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import hostingWorker from "../src/index.ts";
import {
  CONTENT_SECURITY_POLICY,
  PRIVATE_NOINDEX_PREFIXES,
  SECURITY_HEADERS,
} from "../src/headers.ts";
import { SOCIAL_PREVIEW_CSP } from "../../social-preview/src/html.ts";
import {
  DEFAULT_BASE_URL,
  generateSitemap,
  resolveBaseUrl,
  SITEMAP_ENTRIES,
} from "../../../scripts/generate-sitemap.ts";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const DIST_DIR = resolve(REPO_ROOT, "dist");

const MENU_ID = "37ed7f40-a7f2-4429-a786-a288e35eccfd";
const UNSHARED_ID = "8640e7e8-bdda-4941-a8d2-2776051b3a2d";
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36";

const MIME_BY_EXT = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const results = [];
function check(name, cond, extra = "") {
  results.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) process.exitCode = 1;
}

/**
 * Strips // line comments outside string literals so wrangler.jsonc can be JSON.parsed.
 */
function parseJsonc(raw) {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < raw.length && raw[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    out += ch;
  }
  return JSON.parse(out);
}

/**
 * Local emulator for Cloudflare Workers Static Assets (`not_found_handling = "single-page-application"`).
 * Serves existing files from `dist/`, returns 404 for missing file-like assets (has file extension
 * under `/assets/` or `/fonts/`), and serves `dist/index.html` (HTTP 200) for SPA routes.
 */
function createDistAssetsEmulator(distDir) {
  return {
    async fetch(input) {
      const req = typeof input === "string" ? new Request(input) : input;
      const url = new URL(req.url);
      let rawPath = url.pathname;
      try {
        rawPath = decodeURIComponent(url.pathname);
      } catch {
        // Malformed percent-encoding cannot match a static file; falls through to SPA index.html.
      }
      const normalized = rawPath === "/" ? "/index.html" : rawPath.replace(/\/+$/, "");
      const candidate = resolve(distDir, `.${normalized}`);

      if (candidate.startsWith(distDir) && existsSync(candidate) && statSync(candidate).isFile()) {
        const ext = extname(candidate).toLowerCase();
        const body = readFileSync(candidate);
        return new Response(req.method === "HEAD" ? null : body, {
          status: 200,
          headers: { "Content-Type": MIME_BY_EXT[ext] ?? "application/octet-stream" },
        });
      }

      // Missing static file under /assets or /fonts (or with a known static asset extension) -> 404
      const ext = extname(normalized).toLowerCase();
      if (
        normalized.startsWith("/assets/") ||
        normalized.startsWith("/fonts/") ||
        (ext && ext !== ".html")
      ) {
        return new Response("Not Found", {
          status: 404,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }

      // SPA fallback -> dist/index.html (HTTP 200)
      const indexHtml = readFileSync(resolve(distDir, "index.html"));
      return new Response(req.method === "HEAD" ? null : indexHtml, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    },
  };
}

function assertAllSecurityHeaders(label, res, overrides = {}) {
  for (const [name, defaultExpected] of Object.entries(SECURITY_HEADERS)) {
    const expected = Object.prototype.hasOwnProperty.call(overrides, name)
      ? overrides[name]
      : defaultExpected;
    const actual = res.headers.get(name);
    check(
      `${label}: header ${name}`,
      actual === expected,
      actual === expected ? "" : `got ${JSON.stringify(actual)}`
    );
  }
}

function hasVaryToken(res, token) {
  const raw = res.headers.get("vary");
  if (!raw) return false;
  return raw
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .includes(token.toLowerCase());
}

/* ------------------------------------------------------------------ */
/* 1. Build output & static Cloudflare config checks                   */
/* ------------------------------------------------------------------ */

check("dist/ directory exists (run `bun run build` first)", existsSync(DIST_DIR));
check("dist/index.html exists", existsSync(resolve(DIST_DIR, "index.html")));
check("dist/_headers copied from public/_headers", existsSync(resolve(DIST_DIR, "_headers")));
check("dist/_redirects copied from public/_redirects", existsSync(resolve(DIST_DIR, "_redirects")));
check("dist/sitemap.xml exists", existsSync(resolve(DIST_DIR, "sitemap.xml")));
check("dist/robots.txt exists", existsSync(resolve(DIST_DIR, "robots.txt")));

// Parse & verify root wrangler.jsonc
{
  const rawWrangler = readFileSync(resolve(REPO_ROOT, "wrangler.jsonc"), "utf8");
  const config = parseJsonc(rawWrangler);
  check("wrangler.jsonc name is eatae-web", config.name === "eatae-web");
  check("wrangler.jsonc main points to hosting worker", config.main === "worker/hosting/src/index.ts");
  check("wrangler.jsonc enables preview_urls", config.preview_urls === true);
  check("wrangler.jsonc assets directory is ./dist", config.assets?.directory === "./dist");
  check("wrangler.jsonc assets binding is ASSETS", config.assets?.binding === "ASSETS");
  check(
    "wrangler.jsonc enables SPA fallback",
    config.assets?.not_found_handling === "single-page-application"
  );
  check("wrangler.jsonc disables workers_dev on production", config.workers_dev === false);
  check(
    "wrangler.jsonc attaches eatae.xyz Custom Domain route post-cutover",
    Array.isArray(config.routes) &&
      config.routes.length === 1 &&
      config.routes[0]?.pattern === "eatae.xyz" &&
      config.routes[0]?.custom_domain === true
  );
  check(
    "wrangler.jsonc staging keeps workers_dev enabled with no production routes",
    config.env?.staging?.workers_dev === true && config.env?.staging?.routes === undefined
  );
  check(
    "wrangler.jsonc staging disables canonical redirect and leaves SITE_URL empty for preview origin fallback",
    config.env?.staging?.vars?.SITE_URL === "" &&
      config.env?.staging?.vars?.CANONICAL_HOST === "" &&
      config.env?.staging?.vars?.REDIRECT_HOSTS === ""
  );
  const socialPkg = JSON.parse(
    readFileSync(resolve(REPO_ROOT, "worker/social-preview/package.json"), "utf8")
  );
  check(
    "worker/social-preview deploy passes -c wrangler.toml explicitly",
    typeof socialPkg.scripts?.deploy === "string" &&
      socialPkg.scripts.deploy.includes("-c wrangler.toml")
  );
  check(
    "wrangler.jsonc production canonical host is eatae.xyz",
    config.vars?.CANONICAL_HOST === "eatae.xyz" && config.vars?.REDIRECT_HOSTS === "www.eatae.xyz"
  );
}

// Parse & verify public/_headers parity with SECURITY_HEADERS
{
  const rawHeaders = readFileSync(resolve(REPO_ROOT, "public/_headers"), "utf8");
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    check(
      `public/_headers defines ${name}`,
      rawHeaders.includes(`${name}: ${value}`)
    );
  }
  check(
    "public/_headers detaches Cache-Control before immutable /assets/*",
    rawHeaders.includes("/assets/*\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable")
  );
  check(
    "public/_headers detaches Cache-Control before immutable /fonts/*",
    rawHeaders.includes("/fonts/*\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable")
  );
  for (const prefix of PRIVATE_NOINDEX_PREFIXES) {
    check(
      `public/_headers sets X-Robots-Tag noindex on ${prefix}`,
      rawHeaders.includes(`${prefix}\n  X-Robots-Tag: noindex, nofollow`) &&
        rawHeaders.includes(`${prefix}/*\n  X-Robots-Tag: noindex, nofollow`)
    );
  }
}

// Parse & verify public/_redirects uses valid Workers Static Assets relative-path syntax
{
  const rawRedirects = readFileSync(resolve(REPO_ROOT, "public/_redirects"), "utf8");
  const ruleLines = rawRedirects
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
  check("public/_redirects has at least one rule", ruleLines.length > 0);
  for (const rule of ruleLines) {
    const parts = rule.split(/\s+/);
    check(
      `public/_redirects rule uses relative source path: "${rule}"`,
      parts.length === 3 && parts[0].startsWith("/") && parts[1].startsWith("/")
    );
  }
}

// Sitemap verification
{
  const generated = generateSitemap(SITEMAP_ENTRIES, DEFAULT_BASE_URL);
  const publicSitemap = readFileSync(resolve(REPO_ROOT, "public/sitemap.xml"), "utf8");
  const distSitemap = readFileSync(resolve(DIST_DIR, "sitemap.xml"), "utf8");
  check("public/sitemap.xml matches scripts/generate-sitemap.ts", publicSitemap === generated);
  check("dist/sitemap.xml matches public/sitemap.xml", distSitemap === publicSitemap);
  check("sitemap includes root, pricing, support, and 5 legal pages", SITEMAP_ENTRIES.length === 8);
  for (const privatePrefix of PRIVATE_NOINDEX_PREFIXES) {
    check(
      `sitemap excludes private prefix ${privatePrefix}`,
      !publicSitemap.includes(`<loc>${DEFAULT_BASE_URL}${privatePrefix}`)
    );
  }
  check(
    "resolveBaseUrl rejects javascript: and http:// overrides",
    resolveBaseUrl("javascript:alert(1)") === DEFAULT_BASE_URL &&
      resolveBaseUrl("http://eatae.xyz") === DEFAULT_BASE_URL &&
      resolveBaseUrl("https://staging.eatae.xyz/") === "https://staging.eatae.xyz"
  );
  let threwOnPrivate = false;
  try {
    generateSitemap([{ path: "/menu/secret" }], DEFAULT_BASE_URL);
  } catch {
    threwOnPrivate = true;
  }
  check("generateSitemap refuses private route entries", threwOnPrivate);
}

/* ------------------------------------------------------------------ */
/* 2. Local emulation against real dist/ + mocked backend shared-menu  */
/* ------------------------------------------------------------------ */

const realFetch = globalThis.fetch;
let lastGatewayUrl = null;
let lastGatewayHeaders = null;
let failBackendWith503 = false;

globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.includes("/shared-menu")) {
    lastGatewayUrl = url;
    lastGatewayHeaders = new Headers(init?.headers);
    if (failBackendWith503) {
      return new Response(JSON.stringify({ error: "content_unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      });
    }
    const rawBody = init?.body ?? (typeof input === "string" ? undefined : input.body);
    const body = JSON.parse(rawBody ?? "{}");
    if (body.menuId === UNSHARED_ID) {
      return new Response(JSON.stringify({ error: "Menu not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        publicBaseUrl: "https://eatae.xyz/",
        menu: {
          carte_blanche_phrase: 'Autumn <Table> & "Feast"',
          location: "Kuala Lumpur",
          dining_date: "2026-09-16",
          menu_data: { dishes: [{ name: "Chilled Melon" }, { name: "Clay Pot Rice" }] },
        },
      }),
      { headers: { "Content-Type": "application/json" } }
    );
  }
  throw new Error(`Unexpected outbound fetch in local emulation test: ${url}`);
};

const ASSETS = createDistAssetsEmulator(DIST_DIR);

const PROD_ENV = {
  ASSETS,
  SITE_URL: "https://eatae.xyz",
  CANONICAL_HOST: "eatae.xyz",
  REDIRECT_HOSTS: "www.eatae.xyz",
  SUPABASE_FUNCTIONS_URL: "https://new-project-example.supabase.co/functions/v1",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example_public_key",
};

const STAGING_ENV = {
  ASSETS,
  SITE_URL: "",
  CANONICAL_HOST: "",
  REDIRECT_HOSTS: "",
  SUPABASE_FUNCTIONS_URL: "https://new-staging-example.supabase.co/functions/v1",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_staging_public_key",
};

const request = (url, headers = {}, env = PROD_ENV, method = "GET") =>
  hostingWorker.fetch(new Request(url, { method, headers }), env);

// 2a. Canonical host (www -> apex) & HTTP -> HTTPS redirects
{
  const r1 = await request("https://www.eatae.xyz/", { "User-Agent": BROWSER_UA });
  check("www root redirects 301 to apex", r1.status === 301 && r1.headers.get("location") === "https://eatae.xyz/");
  assertAllSecurityHeaders("www redirect", r1);

  const r2 = await request(`https://www.eatae.xyz/menu/${MENU_ID}?ref=whatsapp`, {
    "User-Agent": "WhatsApp/2.23",
  });
  check(
    "www crawler deep-link redirects 301 preserving path + query",
    r2.status === 301 && r2.headers.get("location") === `https://eatae.xyz/menu/${MENU_ID}?ref=whatsapp`
  );

  const r3 = await request("http://eatae.xyz/pricing?cycle=annual", { "User-Agent": BROWSER_UA });
  check(
    "http apex upgrades 301 to https preserving path + query",
    r3.status === 301 && r3.headers.get("location") === "https://eatae.xyz/pricing?cycle=annual"
  );

  const r4 = await request("http://www.eatae.xyz/user/menus?tab=saved", { "User-Agent": BROWSER_UA });
  check(
    "http www legacy /user/menus collapses into single-hop 301 to https://eatae.xyz/menu",
    r4.status === 301 && r4.headers.get("location") === "https://eatae.xyz/menu?tab=saved"
  );

  const r5 = await request("https://eatae.xyz/user/menus", { "User-Agent": BROWSER_UA });
  check(
    "apex legacy /user/menus redirects 301 to /menu",
    r5.status === 301 && r5.headers.get("location") === "https://eatae.xyz/menu"
  );

  const r6 = await request("https://pr-42-eatae-web-staging.workers.dev/pricing", { "User-Agent": BROWSER_UA }, STAGING_ENV);
  check("staging preview URL is NOT redirected to production", r6.status === 200);
}

// 2b. SPA routes serve real dist/index.html (HTTP 200) with security + cache + robots headers
for (const path of ["/", "/pricing", "/support", "/legal/privacy", "/unknown-client-route"]) {
  const res = await request(`https://eatae.xyz${path}`, { "User-Agent": BROWSER_UA });
  const html = await res.text();
  check(`SPA public route ${path} returns 200 HTML`, res.status === 200 && html.includes('<div id="root">'));
  check(
    `SPA public route ${path} sets must-revalidate`,
    res.headers.get("cache-control") === "public, max-age=0, must-revalidate"
  );
  check(`SPA public route ${path} omits noindex`, res.headers.get("x-robots-tag") === null);
  assertAllSecurityHeaders(`SPA ${path}`, res);
}

for (const path of ["/menu", `/menu/${MENU_ID}`, "/account/settings", "/admin/toolkits/monetization", "/checkout/paddle"]) {
  const res = await request(`https://eatae.xyz${path}`, { "User-Agent": BROWSER_UA });
  const html = await res.text();
  check(`SPA private route ${path} returns 200 HTML`, res.status === 200 && html.includes('<div id="root">'));
  check(
    `SPA private route ${path} sets X-Robots-Tag: noindex, nofollow`,
    res.headers.get("x-robots-tag") === "noindex, nofollow"
  );
  if (path === `/menu/${MENU_ID}`) {
    check(
      `SPA social-preview route ${path} sets Vary: User-Agent`,
      hasVaryToken(res, "User-Agent"),
      `got ${JSON.stringify(res.headers.get("vary"))}`
    );
  } else {
    check(
      `SPA non-preview route ${path} omits Vary: User-Agent`,
      !hasVaryToken(res, "User-Agent"),
      `got ${JSON.stringify(res.headers.get("vary"))}`
    );
  }
  assertAllSecurityHeaders(`SPA ${path}`, res);
}

// Verify Vary: User-Agent merges without overwriting existing Vary tokens on /menu/:id
{
  const varyPreservingAssets = {
    async fetch(input) {
      const res = await ASSETS.fetch(input);
      const headers = new Headers(res.headers);
      headers.set("Vary", "Accept-Encoding");
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers,
      });
    },
  };
  const mergedRes = await request(
    `https://eatae.xyz/menu/${MENU_ID}`,
    { "User-Agent": BROWSER_UA },
    { ...PROD_ENV, ASSETS: varyPreservingAssets }
  );
  check(
    "SPA /menu/:id merges Vary: User-Agent with existing Accept-Encoding",
    mergedRes.headers.get("vary") === "Accept-Encoding, User-Agent",
    `got ${JSON.stringify(mergedRes.headers.get("vary"))}`
  );
}

// 2c. Real static assets from dist/ + missing asset 404
{
  const assetsDir = resolve(DIST_DIR, "assets");
  const jsAsset = readdirSync(assetsDir).find((f) => f.endsWith(".js"));
  check("dist/assets contains a hashed JS bundle", Boolean(jsAsset));

  const assetRes = await request(`https://eatae.xyz/assets/${jsAsset}`, { "User-Agent": BROWSER_UA });
  check("hashed JS asset returns 200", assetRes.status === 200);
  check(
    "hashed JS asset is cached immutable",
    assetRes.headers.get("cache-control") === "public, max-age=31536000, immutable"
  );
  assertAllSecurityHeaders("hashed JS asset", assetRes);

  const missingAssetRes = await request("https://eatae.xyz/assets/does-not-exist-wp6.js", {
    "User-Agent": BROWSER_UA,
  });
  check("missing static asset returns 404 (not SPA index.html)", missingAssetRes.status === 404);
  assertAllSecurityHeaders("missing asset 404", missingAssetRes);

  const sitemapRes = await request("https://eatae.xyz/sitemap.xml", { "User-Agent": "Googlebot/2.1" });
  const sitemapXml = await sitemapRes.text();
  check(
    "/sitemap.xml returns 200 XML with 3600s cache",
    sitemapRes.status === 200 &&
      sitemapXml.includes("<urlset") &&
      sitemapRes.headers.get("cache-control") === "public, max-age=3600"
  );

  const robotsRes = await request("https://eatae.xyz/robots.txt", { "User-Agent": "Googlebot/2.1" });
  const robotsTxt = await robotsRes.text();
  check(
    "/robots.txt returns 200 with Sitemap directive",
    robotsRes.status === 200 &&
      robotsTxt.includes("Sitemap: https://eatae.xyz/sitemap.xml") &&
      robotsRes.headers.get("cache-control") === "public, max-age=3600"
  );
}

// 2d. Crawler OpenGraph social previews for shared menus
{
  for (const ua of [
    "facebookexternalhit/1.1",
    "Twitterbot/1.0",
    "WhatsApp/2.23",
    "Slackbot-LinkExpanding 1.0",
    "Discordbot/2.0",
  ]) {
    const res = await request(`https://eatae.xyz/menu/${MENU_ID}`, { "User-Agent": ua });
    const body = await res.text();
    check(`crawler ${ua} receives 200 preview HTML`, res.status === 200 && res.headers.get("x-social-preview") === "eatae-worker");
    check(`crawler ${ua} content-type is text/html; charset=utf-8`, res.headers.get("content-type") === "text/html; charset=utf-8");
    check(`crawler ${ua} HTML-escapes title safely`, body.includes('content="Autumn &lt;Table&gt; &amp; &quot;Feast&quot; | Eatae"'));
    check(`crawler ${ua} includes dishes in og:description`, body.includes("Clay Pot Rice"));
    check(`crawler ${ua} sets X-Robots-Tag: noindex, nofollow`, res.headers.get("x-robots-tag") === "noindex, nofollow");
    check(`crawler ${ua} preserves 300s cache-control`, res.headers.get("cache-control") === "public, max-age=300");
    check(`crawler ${ua} sets Vary: User-Agent`, hasVaryToken(res, "User-Agent"), `got ${JSON.stringify(res.headers.get("vary"))}`);
    assertAllSecurityHeaders(`crawler ${ua}`, res, {
      "Content-Security-Policy": SOCIAL_PREVIEW_CSP,
    });
  }

  check(
    "SPA CSP includes required first-party and third-party origins",
    CONTENT_SECURITY_POLICY.includes("object-src 'none'") &&
      CONTENT_SECURITY_POLICY.includes("base-uri 'self'") &&
      CONTENT_SECURITY_POLICY.includes("frame-ancestors 'none'") &&
      CONTENT_SECURITY_POLICY.includes("https://*.supabase.co") &&
      CONTENT_SECURITY_POLICY.includes("https://cdn.paddle.com") &&
      CONTENT_SECURITY_POLICY.includes("https://*.paddle.com") &&
      CONTENT_SECURITY_POLICY.includes("https://maps.googleapis.com") &&
      CONTENT_SECURITY_POLICY.includes("https://maps.gstatic.com") &&
      CONTENT_SECURITY_POLICY.includes("https://places.googleapis.com") &&
      CONTENT_SECURITY_POLICY.includes("https://nominatim.openstreetmap.org") &&
      CONTENT_SECURITY_POLICY.includes("https://*.sentry.io")
  );
  check(
    "SOCIAL_PREVIEW_CSP is strict default-src 'none'; frame-ancestors 'none'",
    SOCIAL_PREVIEW_CSP === "default-src 'none'; frame-ancestors 'none'"
  );

  check(
    "shared-menu called with new project URL",
    lastGatewayUrl === `${PROD_ENV.SUPABASE_FUNCTIONS_URL}/shared-menu`
  );
  check(
    "publishable key sent on apikey header",
    lastGatewayHeaders?.get("apikey") === PROD_ENV.SUPABASE_PUBLISHABLE_KEY
  );
  check(
    "publishable key NOT sent in Authorization header (R8)",
    lastGatewayHeaders?.get("authorization") === null
  );

  // HEAD request for crawler
  const headRes = await request(`https://eatae.xyz/menu/${MENU_ID}`, { "User-Agent": "Twitterbot/1.0" }, PROD_ENV, "HEAD");
  check(
    "crawler HEAD returns 200 with empty body and preview headers",
    headRes.status === 200 &&
      headRes.headers.get("x-social-preview") === "eatae-worker" &&
      headRes.headers.get("content-security-policy") === SOCIAL_PREVIEW_CSP &&
      hasVaryToken(headRes, "User-Agent") &&
      (await headRes.text()) === ""
  );

  // Unshared menu (404 from backend) -> graceful fallback to SPA shell
  const unsharedRes = await request(`https://eatae.xyz/menu/${UNSHARED_ID}`, {
    "User-Agent": "facebookexternalhit/1.1",
  });
  const unsharedHtml = await unsharedRes.text();
  check(
    "unshared menu gracefully falls back to SPA shell with Vary: User-Agent",
    unsharedRes.status === 200 &&
      !unsharedRes.headers.get("x-social-preview") &&
      hasVaryToken(unsharedRes, "User-Agent") &&
      unsharedHtml.includes('<div id="root">')
  );

  // Backend 503 failure -> graceful fallback to SPA shell
  failBackendWith503 = true;
  const outageRes = await request(`https://eatae.xyz/menu/${MENU_ID}`, {
    "User-Agent": "Twitterbot/1.0",
  });
  failBackendWith503 = false;
  check(
    "backend 503 gracefully falls back to SPA shell with Vary: User-Agent",
    outageRes.status === 200 &&
      !outageRes.headers.get("x-social-preview") &&
      hasVaryToken(outageRes, "User-Agent") &&
      (await outageRes.text()).includes('<div id="root">')
  );

  // Missing backend config -> graceful fallback to SPA shell
  const unconfiguredRes = await request(
    `https://eatae.xyz/menu/${MENU_ID}`,
    { "User-Agent": "Twitterbot/1.0" },
    { ...PROD_ENV, SUPABASE_FUNCTIONS_URL: undefined, SUPABASE_PUBLISHABLE_KEY: undefined }
  );
  check(
    "missing worker Supabase vars gracefully falls back to SPA shell",
    unconfiguredRes.status === 200 &&
      !unconfiguredRes.headers.get("x-social-preview") &&
      (await unconfiguredRes.text()).includes('<div id="root">')
  );

  // Bot on /menu (bare), /menu/not-a-uuid, /menu/%E0%A4%A (malformed URI), or /pricing -> SPA shell (no 500/URIError)
  for (const nonPreviewPath of ["/menu", "/menu/not-a-uuid", "/menu/%E0%A4%A", "/pricing"]) {
    const r = await request(`https://eatae.xyz${nonPreviewPath}`, { "User-Agent": "Twitterbot/1.0" });
    check(
      `crawler on ${nonPreviewPath} receives SPA shell`,
      r.status === 200 && !r.headers.get("x-social-preview") && (await r.text()).includes('<div id="root">')
    );
  }

  // Whitespace-only SUPABASE_PUBLISHABLE_KEY falls back to SUPABASE_ANON_KEY
  {
    const legacyJwt = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.signature_placeholder";
    const r = await request(
      `https://eatae.xyz/menu/${MENU_ID}`,
      { "User-Agent": "Twitterbot/1.0" },
      {
        ...PROD_ENV,
        SUPABASE_PUBLISHABLE_KEY: "   ",
        SUPABASE_ANON_KEY: legacyJwt,
      }
    );
    check(
      "whitespace SUPABASE_PUBLISHABLE_KEY falls back to SUPABASE_ANON_KEY",
      r.status === 200 &&
        r.headers.get("x-social-preview") === "eatae-worker" &&
        lastGatewayHeaders?.get("apikey") === legacyJwt &&
        lastGatewayHeaders?.get("authorization") === `Bearer ${legacyJwt}`
    );
  }

  // Staging empty SITE_URL falls back to preview request origin when publicBaseUrl is absent
  {
    const prevFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.includes("/shared-menu")) {
        return new Response(
          JSON.stringify({
            menu: {
              carte_blanche_phrase: "Staging Preview Menu",
              location: "Singapore",
              dining_date: "2026-09-16",
              menu_data: { dishes: [{ name: "Laksa" }] },
            },
          }),
          { headers: { "Content-Type": "application/json" } }
        );
      }
      return prevFetch(input, init);
    };
    const r = await request(
      `https://pr-42-eatae-web-staging.workers.dev/menu/${MENU_ID}`,
      { "User-Agent": "facebookexternalhit/1.1" },
      STAGING_ENV
    );
    const body = await r.text();
    globalThis.fetch = prevFetch;
    check(
      "staging empty SITE_URL falls back to active preview url.origin",
      r.status === 200 &&
        r.headers.get("x-social-preview") === "eatae-worker" &&
        body.includes(`content="https://pr-42-eatae-web-staging.workers.dev/menu/${MENU_ID}"`) &&
        body.includes('content="https://pr-42-eatae-web-staging.workers.dev/og-image.jpg"')
    );
  }
}

/* ------------------------------------------------------------------ */
/* 3. Zero retired-project / baked-secret audit across WP6 configs     */
/* ------------------------------------------------------------------ */

{
  const configFiles = [
    "wrangler.jsonc",
    "public/_headers",
    "public/_redirects",
    "scripts/generate-sitemap.ts",
    "worker/hosting/src/index.ts",
    "worker/hosting/src/headers.ts",
    "worker/hosting/src/redirects.ts",
    "worker/social-preview/wrangler.toml",
    "worker/social-preview/src/index.ts",
    "worker/social-preview/src/dashboard-entry.ts",
    "worker/social-preview/src/registry.ts",
    "worker/social-preview/src/html.ts",
    "worker/social-preview/src/crawlers.ts",
    ".github/workflows/ci.yml",
  ];
  for (const rel of configFiles) {
    const content = readFileSync(resolve(REPO_ROOT, rel), "utf8");
    check(`no old project ref in ${rel}`, !content.includes("yityvtolpcpbmxqnddan"));
    check(`no old lovable.app host in ${rel}`, !content.includes("ibuildeatae.lovable.app"));
    check(`no baked JWT in ${rel}`, !content.includes("eyJhbGci"));
  }

  // ops-check.yml and preview-deploy.yml must NEVER invoke the old project URL (they only guard against it)
  for (const rel of [".github/workflows/ops-check.yml", ".github/workflows/preview-deploy.yml"]) {
    const content = readFileSync(resolve(REPO_ROOT, rel), "utf8");
    check(
      `${rel} has no hardcoded old project HTTPS URL`,
      !content.includes("https://yityvtolpcpbmxqnddan.supabase.co")
    );
    check(`${rel} explicitly guards against retired ref (case-insensitive)`, content.includes("grep -iq 'yityvtolpcpbmxqnddan'"));
  }
  {
    const previewYaml = readFileSync(resolve(REPO_ROOT, ".github/workflows/preview-deploy.yml"), "utf8");
    check(
      "preview-deploy.yml never silently falls back to vars.VITE_SUPABASE_URL or vars.VITE_SUPABASE_PUBLISHABLE_KEY",
      !previewYaml.includes("vars.VITE_SUPABASE_URL") &&
        !previewYaml.includes("vars.VITE_SUPABASE_PUBLISHABLE_KEY")
    );
  }
}

globalThis.fetch = realFetch;
console.log(results.join("\n"));
if (process.exitCode && process.exitCode !== 0) {
  console.error("\nOne or more WP6 hosting checks FAILED.");
} else {
  console.log(`\nAll ${results.length} WP6 hosting emulation & config checks PASSED.`);
}
