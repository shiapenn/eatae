/**
 * Export-menu security guard (SEC-001 / SEC-002 / SEC-009).
 * Prevents regression of headless browser request blocking, PDF document CSP,
 * runtime type/format validation, and module-scoped renderer pacing.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { REJECT_REQUEST_PATTERNS } from "../supabase/functions/_shared/export/renderers.ts";
import {
  buildCompletePdfDocument,
  PDF_DOCUMENT_CSP,
} from "../supabase/functions/_shared/export/templates.ts";
import { sanitizeClientPageHtml } from "../supabase/functions/_shared/export/theme.ts";

const MUST_REJECT_URLS = [
  "http://169.254.169.254/latest/meta-data/",
  "HTTP://169.254.169.254/latest/meta-data/",
  "https://evil.example/exfil",
  "ws://127.0.0.1:9222/devtools/browser",
  "WS://127.0.0.1:9222/devtools/browser",
  "wss://evil.example/socket",
  "file:///etc/passwd",
  "ftp://evil.example/a",
  "blob:null/1234",
  "filesystem:http://127.0.0.1/t/x",
  "chrome://settings",
  "chrome-extension://abcdefghijklmnop/bg.js",
  "devtools://devtools/bundled/inspector.html",
  "gopher://127.0.0.1:70/",
  "dict://127.0.0.1:11211/",
  "javascript:alert(1)",
  "DATA:text/html,<script>alert(1)</script>",
  "data:text/html,<script>alert(1)</script>",
  "data:image/svg+xml;base64,PHN2Zz4=",
  "data:image/jpeg;base64,/9j/4AAQ",
  "data:image/webp;base64,UklGRg==",
  "data:application/javascript,alert(1)",
];

const MUST_ALLOW_URLS = ["data:font/woff2;base64,d09GMg==", "data:image/png;base64,iVBORw0KGgo="];

export function checkExportSecurity(root = "."): string[] {
  const violations: string[] = [];
  const regexes = REJECT_REQUEST_PATTERNS.map((p) => new RegExp(p));

  for (const url of MUST_REJECT_URLS) {
    if (!regexes.some((re) => re.test(url))) {
      violations.push(`renderers.ts REJECT_REQUEST_PATTERNS failed to block: ${url}`);
    }
  }
  for (const url of MUST_ALLOW_URLS) {
    if (regexes.some((re) => re.test(url))) {
      violations.push(`renderers.ts REJECT_REQUEST_PATTERNS unexpectedly blocked: ${url}`);
    }
  }

  // Guard against UTF-16 case-folding index-shift bypasses (e.g. Turkish U+0130 "İ") in CSS/raw tag scanning.
  const unicodeCssBypass = sanitizeClientPageHtml(
    `<div style="background-image: var(--${"\u0130".repeat(48)}, none), url(http://169.254.169.254/latest/meta-data/), url(data:image/png;base64,iVBORw0KGgo=)">x</div>`
  );
  if (!unicodeCssBypass || unicodeCssBypass.includes("169.254.169.254")) {
    violations.push("html-sanitizer.ts failed to block Unicode toLowerCase() index-shift CSS url()");
  }
  const unicodeRawTag = sanitizeClientPageHtml(
    `<script>${"\u0130".repeat(20)}</script><div style="color:red">hi</div>`
  );
  if (unicodeRawTag !== '<div style="color: red">hi</div>') {
    violations.push(
      "html-sanitizer.ts skipRawElementContent shifted past closing tag on Unicode expansion"
    );
  }

  const doc = buildCompletePdfDocument(["<div>ok</div>"], "Guard");
  if (!doc.includes('<meta http-equiv="Content-Security-Policy"')) {
    violations.push("templates.ts buildCompletePdfDocument missing Content-Security-Policy meta");
  }
  for (const requiredDirective of [
    "default-src 'none'",
    "connect-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ]) {
    if (!PDF_DOCUMENT_CSP.includes(requiredDirective)) {
      violations.push(`templates.ts PDF_DOCUMENT_CSP missing directive: ${requiredDirective}`);
    }
  }
  const scriptSrcMatch = PDF_DOCUMENT_CSP.match(/script-src\s+([^;]+)/);
  if (!scriptSrcMatch || scriptSrcMatch[1].includes("unsafe-inline")) {
    violations.push("templates.ts PDF_DOCUMENT_CSP must restrict script-src without unsafe-inline");
  }

  const indexSrc = readFileSync(join(root, "supabase/functions/export-menu/index.ts"), "utf8");
  const servePos = indexSrc.indexOf("serve(");
  const rendererNewPos = indexSrc.indexOf("new UnifiedPdfRenderer");
  if (rendererNewPos === -1 || (servePos !== -1 && rendererNewPos > servePos)) {
    violations.push(
      "export-menu/index.ts must instantiate UnifiedPdfRenderer at module scope (before serve())"
    );
  }

  const handlerSrc = readFileSync(join(root, "supabase/functions/export-menu/handler.ts"), "utf8");
  if (/payload\.type\s+as\s+/m.test(handlerSrc) || /payload\.format\s+as\s+/m.test(handlerSrc)) {
    violations.push(
      "export-menu/handler.ts must validate payload.type/format at runtime instead of casting"
    );
  }
  if (/loadWeeklyPdfUsage\?\s*:/.test(handlerSrc)) {
    violations.push("export-menu/handler.ts must require loadWeeklyPdfUsage (fail-closed)");
  }
  const handlerBody = handlerSrc.slice(handlerSrc.indexOf("export async function handleExportMenu"));
  const sanitizeCallPos = handlerBody.indexOf("sanitizeClientPageHtml(");
  const rateLimitCallPos = handlerBody.indexOf('"check_rate_limit"');
  if (sanitizeCallPos !== -1 && rateLimitCallPos !== -1 && sanitizeCallPos < rateLimitCallPos) {
    violations.push(
      "export-menu/handler.ts must run sanitizeClientPageHtml() after entitlement, policy, rate-limit, and quota checks"
    );
  }

  return violations;
}

if (import.meta.main) {
  const violations = checkExportSecurity();
  if (violations.length > 0) {
    console.error("Export security guard FAIL:\n" + violations.join("\n"));
    process.exit(1);
  }
  console.log("Export security guard PASS");
}
