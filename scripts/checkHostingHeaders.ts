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

function parseCspDirectives(csp: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const rawPart of csp.split(";")) {
    const trimmed = rawPart.trim();
    if (!trimmed) continue;
    const [name, ...values] = trimmed.split(/\s+/);
    directives.set(name.toLowerCase(), values);
  }
  return directives;
}

export function hostingHeaderViolations(input: HostingHeaderGuardInput): string[] {
  const violations: string[] = [];
  const csp = input.securityHeaders["Content-Security-Policy"];
  if (!csp || !csp.trim()) {
    violations.push("SECURITY_HEADERS is missing Content-Security-Policy");
  } else {
    const directives = parseCspDirectives(csp);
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
    }
    if (!directives.get("connect-src")?.length) {
      violations.push("SPA CSP is missing connect-src");
    }
    if (!directives.get("frame-src")?.length) {
      violations.push("SPA CSP is missing frame-src");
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

  for (const [name, value] of Object.entries(input.securityHeaders)) {
    if (!input.publicHeadersText.includes(`${name}: ${value}`)) {
      violations.push(`public/_headers is out of sync with SECURITY_HEADERS for ${name}`);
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
