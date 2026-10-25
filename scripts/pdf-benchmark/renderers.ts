/**
 * PDF Benchmark — PdfRenderer Interface and Vendor Adapters
 *
 * The `PdfRenderer` interface is the seam the production export platform
 * (plan §5.9.3) will also use, so the vendor chosen here drops straight in.
 * `local-chromium` is the fidelity baseline (Playwright), not a candidate.
 *
 * Secrets come from the environment only — never hardcode keys:
 *  - BROWSERLESS_API_KEY
 *  - CF_ACCOUNT_ID + CF_API_TOKEN (Browser Run - Edit only; the product was
 *    renamed from "Browser Rendering" and the endpoint is now /browser-run/pdf)
 *  - API2PDF_API_KEY
 */

import { requestAllowed, REJECT_NETWORK_PATTERN, RendererFailure } from "./requestPolicy";

export interface RenderResult {
  pdf: Uint8Array;
  latencyMs: number;
  blockedRequests?: number;
}

export interface PdfRenderer {
  readonly name: string;
  /** True when required credentials are present in the environment. */
  available(): boolean;
  render(html: string): Promise<RenderResult>;
}

const PDF_OPTIONS = {
  format: "A4",
  printBackground: true,
  margin: { top: "0", right: "0", bottom: "0", left: "0" },
} as const;

async function vendorPdf(provider: string, url: string, init: RequestInit): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(120000) });
  } catch {
    throw new RendererFailure(provider, null);
  }
  if (!response.ok)
    throw new RendererFailure(provider, response.status, response.headers.get("retry-after"));
  const pdf = new Uint8Array(await response.arrayBuffer());
  if (new TextDecoder().decode(pdf.subarray(0, 5)) !== "%PDF-")
    throw new RendererFailure(provider, response.status);
  return pdf;
}

export class LocalChromiumRenderer implements PdfRenderer {
  readonly name = "local-chromium";
  available(): boolean {
    return true;
  }
  async render(html: string): Promise<RenderResult> {
    const { chromium } = await import("playwright");
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      let blockedRequests = 0;
      // Block outbound requests except font CDNs, mirroring the production
      // isolation requirement while still testing web-font embedding.
      await page.route("**/*", (route) => {
        const url = route.request().url();
        const allowed = requestAllowed(url);
        if (!allowed) blockedRequests++;
        return allowed ? route.continue() : route.abort();
      });
      const started = performance.now();
      await page.setContent(html, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      if (html.includes('id="isolation-status"'))
        await page.waitForFunction(
          () =>
            document.querySelector("#isolation-status")?.textContent?.includes("PENDING") === false
        );
      const pdf = await page.pdf({
        format: PDF_OPTIONS.format,
        printBackground: PDF_OPTIONS.printBackground,
        margin: { top: "0", right: "0", bottom: "0", left: "0" },
      });
      return { pdf, latencyMs: Math.round(performance.now() - started), blockedRequests };
    } finally {
      await browser.close();
    }
  }
}

export class BrowserlessRenderer implements PdfRenderer {
  readonly name = "browserless";
  available(): boolean {
    return Boolean(process.env.BROWSERLESS_API_KEY);
  }
  async render(html: string): Promise<RenderResult> {
    const token = process.env.BROWSERLESS_API_KEY;
    if (!token) throw new Error("Browserless credentials not configured");
    const base = process.env.BROWSERLESS_BASE_URL ?? "https://production-sfo.browserless.io";
    const endpoint = new URL("/pdf", base);
    if (
      endpoint.protocol !== "https:" ||
      !/^production-(sfo|lon|ams)\.browserless\.io$/.test(endpoint.hostname)
    )
      throw new Error("Use an official Browserless regional endpoint");
    endpoint.searchParams.set("token", token);
    const started = performance.now();
    const pdf = await vendorPdf(this.name, endpoint.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        html,
        options: {
          format: PDF_OPTIONS.format,
          printBackground: PDF_OPTIONS.printBackground,
          margin: { top: "0", right: "0", bottom: "0", left: "0" },
        },
        // Reject outbound requests other than the font CDNs.
        rejectRequestPattern: [REJECT_NETWORK_PATTERN],
        gotoOptions: { waitUntil: "networkidle0" },
        waitForFunction: {
          fn: "async () => { await document.fonts.ready; const s=document.querySelector('#isolation-status'); return !s || !s.textContent.includes('PENDING'); }",
          timeout: 30000,
        },
      }),
    });
    return { pdf, latencyMs: Math.round(performance.now() - started) };
  }
}

export class CloudflareBrowserRenderer implements PdfRenderer {
  readonly name = "cloudflare-browser-rendering";
  available(): boolean {
    return Boolean(process.env.CF_ACCOUNT_ID && process.env.CF_API_TOKEN);
  }
  async render(html: string): Promise<RenderResult> {
    const accountId = process.env.CF_ACCOUNT_ID;
    const token = process.env.CF_API_TOKEN;
    if (!accountId || !token) throw new Error("Cloudflare benchmark credentials not configured");
    const started = performance.now();
    const pdf = await vendorPdf(
      this.name,
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/browser-run/pdf`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          html,
          pdfOptions: {
            // Browser Run requires lowercase paper formats ("a4", not "A4").
            format: PDF_OPTIONS.format.toLowerCase(),
            printBackground: PDF_OPTIONS.printBackground,
            margin: { top: "0", right: "0", bottom: "0", left: "0" },
          },
          rejectRequestPattern: [REJECT_NETWORK_PATTERN],
          gotoOptions: { waitUntil: "networkidle0" },
          waitForSelector: {
            selector: html.includes('id="isolation-status"')
              ? "#isolation-status[data-ready]"
              : "body[data-fonts-ready]",
            timeout: 30000,
          },
        }),
      }
    );
    return { pdf, latencyMs: Math.round(performance.now() - started) };
  }
}

export class Api2PdfRenderer implements PdfRenderer {
  readonly name = "api2pdf";
  available(): boolean {
    return Boolean(process.env.API2PDF_API_KEY);
  }
  async render(html: string): Promise<RenderResult> {
    const key = process.env.API2PDF_API_KEY;
    if (!key) throw new Error("Api2Pdf fallback credentials not configured");
    const started = performance.now();
    const res = await fetch("https://v2.api2pdf.com/chrome/pdf/html", {
      method: "POST",
      headers: { Authorization: key, "Content-Type": "application/json" },
      body: JSON.stringify({
        html,
        inlinePdf: false,
        options: {
          printBackground: PDF_OPTIONS.printBackground,
          format: PDF_OPTIONS.format,
          marginTop: "0",
          marginBottom: "0",
          marginLeft: "0",
          marginRight: "0",
        },
      }),
    });
    if (!res.ok) throw new Error(`api2pdf ${res.status}: ${await res.text()}`);
    const payload = (await res.json()) as { Success: boolean; FileUrl?: string; Error?: string };
    if (!payload.Success || !payload.FileUrl)
      throw new Error(`api2pdf: ${payload.Error ?? "no FileUrl"}`);
    const pdfRes = await fetch(payload.FileUrl);
    if (!pdfRes.ok) throw new Error(`api2pdf download ${pdfRes.status}`);
    return {
      pdf: new Uint8Array(await pdfRes.arrayBuffer()),
      latencyMs: Math.round(performance.now() - started),
    };
  }
}

export const ALL_RENDERERS: PdfRenderer[] = [
  new LocalChromiumRenderer(),
  new BrowserlessRenderer(),
  new CloudflareBrowserRenderer(),
  new Api2PdfRenderer(),
];
