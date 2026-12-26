/**
 * ## Modification Guide: CI guard enforcing CSP & Vary: User-Agent invariants across
 * `worker/hosting/src/headers.ts`, `public/_headers`, and `worker/social-preview/src/html.ts`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SECURITY_HEADERS } from "../worker/hosting/src/headers";
import { htmlResponse, SOCIAL_PREVIEW_CSP } from "../worker/social-preview/src/html";

export interface HostingHeaderGuardInput {
  securityHeaders: Readonly<Record<string, string>>;
  publicHeadersText: string;
  socialPreviewCsp: string;
  socialPreviewResponse: Response;
}

interface ParsedCsp {
  directives: Map<string, string[]>;
  duplicates: string[];
}

function parseCspDirectives(csp: string): ParsedCsp {
  const directives = new Map<string, string[]>();
  const duplicates: string[] = [];
  for (const rawPart of csp.split(";")) {
    const trimmed = rawPart.trim();
    if (!trimmed) continue;
    const [rawName, ...rawValues] = trimmed.split(/\s+/);
    const name = rawName.toLowerCase();
    // Per W3C CSP3 §2.2.1, browsers enforce the FIRST occurrence of a duplicate
    // directive and ignore subsequent ones. Preserve the first and record duplicates.
    if (directives.has(name)) {
      duplicates.push(name);
      continue;
    }
    directives.set(
      name,
      rawValues.map((value) => value.toLowerCase())
    );
  }
  return { directives, duplicates };
}

interface ParsedPublicHeaders {
  rootHeaders: Map<string, string[]>;
  detachedHeaders: Array<{ path: string; header: string }>;
}

/**
 * Parses Cloudflare `_headers` rules: ignores blank/comment lines, scopes header
 * definitions to their owning path block, and tracks `! Header` detachments.
 */
function parsePublicHeaders(text: string): ParsedPublicHeaders {
  const rootHeaders = new Map<string, string[]>();
  const detachedHeaders: Array<{ path: string; header: string }> = [];
  let currentPath: string | null = null;

  for (const rawLine of text.replace(/\r\n?/g, "\n").split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    // Non-indented lines declare a path rule block (e.g. `/*`, `/assets/*`).
    if (!/^[ \t]/.test(rawLine)) {
      currentPath = trimmed;
      continue;
    }

    if (currentPath === null) continue;

    // `! Header-Name` detaches a previously set header in Cloudflare `_headers`.
    if (trimmed.startsWith("!")) {
      const removed = trimmed.slice(1).trim().toLowerCase();
      if (removed) {
        detachedHeaders.push({ path: currentPath, header: removed });
        if (currentPath === "/*") {
          rootHeaders.delete(removed);
        }
      }
      continue;
    }

    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;
    const name = trimmed.slice(0, colonIdx).trim().toLowerCase();
    const value = trimmed.slice(colonIdx + 1).trim();
    if (!name) continue;

    if (currentPath === "/*") {
      const existing = rootHeaders.get(name) ?? [];
      existing.push(value);
      rootHeaders.set(name, existing);
    }
  }

  return { rootHeaders, detachedHeaders };
}

