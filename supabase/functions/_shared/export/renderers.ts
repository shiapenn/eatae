import type { PdfRenderer, RenderResult } from "./types.ts";

export class RendererError extends Error {
  constructor(
    public readonly provider: string,
    public readonly statusCode: number | null,
    public readonly retryAfter?: string | null,
    message?: string
  ) {
    super(
      message ||
        `Renderer [${provider}] failed with status ${statusCode || "unknown"}${
          retryAfter ? ` (retry-after: ${retryAfter})` : ""
        }`
    );
    this.name = "RendererError";
  }
}

const PDF_MAGIC = "%PDF-";
// Allowlist: only inline woff2 fonts, inline base64 PNG textures, and the initial about:blank
// document may load. Every other scheme or payload (http, https, ws, wss, file, ftp, blob,
// filesystem, chrome, chrome-extension, devtools, gopher, dict, javascript, uppercase schemes,
// and all other data: URIs) is rejected.
export const REJECT_REQUEST_PATTERNS = [
  "^(?!(?:data:(?:font/woff2|image/png);base64,[A-Za-z0-9+/=]+|about:blank)$)",
] as const;

function isPdf(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  const header = String.fromCharCode(...bytes.subarray(0, 5));
  return header === PDF_MAGIC;
}

export class CloudflareBrowserRenderer implements PdfRenderer {
  readonly name = "cloudflare-browser-run";

  constructor(
    private readonly accountId?: string,
    private readonly token?: string
  ) {}

  available(): boolean {
    return Boolean(this.accountId && this.token);
  }

  async render(
    html: string,
    options?: { format?: string; landscape?: boolean }
  ): Promise<RenderResult> {
    if (!this.available()) {
      throw new RendererError(this.name, null, null, "Missing Cloudflare credentials");
    }

    const start = Date.now();
    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/browser-run/pdf`;

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          html,
          pdfOptions: {
            format: (options?.format || "a4").toLowerCase(),
            landscape: options?.landscape ?? false,
            printBackground: true,
            margin: { top: "0", right: "0", bottom: "0", left: "0" },
          },
          rejectRequestPattern: [...REJECT_REQUEST_PATTERNS],
          gotoOptions: { waitUntil: "networkidle0" },
          waitForSelector: {
            selector: "body[data-fonts-ready]",
            timeout: 25000,
          },
        }),
        signal: AbortSignal.timeout(30000),
      });
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "TimeoutError";
      throw new RendererError(
        this.name,
        isTimeout ? 408 : null,
        null,
        isTimeout ? "Cloudflare render timed out after 30s" : "Cloudflare transport failure"
      );
    }

    if (!response.ok) {
      throw new RendererError(
        this.name,
        response.status,
        response.headers.get("retry-after"),
        `Cloudflare Browser Run returned status ${response.status}`
      );
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!isPdf(bytes)) {
      throw new RendererError(this.name, response.status, null, "Non-PDF output from Cloudflare");
    }

    return {
      data: bytes,
      mimeType: "application/pdf",
      durationMs: Date.now() - start,
      rendererName: this.name,
    };
  }
}

export class BrowserlessRenderer implements PdfRenderer {
  readonly name = "browserless";

  constructor(
    private readonly apiKey?: string,
    private readonly baseUrl = "https://production-sfo.browserless.io"
  ) {}

  available(): boolean {
    return Boolean(this.apiKey);
  }

  async render(
    html: string,
    options?: { format?: string; landscape?: boolean }
  ): Promise<RenderResult> {
    if (!this.available()) {
      throw new RendererError(this.name, null, null, "Missing Browserless credentials");
    }

    const start = Date.now();
    const url = new URL("/pdf", this.baseUrl);
    url.searchParams.set("token", this.apiKey!);

    let response: Response;
    try {
      response = await fetch(url.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          html,
          options: {
            format: (options?.format || "A4").toUpperCase(),
            landscape: options?.landscape ?? false,
            printBackground: true,
            margin: { top: "0", right: "0", bottom: "0", left: "0" },
          },
          rejectRequestPattern: [...REJECT_REQUEST_PATTERNS],
          gotoOptions: { waitUntil: "networkidle0" },
          waitForFunction: {
            fn: "async () => document.fonts.ready",
            timeout: 25000,
          },
        }),
        signal: AbortSignal.timeout(30000),
      });
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "TimeoutError";
      throw new RendererError(
        this.name,
        isTimeout ? 408 : null,
        null,
        isTimeout ? "Browserless render timed out after 30s" : "Browserless transport failure"
      );
    }

    if (!response.ok) {
      throw new RendererError(
        this.name,
        response.status,
        response.headers.get("retry-after"),
        `Browserless returned status ${response.status}`
      );
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!isPdf(bytes)) {
      throw new RendererError(this.name, response.status, null, "Non-PDF output from Browserless");
    }

    return {
      data: bytes,
      mimeType: "application/pdf",
      durationMs: Date.now() - start,
      rendererName: this.name,
    };
  }
}

/**
 * Resilient primary / fallback adapter with queue pacing.
 */
export class UnifiedPdfRenderer implements PdfRenderer {
  readonly name = "unified-export-renderer";
  private nextSlotTime = 0;
  private readonly minIntervalMs = 500; // Pacing: minimum 500ms between calls

  constructor(
    private readonly primary: PdfRenderer,
    private readonly fallback: PdfRenderer
  ) {}

  available(): boolean {
    return this.primary.available() || this.fallback.available();
  }

  async render(
    html: string,
    options?: { format?: string; landscape?: boolean }
  ): Promise<RenderResult> {
    // Pacing gate: reserve the next slot synchronously so concurrent requests cannot race.
    const now = Date.now();
    const waitMs = Math.max(0, this.nextSlotTime - now);
    this.nextSlotTime = Math.max(now, this.nextSlotTime) + this.minIntervalMs;
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }

    // 1. Try primary if available
    if (this.primary.available()) {
      try {
        return await this.primary.render(html, options);
      } catch (err: unknown) {
        const status = err instanceof RendererError ? err.statusCode : null;
        // On 429 throttling, 408/504 timeout, or 5xx server error, try fallback
        const isThrottledOrTransient =
          status === 429 || status === 408 || status === 504 || (status && status >= 500);

        if (this.fallback.available() && (isThrottledOrTransient || status === null)) {
          return await this.fallback.render(html, options);
        }
        throw err;
      }
    }

    // 2. Try fallback directly if primary unavailable
    if (this.fallback.available()) {
      return await this.fallback.render(html, options);
    }

    throw new RendererError(this.name, 503, null, "No PDF renderer service available");
  }
}
