#!/usr/bin/env bun
/**
 * Eatae Automated Staging End-to-End Verification Suite (WP7).
 *
 * Covers the post-Lovable acceptance criteria in
 * `docs/decisions/2026-12-26-post-lovable-migration.md` against a staging
 * Cloudflare + Supabase deployment.
 *
 * Usage:
 *   STAGING_FRONTEND_URL="https://eatae-web-staging.info-shiapenn.workers.dev" \
 *   STAGING_SUPABASE_URL="https://vpqgwqbkdxaqtqpewcvf.supabase.co" \
 *   STAGING_SUPABASE_PUBLISHABLE_KEY="sb_publishable_..." \
 *   [E2E_TEST_EMAIL="..."] \
 *   [E2E_TEST_PASSWORD="..."] \
 *   [E2E_REPORT_JSON="staging-e2e-report.json"] \
 *   [E2E_REPORT_MD="staging-e2e-report.md"] \
 *     bun tests/e2e/staging-e2e.mjs
 *
 * Security & Privacy:
 *   - Strictly refuses retired Lovable targets (`yityvtolpcpbmxqnddan`,
 *     `ibuildeatae.lovable.app`, `lovable.app`, `*.lovable.app`,
 *     `lovableproject.com`, `*.lovableproject.com`)
 *     and production `eatae.xyz` hosts.
 *   - Never makes live payment calls (R10 sandbox-only).
 *   - Redacts secrets, JWTs, emails, and signed URLs from all output and reports.
 *   - Never logs full generated menu content, dish names, or recipes.
 */

import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const LEGACY_LOVABLE_PATTERNS = [
  { name: "legacy-project-ref", regex: /yityvtolpcpbmxqnddan/i },
  {
    name: "legacy-lovable-host",
    regex: /(?:^|[^a-z0-9.-])(?:[a-z0-9-]+\.)*lovable\.app(?=$|[^a-z0-9-])/i,
  },
  { name: "legacy-lovable-gateway", regex: /ai\.gateway\.lovable\.dev/i },
  {
    name: "legacy-lovable-domain",
    regex: /(?:^|[^a-z0-9.-])(?:[a-z0-9-]+\.)*lovableproject\.com(?=$|[^a-z0-9-])/i,
  },
  { name: "legacy-lovable-cloud-broker", regex: /@lovable\.dev\/cloud-auth/i },
];

export const PRODUCTION_HOSTS = new Set(["eatae.xyz", "www.eatae.xyz"]);
const LIVE_CHECKOUT_HOSTS = new Set(["checkout.paddle.com", "buy.paddle.com", "checkout.stripe.com"]);

const SECURITY_HEADER_RULES = [
  {
    header: "strict-transport-security",
    check: (v) => v.toLowerCase().includes("max-age=31536000"),
    expected: "contains max-age=31536000",
  },
  {
    header: "x-content-type-options",
    check: (v) => v.trim().toLowerCase() === "nosniff",
    expected: "nosniff",
  },
  {
    header: "referrer-policy",
    check: (v) => v.trim().toLowerCase() === "strict-origin-when-cross-origin",
    expected: "strict-origin-when-cross-origin",
  },
  {
    header: "x-frame-options",
    check: (v) => v.trim().toUpperCase() === "DENY",
    expected: "DENY",
  },
  {
    header: "permissions-policy",
    check: (v) => v.toLowerCase().includes("geolocation=(self)"),
    expected: "contains geolocation=(self)",
  },
];

// Conservative Gemini 3.5 Flash-Lite approximate token pricing (USD per 1M tokens)
// used only for non-billing R11 telemetry estimates.
const APPROX_INPUT_TOKENS_DEFAULT = 1800;
const APPROX_USD_PER_1M_INPUT_TOKENS = 0.1;
const APPROX_USD_PER_1M_OUTPUT_TOKENS = 0.4;

function hasAsciiControlChar(str) {
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function assertSafeStagingTarget(label, rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new Error(`${label} is required and cannot be empty.`);
  }
  if (hasAsciiControlChar(rawUrl)) {
    throw new Error(`Invalid ${label}: ASCII control characters are not allowed in URL.`);
  }
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  const lower = trimmed.toLowerCase();

  if (lower.includes("yityvtolpcpbmxqnddan")) {
    throw new Error(`Refusing ${label}: contains retired Lovable project ref yityvtolpcpbmxqnddan.`);
  }
  if (
    lower.includes("ibuildeatae.lovable.app") ||
    /(?:^|[^a-z0-9.-])(?:[a-z0-9-]+\.)*lovable\.app(?=$|[^a-z0-9-])/i.test(lower) ||
    /(?:^|[^a-z0-9.-])(?:[a-z0-9-]+\.)*lovableproject\.com(?=$|[^a-z0-9-])/i.test(lower)
  ) {
    throw new Error(`Refusing ${label}: contains retired Lovable domain.`);
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ${label}: must be a valid https:// origin.`);
  }

  if (parsed.protocol !== "https:") {
    throw new Error(`Invalid ${label}: must use https:// (got ${parsed.protocol}).`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`Invalid ${label}: credentials are not allowed in URL.`);
  }
  const normalizedHost = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  if (normalizedHost.includes("yityvtolpcpbmxqnddan")) {
    throw new Error(`Refusing ${label}: contains retired Lovable project ref yityvtolpcpbmxqnddan.`);
  }
  if (
    normalizedHost === "lovable.app" ||
    normalizedHost.endsWith(".lovable.app") ||
    normalizedHost === "lovableproject.com" ||
    normalizedHost.endsWith(".lovableproject.com")
  ) {
    throw new Error(`Refusing ${label}: contains retired Lovable domain.`);
  }
  if (PRODUCTION_HOSTS.has(normalizedHost)) {
    throw new Error(`Refusing ${label}: production host ${parsed.hostname} is not allowed for staging E2E.`);
  }
  return parsed.origin;
}