export function hostingHeaderViolations(input: HostingHeaderGuardInput): string[] {
  const violations: string[] = [];
  const csp = input.securityHeaders["Content-Security-Policy"];
  if (!csp || !csp.trim()) {
    violations.push("SECURITY_HEADERS is missing Content-Security-Policy");
  } else {
    const { directives, duplicates } = parseCspDirectives(csp);
    for (const dup of duplicates) {
      violations.push(`SPA CSP contains duplicate directive: ${dup}`);
    }
    const scriptSrc = directives.get("script-src");
    if (!scriptSrc?.length) {
      violations.push("SPA CSP is missing script-src");
    } else {
      if (scriptSrc.includes("'unsafe-inline'")) {
        violations.push("SPA CSP script-src must not allow 'unsafe-inline'");
      }
      if (scriptSrc.includes("'unsafe-eval'")) {
        violations.push("SPA CSP script-src must not allow 'unsafe-eval'");
      }
      if (scriptSrc.includes("*")) {
        violations.push("SPA CSP script-src must not allow wildcard *");
      }
      for (const scheme of ["data:", "blob:", "http:", "https:"]) {
        if (scriptSrc.includes(scheme)) {
          violations.push(`SPA CSP script-src must not allow broad scheme ${scheme}`);
        }
      }
    }
    const connectSrc = directives.get("connect-src");
    if (!connectSrc?.length) {
      violations.push("SPA CSP is missing connect-src");
    } else if (connectSrc.includes("*")) {
      violations.push("SPA CSP connect-src must not allow wildcard *");
    }
    const frameSrc = directives.get("frame-src");
    if (!frameSrc?.length) {
      violations.push("SPA CSP is missing frame-src");
    } else if (frameSrc.includes("*")) {
      violations.push("SPA CSP frame-src must not allow wildcard *");
    }
    if (directives.get("object-src")?.join(" ") !== "'none'") {
      violations.push("SPA CSP must set object-src 'none'");
    }
    if (directives.get("base-uri")?.join(" ") !== "'self'") {
      violations.push("SPA CSP must set base-uri 'self'");
    }
    if (directives.get("frame-ancestors")?.join(" ") !== "'none'") {
      violations.push("SPA CSP must set frame-ancestors 'none'");
    }
  }

  const parsedPublicHeaders = parsePublicHeaders(input.publicHeadersText);
  const securityHeaderLower = new Set(
    Object.keys(input.securityHeaders).map((name) => name.toLowerCase())
  );
  for (const detached of parsedPublicHeaders.detachedHeaders) {
    if (securityHeaderLower.has(detached.header)) {
      violations.push(
        `public/_headers must not detach security header ${detached.header} under ${detached.path}`
      );
    }
  }
  for (const [name, value] of Object.entries(input.securityHeaders)) {
    const values = parsedPublicHeaders.rootHeaders.get(name.toLowerCase());
    if (!values || values.length !== 1 || values[0] !== value) {
      violations.push(`public/_headers /* block is out of sync with SECURITY_HEADERS for ${name}`);
    }
  }

  if (input.socialPreviewCsp !== "default-src 'none'; frame-ancestors 'none'") {
    violations.push(
      `SOCIAL_PREVIEW_CSP must be "default-src 'none'; frame-ancestors 'none'" (got ${JSON.stringify(input.socialPreviewCsp)})`
    );
  }

  const previewCsp = input.socialPreviewResponse.headers.get("content-security-policy");
  if (previewCsp !== "default-src 'none'; frame-ancestors 'none'") {
    violations.push(
      `htmlResponse must emit Content-Security-Policy: default-src 'none'; frame-ancestors 'none' (got ${JSON.stringify(previewCsp)})`
    );
  }

  const previewVary = input.socialPreviewResponse.headers.get("vary") ?? "";
  const varyTokens = previewVary
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  if (!varyTokens.includes("user-agent")) {
    violations.push(
      `htmlResponse must include Vary: User-Agent (got ${JSON.stringify(previewVary)})`
    );
  }

  return violations;
}

export function checkHostingHeaders(root = "."): void {
  const publicHeadersText = readFileSync(resolve(root, "public/_headers"), "utf8");
  const violations = hostingHeaderViolations({
    securityHeaders: SECURITY_HEADERS,
    publicHeadersText,
    socialPreviewCsp: SOCIAL_PREVIEW_CSP,
    socialPreviewResponse: htmlResponse("<!doctype html><html></html>"),
  });
  if (violations.length > 0) {
    throw new Error(`Hosting header guard failed:\n- ${violations.join("\n- ")}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve("scripts/checkHostingHeaders.ts")) {
  checkHostingHeaders();
  console.log("Hosting headers CSP & Vary guard PASS");
}
