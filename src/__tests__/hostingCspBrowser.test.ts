/**
 * ## Modification Guide: real Chromium check that the built SPA served through the hosting
 * worker with production `Content-Security-Policy` loads cleanly with zero CSP violations
 * and zero runtime page errors, and that crawler OG HTML enforces strict `default-src 'none'`.
 */
import { createServer, type Server } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";
import { build } from "vite";
import { describe, expect, it } from "vitest";
import { CONTENT_SECURITY_POLICY } from "../../worker/hosting/src/headers";
import hostingWorker from "../../worker/hosting/src/index";
import {
  htmlResponse,
  renderPreviewHtml,
  SOCIAL_PREVIEW_CSP,
} from "../../worker/social-preview/src/html";

const MIME_BY_EXT: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function createLocalAssetsBinding(distDir: string) {
  return {
    async fetch(input: Request | string): Promise<Response> {
      const req = typeof input === "string" ? new Request(input) : input;
      const url = new URL(req.url);
      const normalized = url.pathname === "/" ? "/index.html" : url.pathname.replace(/\/+$/, "");
      const candidate = resolve(distDir, `.${normalized}`);

      if (candidate.startsWith(distDir) && existsSync(candidate) && statSync(candidate).isFile()) {
        const ext = extname(candidate).toLowerCase();
        return new Response(readFileSync(candidate), {
          status: 200,
          headers: { "Content-Type": MIME_BY_EXT[ext] ?? "application/octet-stream" },
        });
      }

      const ext = extname(normalized).toLowerCase();
      if (
        normalized.startsWith("/assets/") ||
        normalized.startsWith("/fonts/") ||
        (ext && ext !== ".html")
      ) {
        return new Response("Not Found", { status: 404 });
      }

      return new Response(readFileSync(resolve(distDir, "index.html")), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    },
  };
}

async function startHostingPreviewServer(
  distDir: string
): Promise<{ server: Server; url: string }> {
  const assets = createLocalAssetsBinding(distDir);
  const server = createServer(async (req, res) => {
    const origin = `http://${req.headers.host ?? "127.0.0.1"}`;
    const webReq = new Request(new URL(req.url ?? "/", origin), {
      method: req.method ?? "GET",
      headers: req.headers as Record<string, string>,
    });

    const webRes =
      req.url === "/__csp-og-preview"
        ? htmlResponse(
            renderPreviewHtml({
              title: "CSP Preview | Eatae",
              description: "Static OG preview document",
              image: `${origin}/og-image.jpg`,
              url: `${origin}/menu/37ed7f40-a7f2-4429-a786-a288e35eccfd`,
            })
          )
        : await hostingWorker.fetch(webReq, { ASSETS: assets });

    res.statusCode = webRes.status;
    webRes.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });
    const buf = Buffer.from(await webRes.arrayBuffer());
    res.end(buf);
  });

  await new Promise<void>((resolveListen) => {
    server.listen(0, "127.0.0.1", () => resolveListen());
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind local hosting CSP test server");
  }
  return { server, url: `http://127.0.0.1:${addr.port}` };
}

describe("production CSP enforcement in Chromium", () => {
  it("loads core SPA routes with production CSP header and zero CSP violations", async () => {
    const tmpOut = mkdtempSync(join(tmpdir(), "eatae-csp-dist-"));
    const prevSupabaseUrl = process.env.VITE_SUPABASE_URL;
    const prevSupabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    // Always use a stub `*.supabase.co` origin (matching production CSP) so
    // `vitest.browser.global-setup.ts`'s `.invalid` placeholder never triggers
    // false connect-src violations and all requests are intercepted offline.
    process.env.VITE_SUPABASE_URL = "https://test.supabase.co";
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_placeholder";

    let server: Server | undefined;
    const browser = await chromium.launch({ headless: true });

    try {
      await build({
        configFile: resolve(process.cwd(), "vite.config.ts"),
        logLevel: "silent",
        build: {
          outDir: tmpOut,
          emptyOutDir: true,
        },
      });

      const started = await startHostingPreviewServer(tmpOut);
      server = started.server;

      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      page.setDefaultTimeout(15000);

      // Stub external Supabase requests so no live network calls are made during offline CI.
      await page.route("https://test.supabase.co/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([]),
        })
      );

      const cspViolations: string[] = [];
      const pageErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      page.on("console", (msg) => {
        if (
          msg.type() === "error" &&
          msg.text().toLowerCase().includes("content security policy")
        ) {
          cspViolations.push(msg.text());
        }
      });

      await page.addInitScript(() => {
        window.addEventListener("securitypolicyviolation", (event) => {
          (window as unknown as { __cspViolations?: string[] }).__cspViolations ??= [];
          (window as unknown as { __cspViolations: string[] }).__cspViolations.push(
            `${event.violatedDirective}: ${event.blockedURI}`
          );
        });
      });

      for (const routePath of [
        "/",
        "/pricing",
        "/support",
        "/legal/terms",
        "/menu/37ed7f40-a7f2-4429-a786-a288e35eccfd",
      ]) {
        const response = await page.goto(`${started.url}${routePath}`, {
          waitUntil: "networkidle",
        });
        expect(response?.status()).toBe(200);
        expect(response?.headers()["content-security-policy"]).toBe(CONTENT_SECURITY_POLICY);
        if (routePath.startsWith("/menu/")) {
          expect(response?.headers()["vary"]).toBe("User-Agent");
        }
        await page.waitForSelector("header");

        const collected = await page.evaluate(
          () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? []
        );
        expect(collected).toEqual([]);
      }

      // Verify crawler OG preview emits strict default-src 'none'; frame-ancestors 'none'
      const ogRes = await page.goto(`${started.url}/__csp-og-preview`, {
        waitUntil: "domcontentloaded",
      });
      expect(ogRes?.status()).toBe(200);
      expect(ogRes?.headers()["content-security-policy"]).toBe(SOCIAL_PREVIEW_CSP);
      expect(ogRes?.headers()["vary"]).toBe("User-Agent");

      expect(cspViolations).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      await browser.close();
      await new Promise<void>((resolveClose) => {
        if (!server) return resolveClose();
        server.close(() => resolveClose());
      });
      rmSync(tmpOut, { recursive: true, force: true });
      if (prevSupabaseUrl === undefined) delete process.env.VITE_SUPABASE_URL;
      else process.env.VITE_SUPABASE_URL = prevSupabaseUrl;
      if (prevSupabaseKey === undefined) delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      else process.env.VITE_SUPABASE_PUBLISHABLE_KEY = prevSupabaseKey;
    }
  }, 120_000);
});
