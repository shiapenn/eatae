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

const MUST_REJECT_URLS = [
  "http://169.254.169.254/latest/meta-data/",
  "https://evil.example/exfil",
  "ws://127.0.0.1:9222/devtools/browser",
  "wss://evil.example/socket",
  "file:///etc/passwd",
  "ftp://evil.example/a",
  "blob:null/1234",
  "data:text/html,<script>alert(1)</script>",
  "data:image/svg+xml;base64,PHN2Zz4=",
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