export function redactSensitive(input, extraSecrets = []) {
  let out = typeof input === "string" ? input : JSON.stringify(input ?? "");
  for (const secret of extraSecrets) {
    if (typeof secret === "string" && secret.length >= 4) {
      out = out.split(secret).join("[REDACTED]");
    }
  }
  // Redact JWTs
  out = out.replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[REDACTED_JWT]");
  // Redact Supabase, Paddle, Stripe, Gemini, Resend keys
  out = out.replace(/\b(?:sb_publishable|sb_secret|pdl_live|pdl_sdbx|sk_live|sk_test|whsec|re)_[A-Za-z0-9_-]{6,}\b/g, "[REDACTED_KEY]");
  out = out.replace(/\bAIza[A-Za-z0-9_-]{12,}\b/g, "[REDACTED_KEY]");
  // Redact signed URL tokens
  out = out.replace(/([?&]token=)[^&\s"']+/gi, "$1[REDACTED_TOKEN]");
  // Redact emails
  out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]");
  return out;
}

export function hasPdfMagicBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 5) return false;
  return (
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

export function scanForLovableArtifacts(content) {
  if (typeof content !== "string" || !content) return [];
  const hits = [];
  for (const rule of LEGACY_LOVABLE_PATTERNS) {
    if (rule.regex.test(content)) {
      hits.push(rule.name);
    }
  }
  return hits;
}

export function extractAssetPaths(html) {
  if (typeof html !== "string") return [];
  const paths = new Set();
  const attrRe = /(?:src|href)=["'](\/assets\/[^"']+\.(?:js|css))["']/gi;
  let match;
  while ((match = attrRe.exec(html)) !== null) {
    paths.add(match[1]);
  }
  return Array.from(paths);
}

export function extractBuildMeta(html) {
  if (typeof html !== "string") return null;
  const match = html.match(/<meta\s+name=["']build["']\s+content=["']([^"']+)["']/i);
  return match ? match[1] : null;
}

export function estimateGeminiMetrics({ latencyMs, outputChars, model }) {
  const approxOutputTokens = Math.max(0, Math.ceil((Number(outputChars) || 0) / 4));
  const approxInputTokens = APPROX_INPUT_TOKENS_DEFAULT;
  const approxCostUsd = Number(
    (
      (approxInputTokens / 1_000_000) * APPROX_USD_PER_1M_INPUT_TOKENS +
      (approxOutputTokens / 1_000_000) * APPROX_USD_PER_1M_OUTPUT_TOKENS
    ).toFixed(6)
  );
  return {
    model: model || "unknown",
    latencyMs: Math.max(0, Math.round(Number(latencyMs) || 0)),
    approxInputTokens,
    approxOutputTokens,
    approxCostUsd,
    estimateBasis: "heuristic-4chars-per-token",
  };
}

export function buildRiskStatusSummary(checks) {
  const byId = new Map(checks.map((c) => [c.id, c]));
  const statusOf = (ids, fallbackNote) => {
    const items = ids.map((id) => byId.get(id)).filter(Boolean);
    if (items.length === 0) return { status: "NOT_RUN", evidence: fallbackNote };
    if (items.some((i) => i.status === "FAIL")) {
      return {
        status: "FAIL",
        evidence: items
          .filter((i) => i.status === "FAIL")
          .map((i) => `${i.id}: ${i.detail}`)
          .join("; "),
      };
    }
    if (items.every((i) => i.status === "PASS")) {
      return {
        status: "PASS",
        evidence: items.map((i) => `${i.id} (${i.detail})`).join("; "),
      };
    }
    return {
      status: "PARTIAL",
      evidence: items.map((i) => `${i.id}=${i.status}`).join("; "),
    };
  };

  return [
    { risk: "R1", item: "Unsharing menu (set_menu_unshared)", ...statusOf(["share-unshare-lifecycle"], "Requires authenticated run") },
    { risk: "R2", item: "Cron commands Vault-backed (no hardcoded URL/keys)", status: "MANUAL_SQL", evidence: "Verify via scripts/deploy/vault-cron-setup.sql" },
    { risk: "R3", item: "All 8 cron jobs registered & disabled on staging", status: "MANUAL_SQL", evidence: "Verify via scripts/deploy/vault-cron-setup.sql" },
    { risk: "R4", item: "option_policy_current columns & security barrier", ...statusOf(["postgrest-r4-option-policy"], "Not run") },
    { risk: "R5", item: "feedback & payment_contexts deny anon", ...statusOf(["postgrest-r5-anon-denied"], "Not run") },
    { risk: "R6", item: "In-code auth & export entitlement checks", ...statusOf(["edge-auth-negative", "pdf-authorize"], "Not run") },
    { risk: "R7", item: "Owner checks on delete-menu-permanently", status: "EDGE_PROBE", evidence: "Owner-denial covered by WP4 Deno negative tests; verify-staging-edge.sh verifies unauthenticated/publishable-key 401 on live staging" },
    { risk: "R8", item: "New publishable key via apikey; Bearer sb_publishable_* rejected", ...statusOf(["edge-auth-negative", "postgrest-r9-app-settings"], "Not run") },
    { risk: "R9", item: "Explicit Data API grants (app_settings public only)", ...statusOf(["postgrest-r9-app-settings"], "Not run") },
    { risk: "R10", item: "Sandbox-only catalog & payments on staging", ...statusOf(["postgrest-r10-catalog", "payment-webhook-bad-sig", "sandbox-create-checkout"], "Not run") },
    { risk: "R11", item: "Direct Gemini model generation telemetry", ...statusOf(["gemini-generate-menu"], "Requires authenticated run") },
    { risk: "R12", item: "Code-derived secrets & zero Lovable runtime URLs", ...statusOf(["frontend-no-lovable"], "Not run") },
    { risk: "R13", item: "CORS refuses Lovable origins & allows staging origin", ...statusOf(["edge-cors-r13"], "Not run") },
    { risk: "R14", item: "Google Places referrer restriction & Resend DNS preserved", status: "MANUAL_CHECK", evidence: "See tests/e2e/README.md manual checklist" },
  ];
}

export function formatMarkdownReport(report, extraSecrets = []) {
  const lines = [
    "# Eatae Staging E2E Verification Report",
    "",
    `- **Generated at:** ${report.generatedAt}`,
    `- **Frontend origin:** ${report.targets.frontendUrl}`,
    `- **Supabase origin:** ${report.targets.supabaseUrl}`,
    `- **Authenticated flows:** ${report.targets.authenticated ? "enabled" : "skipped (no E2E_TEST_EMAIL/E2E_TEST_PASSWORD)"}`,
    `- **Build meta:** ${report.buildMeta ?? "not present"}`,
    `- **Summary:** ${report.summary.passed} passed, ${report.summary.failed} failed, ${report.summary.skipped} skipped`,
    "",
    "## Check Results",
    "",
    "| Check | Status | Detail |",
    "| --- | --- | --- |",
  ];

  for (const check of report.checks) {
    const safeDetail = redactSensitive(check.detail, extraSecrets).replace(/\|/g, "\\|");
    lines.push(`| \`${check.id}\` | **${check.status}** | ${safeDetail} |`);
  }

  if (report.geminiMetrics) {
    const m = report.geminiMetrics;
    lines.push(
      "",
      "## Gemini Generation Telemetry (R11 — Content Redacted)",
      "",
      "| Metric | Value |",
      "| --- | --- |",
      `| HTTP status | ${m.httpStatus} |`,
      `| Model | \`${m.model}\` |`,
      `| Latency (ms) | ${m.latencyMs} |`,
      `| Dish count | ${m.dishCount} |`,
      `| Approx. input tokens | ${m.approxInputTokens} |`,
      `| Approx. output tokens | ${m.approxOutputTokens} |`,
      `| Approx. cost (USD) | $${m.approxCostUsd} (${m.estimateBasis}) |`
    );
  }

  lines.push(
    "",
    "## Risk Status (R1–R14)",
    "",
    "| Risk | Item | Status | Evidence |",
    "| --- | --- | --- | --- |"
  );

  for (const r of report.risks) {
    const safeEvidence = redactSensitive(r.evidence, extraSecrets).replace(/\|/g, "\\|");
    lines.push(`| ${r.risk} | ${r.item} | **${r.status}** | ${safeEvidence} |`);
  }

  return redactSensitive(lines.join("\n") + "\n", extraSecrets);
}

async function safeJson(response) {
  const text = await response.text();
  try {
    return { ok: true, data: JSON.parse(text), text };
  } catch {
    return { ok: false, data: null, text };
  }
}

export async function runStagingE2E(options) {
  const frontendUrl = assertSafeStagingTarget("STAGING_FRONTEND_URL", options.frontendUrl);
  const supabaseUrl = assertSafeStagingTarget("STAGING_SUPABASE_URL", options.supabaseUrl);
  const publishableKey = typeof options.publishableKey === "string" ? options.publishableKey.trim() : "";
  if (!publishableKey) {
    throw new Error("STAGING_SUPABASE_PUBLISHABLE_KEY is required.");
  }

  const testEmail = typeof options.testEmail === "string" ? options.testEmail.trim() : "";
  const testPassword = typeof options.testPassword === "string" ? options.testPassword : "";
  const hasAuthCredentials = Boolean(testEmail && testPassword);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? (() => Date.now());

  const extraSecrets = [publishableKey, testEmail, testPassword].filter(Boolean);
  const checks = [];
  let buildMeta = null;
  let geminiMetrics = null;

  const record = (id, status, detail, meta = undefined) => {
    const entry = {
      id,
      status,
      detail: redactSensitive(detail, extraSecrets),
      ...(meta ? { meta } : {}),
    };
    checks.push(entry);
    return entry;
  };

  const functionsBase = `${supabaseUrl}/functions/v1`;
  const restBase = `${supabaseUrl}/rest/v1`;
  const authBase = `${supabaseUrl}/auth/v1`;

  // -------------------------------------------------------------------------
  // 1. Frontend routes, SPA fallback, security headers, and zero Lovable refs
  // -------------------------------------------------------------------------
  const htmlRoutes = ["/", "/pricing", "/menu", "/support"];
  let rootHtml = "";
  const routeFailures = [];

  for (const route of htmlRoutes) {
    try {
      const res = await fetchImpl(`${frontendUrl}${route}`, { method: "GET" });
      const body = await res.text();
      if (res.status !== 200) {
        routeFailures.push(`${route}: HTTP ${res.status}`);
        continue;
      }
      if (route === "/") {
        rootHtml = body;
        buildMeta = extractBuildMeta(body);
      }
      for (const rule of SECURITY_HEADER_RULES) {
        const val = res.headers.get(rule.header) ?? "";
        if (!rule.check(val)) {
          routeFailures.push(`${route}: missing/invalid ${rule.header} (expected ${rule.expected})`);
        }
      }
      if (route === "/menu") {
        const robotsTag = (res.headers.get("x-robots-tag") ?? "").toLowerCase();
        if (!robotsTag.includes("noindex")) {
          routeFailures.push("/menu: missing X-Robots-Tag: noindex");
        }
      }
    } catch (err) {
      routeFailures.push(`${route}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // /robots.txt and /sitemap.xml
  try {
    const robotsRes = await fetchImpl(`${frontendUrl}/robots.txt`, { method: "GET" });
    const robotsText = await robotsRes.text();
    if (robotsRes.status !== 200 || !robotsText.toLowerCase().includes("disallow: /menu")) {
      routeFailures.push(`/robots.txt: status=${robotsRes.status} or missing Disallow: /menu`);
    }
  } catch (err) {
    routeFailures.push(`/robots.txt: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const sitemapRes = await fetchImpl(`${frontendUrl}/sitemap.xml`, { method: "GET" });
    const sitemapText = await sitemapRes.text();
    if (sitemapRes.status !== 200 || !sitemapText.includes("<urlset")) {
      routeFailures.push(`/sitemap.xml: status=${sitemapRes.status} or missing <urlset`);
    }
  } catch (err) {
    routeFailures.push(`/sitemap.xml: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (routeFailures.length === 0) {
    record(
      "frontend-routes-headers",
      "PASS",
      `Verified ${htmlRoutes.join(", ")}, /robots.txt, /sitemap.xml with all security headers & /menu noindex`
    );
  } else {
    record("frontend-routes-headers", "FAIL", routeFailures.join("; "));
  }

  // Scan served HTML + referenced /assets/* bundles for legacy Lovable references
  const assetHits = [];
  for (const hit of scanForLovableArtifacts(rootHtml)) {
    assetHits.push(`/: ${hit}`);
  }
  const assetPaths = extractAssetPaths(rootHtml).slice(0, 12);
  let scannedAssets = 0;
  for (const assetPath of assetPaths) {
    try {
      const assetRes = await fetchImpl(`${frontendUrl}${assetPath}`, { method: "GET" });
      if (assetRes.status === 200) {
        const text = await assetRes.text();
        scannedAssets += 1;
        for (const hit of scanForLovableArtifacts(text)) {
          assetHits.push(`${assetPath}: ${hit}`);
        }
      }
    } catch (err) {
      assetHits.push(`${assetPath}: fetch error (${err instanceof Error ? err.message : String(err)})`);
    }
  }

  if (assetHits.length === 0) {
    record(
      "frontend-no-lovable",
      "PASS",
      `Zero yityvtolpcpbmxqnddan or Lovable runtime URLs across / HTML and ${scannedAssets} asset bundle(s)`
    );
  } else {
    record("frontend-no-lovable", "FAIL", `Found legacy artifact(s): ${assetHits.join(", ")}`);
  }

  // -------------------------------------------------------------------------
  // 2. Edge Auth Negative Checks (R6/R8) & CORS Preflight (R13)
  // -------------------------------------------------------------------------
  try {
    const noAuthRes = await fetchImpl(`${functionsBase}/generate-menu`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: publishableKey },
      body: "{}",
    });
    const bearerProbe = publishableKey.startsWith("sb_publishable_")
      ? publishableKey
      : "sb_publishable_negative_probe";
    const badBearerRes = await fetchImpl(`${functionsBase}/generate-menu`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: publishableKey,
        Authorization: `Bearer ${bearerProbe}`,
      },
      body: "{}",
    });
    if (noAuthRes.status === 401 && badBearerRes.status === 401) {
      record(
        "edge-auth-negative",
        "PASS",
        "generate-menu rejected missing auth (401) and Bearer sb_publishable_* (401)"
      );
    } else {
      record(
        "edge-auth-negative",
        "FAIL",
        `Expected 401/401, got missing-auth=${noAuthRes.status}, bearer-publishable=${badBearerRes.status}`
      );
    }
  } catch (err) {
    record("edge-auth-negative", "FAIL", err instanceof Error ? err.message : String(err));
  }

  try {
    const lovableCors = await fetchImpl(`${functionsBase}/generate-menu`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://ibuildeatae.lovable.app",
        "Access-Control-Request-Method": "POST",
      },
    });
    const lovableAcao = (lovableCors.headers.get("access-control-allow-origin") ?? "").trim();

    const stagingCors = await fetchImpl(`${functionsBase}/generate-menu`, {
      method: "OPTIONS",
      headers: {
        Origin: frontendUrl,
        "Access-Control-Request-Method": "POST",
      },
    });
    const stagingAcao = (stagingCors.headers.get("access-control-allow-origin") ?? "").trim();

    const lovableBlocked =
      lovableAcao !== "" &&
      lovableAcao.toLowerCase() !== "https://ibuildeatae.lovable.app" &&
      lovableAcao !== "*";
    const stagingAllowed = stagingAcao === frontendUrl;

    if (lovableBlocked && stagingAllowed) {
      record(
        "edge-cors-r13",
        "PASS",
        `Refused https://ibuildeatae.lovable.app (ACAO=${lovableAcao}) and accepted ${frontendUrl}`
      );
    } else {
      record(
        "edge-cors-r13",
        "FAIL",
        `CORS check failed: lovable ACAO='${lovableAcao}', staging ACAO='${stagingAcao}' (expected '${frontendUrl}')`
      );
    }
  } catch (err) {
    record("edge-cors-r13", "FAIL", err instanceof Error ? err.message : String(err));
  }

  // -------------------------------------------------------------------------
  // 3. PostgREST Data API (R4, R5, R9, R10) — apikey only (R8)
  // -------------------------------------------------------------------------
  let configuredModel = "unknown";
  try {
    const res = await fetchImpl(`${restBase}/option_policy_current?select=*`, {
      method: "GET",
      headers: { apikey: publishableKey },
    });
    const parsed = await safeJson(res);
    const keys =
      parsed.ok && Array.isArray(parsed.data) && parsed.data.length > 0 && parsed.data[0]
        ? Object.keys(parsed.data[0]).sort().join(",")
        : "";
    if (res.status === 200 && keys === "created_at,policy,version") {
      record(
        "postgrest-r4-option-policy",
        "PASS",
        `HTTP 200 with exact columns (${keys}), version=${parsed.data[0].version}`
      );
    } else {
      record(
        "postgrest-r4-option-policy",
        "FAIL",
        `HTTP ${res.status}, columns='${keys}' (expected created_at,policy,version)`
      );
    }
  } catch (err) {
    record("postgrest-r4-option-policy", "FAIL", err instanceof Error ? err.message : String(err));
  }

  try {
    const fbGet = await fetchImpl(`${restBase}/feedback?select=id&limit=1`, {
      method: "GET",
      headers: { apikey: publishableKey },
    });
    const fbPost = await fetchImpl(`${restBase}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: publishableKey },
      body: JSON.stringify({ category: "other", message: "anon-probe" }),
    });
    const pcGet = await fetchImpl(`${restBase}/payment_contexts?select=id&limit=1`, {
      method: "GET",
      headers: { apikey: publishableKey },
    });
    const pcPost = await fetchImpl(`${restBase}/payment_contexts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: publishableKey },
      body: JSON.stringify({}),
    });
    const okStatus = (s) => s === 401 || s === 403;
    if (
      okStatus(fbGet.status) &&
      okStatus(fbPost.status) &&
      okStatus(pcGet.status) &&
      okStatus(pcPost.status)
    ) {
      record(
        "postgrest-r5-anon-denied",
        "PASS",
        `anon denied on feedback (GET ${fbGet.status}, POST ${fbPost.status}) and payment_contexts (GET ${pcGet.status}, POST ${pcPost.status})`
      );
    } else {
      record(
        "postgrest-r5-anon-denied",
        "FAIL",
        `Expected 401/403, got feedback=(GET ${fbGet.status}, POST ${fbPost.status}), payment_contexts=(GET ${pcGet.status}, POST ${pcPost.status})`
      );
    }
  } catch (err) {
    record("postgrest-r5-anon-denied", "FAIL", err instanceof Error ? err.message : String(err));
  }

  try {
    const res = await fetchImpl(`${restBase}/app_settings?select=key,is_public,value`, {
      method: "GET",
      headers: { apikey: publishableKey },
    });
    const parsed = await safeJson(res);
    const rows = parsed.ok && Array.isArray(parsed.data) ? parsed.data : null;
    const privateLeak = rows ? rows.some((r) => r.is_public !== true) : true;
    const modelRow = rows?.find((r) => r.key === "generation.model");
    if (modelRow && typeof modelRow.value === "string") {
      configuredModel = modelRow.value;
    }
    if (res.status === 200 && rows && rows.length > 0 && !privateLeak) {
      record("postgrest-r9-app-settings", "PASS", `HTTP 200 with ${rows.length} public-only setting rows`);
    } else {
      record(
        "postgrest-r9-app-settings",
        "FAIL",
        `HTTP ${res.status}, count=${rows?.length ?? 0}, privateLeak=${privateLeak}`
      );
    }
  } catch (err) {
    record("postgrest-r9-app-settings", "FAIL", err instanceof Error ? err.message : String(err));
  }

  try {
    const liveRes = await fetchImpl(`${restBase}/rpc/get_public_catalog`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: publishableKey },
      body: JSON.stringify({ p_currency: "USD", p_livemode: true }),
    });
    const liveParsed = await safeJson(liveRes);

    const sdbxRes = await fetchImpl(`${restBase}/rpc/get_public_catalog`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: publishableKey },
      body: JSON.stringify({ p_currency: "USD", p_livemode: false }),
    });
    const sdbxParsed = await safeJson(sdbxRes);

    const liveLen = liveParsed.ok && Array.isArray(liveParsed.data) ? liveParsed.data.length : -1;
    const sdbxLen = sdbxParsed.ok && Array.isArray(sdbxParsed.data) ? sdbxParsed.data.length : -1;
    if (liveRes.status === 200 && sdbxRes.status === 200 && liveLen === 0 && sdbxLen >= 5) {
      record(
        "postgrest-r10-catalog",
        "PASS",
        `get_public_catalog live=[] (0 rows) and sandbox=${sdbxLen} rows`
      );
    } else {
      record(
        "postgrest-r10-catalog",
        "FAIL",
        `live=(HTTP ${liveRes.status}, len=${liveLen}), sandbox=(HTTP ${sdbxRes.status}, len=${sdbxLen})`
      );
    }
  } catch (err) {
    record("postgrest-r10-catalog", "FAIL", err instanceof Error ? err.message : String(err));
  }

  // -------------------------------------------------------------------------
  // 4. Google OAuth Authorize URL Check + Password Sign-in
  // -------------------------------------------------------------------------
  try {
    // Matches src/hooks/useAuthForm.ts (redirectTo: window.location.origin)
    const redirectTo = encodeURIComponent(frontendUrl);
    const oauthRes = await fetchImpl(
      `${authBase}/authorize?provider=google&redirect_to=${redirectTo}`,
      { method: "GET", redirect: "manual" }
    );
    const location = oauthRes.headers.get("location") ?? "";
    const isRedirect = oauthRes.status === 302 || oauthRes.status === 303;
    let pointsToGoogle = false;
    try {
      const locUrl = new URL(location);
      pointsToGoogle =
        locUrl.protocol === "https:" &&
        (locUrl.hostname === "accounts.google.com" || locUrl.hostname.endsWith(".google.com"));
    } catch {
      pointsToGoogle = false;
    }

    if (isRedirect && pointsToGoogle) {
      record("auth-google-oauth", "PASS", `HTTP ${oauthRes.status} redirects to accounts.google.com`);
    } else {
      record(
        "auth-google-oauth",
        "FAIL",
        `Expected 302/303 to accounts.google.com, got HTTP ${oauthRes.status} (location host mismatch)`
      );
    }
  } catch (err) {
    record("auth-google-oauth", "FAIL", err instanceof Error ? err.message : String(err));
  }

  // -------------------------------------------------------------------------
  // 5. Paddle Sandbox Webhook Negative Check (R10 — always runs)
  // -------------------------------------------------------------------------
  try {
    const whRes = await fetchImpl(`${functionsBase}/payment-webhook/paddle-sandbox`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: publishableKey,
        "Paddle-Signature":
          "ts=1700000000;h1=0000000000000000000000000000000000000000000000000000000000000000",
      },
      body: JSON.stringify({
        event_id: "evt_e2e_bad_sig_probe",
        event_type: "transaction.completed",
      }),
    });
    const whParsed = await safeJson(whRes);
    const rejected = whRes.status === 400 || whRes.status === 401 || whRes.status === 403;
    if (rejected) {
      record(
        "payment-webhook-bad-sig",
        "PASS",
        `payment-webhook/paddle-sandbox rejected invalid signature (HTTP ${whRes.status}, error=${whParsed.data?.error ?? "rejected"})`
      );
    } else {
      record(
        "payment-webhook-bad-sig",
        "FAIL",
        `Expected 400/401/403 invalid_signature, got HTTP ${whRes.status} (status=${whParsed.data?.status ?? whParsed.data?.error ?? "unknown"})`
      );
    }
  } catch (err) {
    record("payment-webhook-bad-sig", "FAIL", err instanceof Error ? err.message : String(err));
  }

  // -------------------------------------------------------------------------
  // 6. Authenticated Flows (requires E2E_TEST_EMAIL & E2E_TEST_PASSWORD)
  // -------------------------------------------------------------------------
  let accessToken = "";

  if (!hasAuthCredentials) {
    record("auth-password-signin", "SKIP", "E2E_TEST_EMAIL / E2E_TEST_PASSWORD not provided");
    record("gemini-generate-menu", "SKIP", "Requires authenticated staging session");
    record("share-unshare-lifecycle", "SKIP", "Requires generated menu from authenticated session");
    record("pdf-authorize", "SKIP", "Requires generated menu from authenticated session");
    record("pdf-export-bytes", "SKIP", "Requires generated menu from authenticated session");
    record("submit-feedback", "SKIP", "Requires authenticated staging session");
    record("sandbox-create-checkout", "SKIP", "Requires authenticated staging session");
  } else {
    // 6a. Sign in
    try {
      const signInRes = await fetchImpl(`${authBase}/token?grant_type=password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: publishableKey },
        body: JSON.stringify({ email: testEmail, password: testPassword }),
      });
      const signInParsed = await safeJson(signInRes);
      if (signInRes.status === 200 && typeof signInParsed.data?.access_token === "string") {
        accessToken = signInParsed.data.access_token;
        extraSecrets.push(accessToken);
        if (typeof signInParsed.data?.refresh_token === "string") {
          extraSecrets.push(signInParsed.data.refresh_token);
        }
        record("auth-password-signin", "PASS", "Password sign-in returned valid access token");
      } else {
        record(
          "auth-password-signin",
          "FAIL",
          `Sign-in failed with HTTP ${signInRes.status} (${signInParsed.data?.error_description ?? signInParsed.data?.msg ?? "invalid credentials"})`
        );
      }
    } catch (err) {
      record("auth-password-signin", "FAIL", err instanceof Error ? err.message : String(err));
    }

    if (!accessToken) {
      record("gemini-generate-menu", "SKIP", "Skipped because sign-in failed");
      record("share-unshare-lifecycle", "SKIP", "Skipped because sign-in failed");
      record("pdf-authorize", "SKIP", "Skipped because sign-in failed");
      record("pdf-export-bytes", "SKIP", "Skipped because sign-in failed");
      record("submit-feedback", "SKIP", "Skipped because sign-in failed");
      record("sandbox-create-checkout", "SKIP", "Skipped because sign-in failed");
    } else {
      const authHeaders = {
        "Content-Type": "application/json",
        apikey: publishableKey,
        Authorization: `Bearer ${accessToken}`,
        Origin: frontendUrl,
      };

      // 6b. Real Gemini Menu Generation (R11)
      let menuId = "";
      try {
        const requestId = crypto.randomUUID();
        const today = new Date().toISOString().slice(0, 10);
        const genPayload = {
          requestId,
          input: {
            location: "Paris, France",
            date: today,
            budget: 80,
            currency: "USD",
            persons: 2,
            devices: ["baking", "simmering"],
            cookingMethods: ["baking", "simmering"],
            specialIngredient: "",
            language: "en",
          },
        };

        const startedAt = now();
        let genRes = await fetchImpl(`${functionsBase}/generate-menu`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify(genPayload),
        });
        let genParsed = await safeJson(genRes);

        // Handle 202 pending replay cleanly (bounded retries)
        for (let attempt = 0; attempt < 5 && genRes.status === 202; attempt += 1) {
          await new Promise((r) => setTimeout(r, 2000));
          genRes = await fetchImpl(`${functionsBase}/generate-menu`, {
            method: "POST",
            headers: authHeaders,
            body: JSON.stringify(genPayload),
          });
          genParsed = await safeJson(genRes);
        }

        const latencyMs = Math.max(0, now() - startedAt);
        const dishes = Array.isArray(genParsed.data?.menu?.dishes) ? genParsed.data.menu.dishes : [];
        if (genRes.status === 200 && typeof genParsed.data?.menuId === "string" && dishes.length > 0) {
          menuId = genParsed.data.menuId;
          let resolvedModel = configuredModel;
          try {
            const metaRes = await fetchImpl(
              `${restBase}/saved_menus?id=eq.${encodeURIComponent(menuId)}&select=id,status,generation_meta`,
              {
                method: "GET",
                headers: { apikey: publishableKey, Authorization: `Bearer ${accessToken}` },
              }
            );
            const metaParsed = await safeJson(metaRes);
            const metaRow = Array.isArray(metaParsed.data) ? metaParsed.data[0] : null;
            if (typeof metaRow?.generation_meta?.model === "string" && metaRow.generation_meta.model) {
              resolvedModel = metaRow.generation_meta.model;
            }
          } catch {
            // Non-fatal fallback to app_settings generation.model
          }

          const outputChars = genParsed.text.length;
          const est = estimateGeminiMetrics({ latencyMs, outputChars, model: resolvedModel });
          geminiMetrics = {
            httpStatus: genRes.status,
            dishCount: dishes.length,
            ...est,
          };
          record(
            "gemini-generate-menu",
            "PASS",
            `HTTP 200, model=${est.model}, latency=${est.latencyMs}ms, dishes=${dishes.length}, approxTokens=${est.approxOutputTokens}, approxCost=$${est.approxCostUsd}`
          );
        } else {
          record(
            "gemini-generate-menu",
            "FAIL",
            `HTTP ${genRes.status}, dishes=${dishes.length}, error=${genParsed.data?.error ?? genParsed.data?.code ?? "generation_failed"}`
          );
        }
      } catch (err) {
        record("gemini-generate-menu", "FAIL", err instanceof Error ? err.message : String(err));
      }

      // 6c. Share & Unshare Lifecycle (R1)
      if (!menuId) {
        record("share-unshare-lifecycle", "SKIP", "Skipped because no menu was generated");
      } else {
        try {
          const shareRes = await fetchImpl(`${restBase}/rpc/set_menu_shared`, {
            method: "POST",
            headers: authHeaders,
            body: JSON.stringify({ p_menu: menuId }),
          });
          if (shareRes.status !== 200) {
            throw new Error(`set_menu_shared failed with HTTP ${shareRes.status}`);
          }

          const sharedReadRes = await fetchImpl(`${functionsBase}/shared-menu`, {
            method: "POST",
            headers: { "Content-Type": "application/json", apikey: publishableKey },
            body: JSON.stringify({ menuId }),
          });
          const sharedReadParsed = await safeJson(sharedReadRes);
          if (sharedReadRes.status !== 200 || !sharedReadParsed.data?.menu) {
            throw new Error(`shared-menu after share returned HTTP ${sharedReadRes.status}`);
          }
          if ("input_data" in sharedReadParsed.data.menu || "user_id" in sharedReadParsed.data.menu) {
            throw new Error("shared-menu leaked private input_data or user_id field");
          }

          const ogRes = await fetchImpl(`${functionsBase}/menu-og/${encodeURIComponent(menuId)}`, {
            method: "GET",
            headers: {
              apikey: publishableKey,
              "User-Agent": "facebookexternalhit/1.1",
            },
          });
          const ogHtml = await ogRes.text();
          if (ogRes.status !== 200 || !ogHtml.includes('property="og:title"') || !ogHtml.toLowerCase().includes("noindex")) {
            throw new Error(`menu-og after share returned HTTP ${ogRes.status} or missing og:title/noindex`);
          }

          const unshareRes = await fetchImpl(`${restBase}/rpc/set_menu_unshared`, {
            method: "POST",
            headers: authHeaders,
            body: JSON.stringify({ p_menu: menuId }),
          });
          if (unshareRes.status !== 200) {
            throw new Error(`R1 failure: set_menu_unshared returned HTTP ${unshareRes.status}`);
          }

          const afterUnshareRes = await fetchImpl(`${functionsBase}/shared-menu`, {
            method: "POST",
            headers: { "Content-Type": "application/json", apikey: publishableKey },
            body: JSON.stringify({ menuId }),
          });
          if (afterUnshareRes.status !== 404) {
            throw new Error(
              `R1 failure: shared-menu after set_menu_unshared returned HTTP ${afterUnshareRes.status} (expected 404)`
            );
          }

          record(
            "share-unshare-lifecycle",
            "PASS",
            "set_menu_shared(200) -> shared-menu(200) -> menu-og(200) -> set_menu_unshared(200) -> shared-menu(404)"
          );
        } catch (err) {
          record("share-unshare-lifecycle", "FAIL", err instanceof Error ? err.message : String(err));
        }
      }

      // 6d. PDF Export (authorize-menu-export + export-menu)
      if (!menuId) {
        record("pdf-authorize", "SKIP", "Skipped because no menu was generated");
        record("pdf-export-bytes", "SKIP", "Skipped because no menu was generated");
      } else {
        try {
          const authzRes = await fetchImpl(`${functionsBase}/authorize-menu-export`, {
            method: "POST",
            headers: authHeaders,
            body: JSON.stringify({ menuId }),
          });
          const authzParsed = await safeJson(authzRes);

          if (authzRes.status === 200 && authzParsed.data?.allowed === true) {
            record("pdf-authorize", "PASS", "authorize-menu-export approved clean PDF export (HTTP 200)");

            const exportRes = await fetchImpl(`${functionsBase}/export-menu`, {
              method: "POST",
              headers: authHeaders,
              body: JSON.stringify({
                menuId,
                type: "menu_pdf",
                format: "pdf",
                language: "en",
              }),
            });
            const exportParsed = await safeJson(exportRes);
            const downloadUrl = exportParsed.data?.downloadUrl;

            if (exportRes.status === 200 && typeof downloadUrl === "string" && downloadUrl.startsWith("https://")) {
              extraSecrets.push(downloadUrl);
              const pdfRes = await fetchImpl(downloadUrl, { method: "GET" });
              const pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
              if (pdfRes.status === 200 && hasPdfMagicBytes(pdfBytes) && pdfBytes.byteLength > 1000) {
                record(
                  "pdf-export-bytes",
                  "PASS",
                  `export-menu rendered valid %PDF- document (${pdfBytes.byteLength} bytes)`
                );
              } else {
                record(
                  "pdf-export-bytes",
                  "FAIL",
                  `Downloaded export failed %PDF- check (HTTP ${pdfRes.status}, bytes=${pdfBytes.byteLength})`
                );
              }
            } else {
              record(
                "pdf-export-bytes",
                "FAIL",
                `export-menu failed (HTTP ${exportRes.status}, error=${exportParsed.data?.error ?? "missing_downloadUrl"})`
              );
            }
          } else if (authzRes.status === 403 && authzParsed.data?.allowed === false) {
            // Free-tier test user: verify export-menu also enforces entitlement with 403 (R6)
            const exportGateRes = await fetchImpl(`${functionsBase}/export-menu`, {
              method: "POST",
              headers: authHeaders,
              body: JSON.stringify({
                menuId,
                type: "menu_pdf",
                format: "pdf",
                language: "en",
              }),
            });
            if (exportGateRes.status === 403) {
              record(
                "pdf-authorize",
                "PASS",
                "Free-tier user cleanly gated with HTTP 403 on both authorize-menu-export and export-menu (R6)"
              );
              record(
                "pdf-export-bytes",
                "SKIP",
                "Test user lacks Menu Pass / subscription; complete sandbox checkout to verify clean %PDF- bytes"
              );
            } else {
              record(
                "pdf-authorize",
                "FAIL",
                `authorize-menu-export returned 403, but export-menu returned HTTP ${exportGateRes.status} (expected 403)`
              );
              record("pdf-export-bytes", "FAIL", "Entitlement gate mismatch on export-menu");
            }
          } else {
            record(
              "pdf-authorize",
              "FAIL",
              `Unexpected authorize-menu-export response (HTTP ${authzRes.status})`
            );
            record("pdf-export-bytes", "SKIP", "Skipped after authorize-menu-export failure");
          }
        } catch (err) {
          record("pdf-authorize", "FAIL", err instanceof Error ? err.message : String(err));
          record("pdf-export-bytes", "SKIP", "Skipped due to authorize error");
        }
      }

      // 6e. Feedback Submission
      try {
        const fbRes = await fetchImpl(`${functionsBase}/submit-feedback`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            category: "other",
            message: "WP7 automated staging verification check (no PII).",
            currentUrl: `${frontendUrl}/menu`,
            browserInfo: "staging-e2e-suite",
            deviceInfo: "automated",
          }),
        });
        const fbParsed = await safeJson(fbRes);
        if (fbRes.status === 200) {
          const emailNote =
            typeof fbParsed.data?.emailSent === "boolean"
              ? `, emailSent=${fbParsed.data.emailSent}`
              : "";
          record("submit-feedback", "PASS", `submit-feedback saved feedback (HTTP 200${emailNote})`);
        } else {
          record(
            "submit-feedback",
            "FAIL",
            `submit-feedback returned HTTP ${fbRes.status} (${fbParsed.data?.error ?? "unknown_error"})`
          );
        }
      } catch (err) {
        record("submit-feedback", "FAIL", err instanceof Error ? err.message : String(err));
      }

      // 6f. Sandbox Checkout Check (R10 — zero live payment calls)
      try {
        const checkoutRes = await fetchImpl(`${functionsBase}/create-checkout`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            kind: "subscription.home_chef",
            cycle: "monthly",
          }),
        });
        const checkoutParsed = await safeJson(checkoutRes);

        if (checkoutRes.status === 200) {
          const paymentId = checkoutParsed.data?.paymentId;
          const candidateUrls = [
            checkoutParsed.data?.url,
            checkoutParsed.data?.presentation?.url,
            checkoutParsed.data?.presentation?.checkoutUrl,
          ].filter((u) => typeof u === "string" && u.length > 0);

          let liveUrlViolation = "";
          for (const rawUrl of candidateUrls) {
            try {
              const host = new URL(rawUrl).hostname.toLowerCase().replace(/\.+$/, "");
              if (LIVE_CHECKOUT_HOSTS.has(host)) {
                liveUrlViolation = host;
                break;
              }
            } catch {
              // ignore non-URL strings
            }
          }

          if (liveUrlViolation) {
            record(
              "sandbox-create-checkout",
              "FAIL",
              `R10 VIOLATION: create-checkout returned live checkout host (${liveUrlViolation}) on staging!`
            );
          } else if (typeof paymentId !== "string" || !paymentId) {
            record(
              "sandbox-create-checkout",
              "FAIL",
              "create-checkout returned HTTP 200 without paymentId; cannot verify persisted payments.livemode"
            );
          } else {
            // Verify ground-truth livemode=false and provider='paddle' from the owner-readable payments row
            const payRes = await fetchImpl(
              `${restBase}/payments?id=eq.${encodeURIComponent(paymentId)}&select=id,provider,livemode,status`,
              {
                method: "GET",
                headers: { apikey: publishableKey, Authorization: `Bearer ${accessToken}` },
              }
            );
            const payParsed = await safeJson(payRes);
            const payRow = Array.isArray(payParsed.data) ? payParsed.data[0] : null;

            if (payRes.status !== 200 || !payRow) {
              record(
                "sandbox-create-checkout",
                "FAIL",
                `Unable to verify persisted payments row for paymentId=${paymentId} (HTTP ${payRes.status})`
              );
            } else if (payRow.livemode !== false) {
              record(
                "sandbox-create-checkout",
                "FAIL",
                `R10 VIOLATION: persisted payments row ${paymentId} has livemode=${String(payRow.livemode)} (expected false)!`
              );
            } else if (payRow.provider !== "paddle") {
              record(
                "sandbox-create-checkout",
                "FAIL",
                `R10 VIOLATION: persisted payments row ${paymentId} has provider=${String(payRow.provider)} (expected paddle)`
              );
            } else {
              record(
                "sandbox-create-checkout",
                "PASS",
                `Sandbox checkout created and verified in payments table (paymentId=${paymentId}, provider=paddle, livemode=false, status=${payRow.status})`
              );
            }
          }
        } else if (
          checkoutRes.status === 409 &&
          checkoutParsed.data?.code === "already_subscribed"
        ) {
          record(
            "sandbox-create-checkout",
            "SKIP",
            "Checkout returned HTTP 409 (code=already_subscribed); test account already has an active subscription from a prior run"
          );
        } else {
          record(
            "sandbox-create-checkout",
            "FAIL",
            `create-checkout returned HTTP ${checkoutRes.status} (code=${checkoutParsed.data?.code ?? "error"})`
          );
        }
      } catch (err) {
        record("sandbox-create-checkout", "FAIL", err instanceof Error ? err.message : String(err));
      }
    }
  }

  const summary = {
    total: checks.length,
    passed: checks.filter((c) => c.status === "PASS").length,
    failed: checks.filter((c) => c.status === "FAIL").length,
    skipped: checks.filter((c) => c.status === "SKIP").length,
  };

  const report = {
    generatedAt: new Date().toISOString(),
    targets: {
      frontendUrl,
      supabaseUrl,
      authenticated: hasAuthCredentials,
    },
    buildMeta,
    summary,
    geminiMetrics,
    checks,
    risks: buildRiskStatusSummary(checks),
  };

  return {
    report,
    markdown: formatMarkdownReport(report, extraSecrets),
    json: redactSensitive(JSON.stringify(report, null, 2), extraSecrets),
  };
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMain) {
  runStagingE2E({
    frontendUrl: process.env.STAGING_FRONTEND_URL ?? "",
    supabaseUrl: process.env.STAGING_SUPABASE_URL ?? "",
    publishableKey:
      process.env.STAGING_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY ?? "",
    testEmail: process.env.E2E_TEST_EMAIL ?? "",
    testPassword: process.env.E2E_TEST_PASSWORD ?? "",
  })
    .then(({ report, markdown, json }) => {
      if (process.env.E2E_REPORT_JSON) {
        writeFileSync(process.env.E2E_REPORT_JSON, json + "\n", "utf8");
      }
      if (process.env.E2E_REPORT_MD) {
        writeFileSync(process.env.E2E_REPORT_MD, markdown, "utf8");
      }
      console.log(markdown);
      console.log("JSON_SUMMARY:", json);
      process.exit(report.summary.failed === 0 ? 0 : 1);
    })
    .catch((err) => {
      console.error("E2E ERROR:", redactSensitive(err instanceof Error ? err.message : String(err)));
      process.exit(1);
    });
}
