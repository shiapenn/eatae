/**
 * ## Modification Guide: security regression tests for SEC-005 (CSP across hosting worker,
 * public/_headers, and social-preview OG HTML) and SEC-011 (Vary: User-Agent on /menu/:id).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyEdgeHeaders,
  CONTENT_SECURITY_POLICY,
  mergeVaryToken,
  SECURITY_HEADERS,
} from "../../worker/hosting/src/headers";
import hostingWorker from "../../worker/hosting/src/index";
import { htmlResponse, SOCIAL_PREVIEW_CSP } from "../../worker/social-preview/src/html";
import socialPreviewWorker from "../../worker/social-preview/src/index";
import { checkHostingHeaders, hostingHeaderViolations } from "../../scripts/checkHostingHeaders";

const MENU_ID = "37ed7f40-a7f2-4429-a786-a288e35eccfd";
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36";

describe("hosting and social-preview CSP + Vary security headers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emits strict default-src 'none'; frame-ancestors 'none' CSP and Vary: User-Agent on OG HTML", () => {
    const res = htmlResponse("<!doctype html><html><body>OG</body></html>");
    expect(SOCIAL_PREVIEW_CSP).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(res.headers.get("content-security-policy")).toBe(SOCIAL_PREVIEW_CSP);
    expect(res.headers.get("vary")).toBe("User-Agent");
  });

  it("keeps public/_headers in exact parity with SECURITY_HEADERS including CSP", () => {
    const publicHeaders = readFileSync(resolve(process.cwd(), "public/_headers"), "utf8");
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(publicHeaders).toContain(`${name}: ${value}`);
    }
    expect(CONTENT_SECURITY_POLICY).toContain(
      "script-src 'self' https://cdn.paddle.com https://maps.googleapis.com"
    );
    expect(CONTENT_SECURITY_POLICY).toContain("https://*.supabase.co");
    expect(CONTENT_SECURITY_POLICY).toContain("https://*.paddle.com");
    expect(CONTENT_SECURITY_POLICY).toContain("https://nominatim.openstreetmap.org");
    expect(CONTENT_SECURITY_POLICY).toContain("https://*.sentry.io");
    expect(CONTENT_SECURITY_POLICY).toContain("object-src 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("base-uri 'self'");
    expect(CONTENT_SECURITY_POLICY).toContain("frame-ancestors 'none'");
  });

  it("merges Vary tokens without overwriting existing tokens or creating duplicates", () => {
    expect(mergeVaryToken(null, "User-Agent")).toBe("User-Agent");
    expect(mergeVaryToken("", "User-Agent")).toBe("User-Agent");
    expect(mergeVaryToken("Accept-Encoding", "User-Agent")).toBe("Accept-Encoding, User-Agent");
    expect(mergeVaryToken("Accept-Encoding, user-agent", "User-Agent")).toBe(
      "Accept-Encoding, user-agent"
    );
    expect(mergeVaryToken("*", "User-Agent")).toBe("*");
  });

  it("preserves stricter social-preview CSP when applyEdgeHeaders is called with preserveCsp", () => {
    const preview = htmlResponse("<!doctype html><html></html>");
    const wrapped = applyEdgeHeaders(preview, `/menu/${MENU_ID}`, {
      preserveCacheControl: true,
      preserveCsp: true,
      varyUserAgent: true,
    });
    expect(wrapped.headers.get("content-security-policy")).toBe(SOCIAL_PREVIEW_CSP);
    expect(wrapped.headers.get("vary")).toBe("User-Agent");
    expect(wrapped.headers.get("cache-control")).toBe("public, max-age=300");
  });

  it("sets Vary: User-Agent on both crawler OG and browser SPA responses for /menu/:id in hosting worker", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          publicBaseUrl: "https://eatae.xyz",
          menu: {
            carte_blanche_phrase: "Autumn Table",
            location: "Singapore",
            dining_date: "2026-10-01",
            menu_data: { dishes: [{ name: "Braised Tofu" }] },
          },
        }),
        { headers: { "Content-Type": "application/json" } }
      )
    );

    const env = {
      SITE_URL: "https://eatae.xyz",
      SUPABASE_FUNCTIONS_URL: "https://example.supabase.co/functions/v1",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key",
      ASSETS: {
        fetch: async () =>
          new Response('<!doctype html><div id="root"></div>', {
            status: 200,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              Vary: "Accept-Encoding",
            },
          }),
      },
    };

    const crawlerRes = await hostingWorker.fetch(
      new Request(`https://eatae.xyz/menu/${MENU_ID}`, {
        headers: { "User-Agent": "Twitterbot/1.0" },
      }),
      env
    );
    expect(crawlerRes.headers.get("x-social-preview")).toBe("eatae-worker");
    expect(crawlerRes.headers.get("content-security-policy")).toBe(SOCIAL_PREVIEW_CSP);
    expect(crawlerRes.headers.get("vary")).toBe("User-Agent");

    const browserRes = await hostingWorker.fetch(
      new Request(`https://eatae.xyz/menu/${MENU_ID}`, {
        headers: { "User-Agent": BROWSER_UA },
      }),
      env
    );
    expect(browserRes.headers.get("x-social-preview")).toBeNull();
    expect(browserRes.headers.get("content-security-policy")).toBe(CONTENT_SECURITY_POLICY);
    expect(browserRes.headers.get("vary")).toBe("Accept-Encoding, User-Agent");

    const pricingRes = await hostingWorker.fetch(
      new Request("https://eatae.xyz/pricing", {
        headers: { "User-Agent": BROWSER_UA },
      }),
      env
    );
    expect(pricingRes.headers.get("content-security-policy")).toBe(CONTENT_SECURITY_POLICY);
    expect(pricingRes.headers.get("vary")).toBe("Accept-Encoding");
  });

  it("sets Vary: User-Agent on both crawler OG and browser passthrough for /menu/:id in social-preview worker", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("/shared-menu")) {
        return new Response(
          JSON.stringify({
            menu: {
              carte_blanche_phrase: "Spring Dinner",
              location: "Kyoto",
              dining_date: "2026-04-01",
              menu_data: { dishes: [{ name: "Bamboo Shoot Broth" }] },
            },
          }),
          { headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("<html>SPA</html>", {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          Vary: "Accept-Encoding",
        },
      });
    });

    const env = {
      SITE_URL: "https://eatae.xyz",
      SUPABASE_FUNCTIONS_URL: "https://example.supabase.co/functions/v1",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key",
    };

    const crawlerRes = await socialPreviewWorker.fetch(
      new Request(`https://eatae.xyz/menu/${MENU_ID}`, {
        headers: { "User-Agent": "WhatsApp/2.23" },
      }),
      env
    );
    expect(crawlerRes.headers.get("content-security-policy")).toBe(SOCIAL_PREVIEW_CSP);
    expect(crawlerRes.headers.get("vary")).toBe("User-Agent");

    const browserRes = await socialPreviewWorker.fetch(
      new Request(`https://eatae.xyz/menu/${MENU_ID}`, {
        headers: { "User-Agent": BROWSER_UA },
      }),
      env
    );
    expect(browserRes.headers.get("vary")).toBe("Accept-Encoding, User-Agent");

    const nonPreviewRes = await socialPreviewWorker.fetch(
      new Request("https://eatae.xyz/pricing", {
        headers: { "User-Agent": BROWSER_UA },
      }),
      env
    );
    expect(nonPreviewRes.headers.get("vary")).toBe("Accept-Encoding");
  });

  it("checkHostingHeaders guard passes on repo and fails on missing CSP or missing Vary", () => {
    expect(() => checkHostingHeaders()).not.toThrow();

    const missingCspViolations = hostingHeaderViolations({
      securityHeaders: { ...SECURITY_HEADERS, "Content-Security-Policy": "" },
      publicHeadersText: "",
      socialPreviewCsp: "default-src *",
      socialPreviewResponse: new Response("ok"),
    });
    expect(missingCspViolations.some((v) => v.includes("missing Content-Security-Policy"))).toBe(
      true
    );
    expect(missingCspViolations.some((v) => v.includes("SOCIAL_PREVIEW_CSP"))).toBe(true);
    expect(missingCspViolations.some((v) => v.includes("Vary: User-Agent"))).toBe(true);
  });
});
