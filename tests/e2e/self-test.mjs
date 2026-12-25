#!/usr/bin/env bun
/**
 * Local zero-network self-test for WP7 deploy scripts (`scripts/deploy/**`)
 * and the staging E2E verification suite (`tests/e2e/staging-e2e.mjs`).
 *
 * Usage:
 *   bun tests/e2e/self-test.mjs
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  assertSafeStagingTarget,
  estimateGeminiMetrics,
  extractAssetPaths,
  extractBuildMeta,
  hasPdfMagicBytes,
  redactSensitive,
  runStagingE2E,
  scanForLovableArtifacts,
} from "./staging-e2e.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "../..");
const DEPLOY_DIR = resolve(REPO_ROOT, "scripts/deploy");
const DB_SCRIPTS_DIR = resolve(REPO_ROOT, "scripts/db");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL ${name}`);
    console.error(`       ${err instanceof Error ? err.message : String(err)}`);
  }
}

function runBash(args, env = {}) {
  return spawnSync("bash", args, {
    cwd: REPO_ROOT,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      ...env,
    },
    encoding: "utf8",
  });
}

console.log("=== WP7 Deploy Scripts & Staging E2E Self-Test (zero network) ===");

// ---------------------------------------------------------------------------
// 1. Bash syntax checks (`bash -n`)
// ---------------------------------------------------------------------------
for (const script of [
  "common.sh",
  "deploy-db.sh",
  "deploy-functions.sh",
  "verify-staging-edge.sh",
]) {
  await test(`bash -n scripts/deploy/${script}`, () => {
    const res = runBash(["-n", resolve(DEPLOY_DIR, script)]);
    assert.equal(res.status, 0, res.stderr || res.stdout);
  });
}

for (const script of [
  "load-config.sh",
  "load-production-config.sh",
  "backup-pg-dump.sh",
]) {
  await test(`bash -n scripts/db/${script}`, () => {
    const res = runBash(["-n", resolve(DB_SCRIPTS_DIR, script)]);
    assert.equal(res.status, 0, res.stderr || res.stdout);
  });
}

// ---------------------------------------------------------------------------
// 2. vault-cron-setup.sql static invariants
// ---------------------------------------------------------------------------
await test("vault-cron-setup.sql contains 4 Vault secrets, 8 cron jobs, active=false check, and zero real secrets", () => {
  const sql = readFileSync(resolve(DEPLOY_DIR, "vault-cron-setup.sql"), "utf8");
  for (const secretName of [
    "cron_project_url",
    "cron_publishable_key",
    "cron_secret",
    "payment_reconcile_secret",
  ]) {
    assert.ok(sql.includes(secretName), `Missing Vault secret name: ${secretName}`);
  }
  for (const jobName of [
    "eatae-menu-purge",
    "eatae-export-cleanup",
    "expire-stale-pending-payments",
    "retry-failed-payment-events",
    "purge-payment-event-payloads",
    "payment-reconcile-hourly",
    "cleanup-draft-menus",
    "reset-weekly-counters",
  ]) {
    assert.ok(sql.includes(`'${jobName}'`), `Missing cron job name: ${jobName}`);
  }
  assert.ok(sql.includes("active = true"), "Must assert active = false on staging");
  assert.ok(sql.includes("yityvtolpcpbmxqnddan"), "Must contain legacy ref refusal guard");
  assert.ok(sql.includes("lovableproject.com"), "Must reject lovableproject.com in cron_project_url");
  assert.ok(sql.includes("https://%.supabase.co%"), "Must check cron.job.command for hardcoded supabase.co URLs");
  assert.ok(!/sb_publishable_[A-Za-z0-9]{10,}/.test(sql), "Must not contain real publishable key");
  assert.ok(!/sb_secret_[A-Za-z0-9]{10,}/.test(sql), "Must not contain real secret key");
  assert.ok(!/eyJ[A-Za-z0-9_-]{10,}\./.test(sql), "Must not contain JWT");
  assert.ok(!/AIza[A-Za-z0-9_-]{10,}/.test(sql), "Must not contain Gemini/Google key");
});

// ---------------------------------------------------------------------------
// 3. Refusal guards against yityvtolpcpbmxqnddan (lower/upper/mixed) & ibuildeatae.lovable.app
// ---------------------------------------------------------------------------
for (const legacyRef of [
  "yityvtolpcpbmxqnddan",
  "YITYVTOLPCPBMXQNDDAN",
  "YiTyVtOlPcPbMxQnDdAn",
]) {
  await test(`deploy-db.sh refuses --project-ref ${legacyRef}`, () => {
    const res = runBash([
      resolve(DEPLOY_DIR, "deploy-db.sh"),
      "--project-ref",
      legacyRef,
      "--dry-run",
    ]);
    assert.notEqual(res.status, 0, "Expected non-zero exit");
    assert.match(res.stderr.toLowerCase(), /refusing|yityvtolpcpbmxqnddan/);
  });

  await test(`deploy-functions.sh refuses --project-ref ${legacyRef}`, () => {
    const res = runBash([
      resolve(DEPLOY_DIR, "deploy-functions.sh"),
      "--project-ref",
      legacyRef,
      "--dry-run",
    ]);
    assert.notEqual(res.status, 0, "Expected non-zero exit");
    assert.match(res.stderr.toLowerCase(), /refusing|yityvtolpcpbmxqnddan/);
  });

  await test(`verify-staging-edge.sh refuses --supabase-url containing ${legacyRef}`, () => {
    const res = runBash([
      resolve(DEPLOY_DIR, "verify-staging-edge.sh"),
      "--supabase-url",
      `https://${legacyRef}.supabase.co`,
      "--publishable-key",
      "sb_publishable_dummy_key",
    ]);
    assert.notEqual(res.status, 0, "Expected non-zero exit");
    assert.match(res.stderr.toLowerCase(), /refusing|yityvtolpcpbmxqnddan/);
  });
}

await test("deploy-db.sh refuses ibuildeatae.lovable.app (mixed case) in --public-base-url", () => {
  const res = runBash([
    resolve(DEPLOY_DIR, "deploy-db.sh"),
    "--project-ref",
    "vpqgwqbkdxaqtqpewcvf",
    "--env",
    "staging",
    "--public-base-url",
    "https://iBuildEatae.Lovable.App",
    "--dry-run",
  ]);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr.toLowerCase(), /refusing|lovable/);
});

await test("deploy-db.sh refuses production eatae.xyz variants (port/trailing dot) on --env staging", () => {
  for (const prodUrl of [
    "https://eatae.xyz",
    "https://eatae.xyz:443",
    "https://eatae.xyz.",
    "https://www.eatae.xyz:443",
  ]) {
    const res = runBash([
      resolve(DEPLOY_DIR, "deploy-db.sh"),
      "--project-ref",
      "vpqgwqbkdxaqtqpewcvf",
      "--env",
      "staging",
      "--public-base-url",
      prodUrl,
      "--dry-run",
    ]);
    assert.notEqual(res.status, 0, `Expected failure for ${prodUrl}`);
    assert.match(res.stderr.toLowerCase(), /production origin|not allowed on staging/);
  }
});

await test("deploy-db.sh refuses --apply-seed when --env production", () => {
  const res = runBash([
    resolve(DEPLOY_DIR, "deploy-db.sh"),
    "--project-ref",
    "vpqgwqbkdxaqtqpewcvf",
    "--env",
    "production",
    "--apply-seed",
    "--dry-run",
  ]);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr.toLowerCase(), /staging-only|refusing/);
});

await test("verify-staging-edge.sh refuses ibuildeatae.lovable.app as --allowed-origin", () => {
  const res = runBash([
    resolve(DEPLOY_DIR, "verify-staging-edge.sh"),
    "--project-ref",
    "vpqgwqbkdxaqtqpewcvf",
    "--publishable-key",
    "sb_publishable_dummy_key",
    "--allowed-origin",
    "https://ibuildeatae.lovable.app",
  ]);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr.toLowerCase(), /refusing|lovable/);
});

await test("deploy-db.sh refuses missing --project-ref and legacy ref inside --db-url", () => {
  const missing = runBash([resolve(DEPLOY_DIR, "deploy-db.sh"), "--dry-run"]);
  assert.notEqual(missing.status, 0);

  const legacyDb = runBash([
    resolve(DEPLOY_DIR, "deploy-db.sh"),
    "--project-ref",
    "vpqgwqbkdxaqtqpewcvf",
    "--db-url",
    "postgresql://postgres:pw@db.YITYVTOLPCPBMXQNDDAN.supabase.co:5432/postgres",
    "--dry-run",
  ]);
  assert.notEqual(legacyDb.status, 0);
  assert.match(legacyDb.stderr.toLowerCase(), /refusing|yityvtolpcpbmxqnddan/);
});

await test("verify-staging-edge.sh probes every one of the 24 active Edge Functions", () => {
  const fnDirs = readdirSync(resolve(REPO_ROOT, "supabase/functions"), { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== "_shared")
    .map((d) => d.name)
    .sort();
  assert.equal(fnDirs.length, 24, `Expected 24 Edge Functions, found ${fnDirs.length}`);

  const scriptText = readFileSync(resolve(DEPLOY_DIR, "verify-staging-edge.sh"), "utf8");
  const missing = fnDirs.filter((slug) => !scriptText.includes(slug));
  assert.deepEqual(missing, [], `verify-staging-edge.sh is missing Edge Function(s): ${missing.join(", ")}`);
});

// ---------------------------------------------------------------------------
// 4. Dry-run behavior & 24-function discovery
// ---------------------------------------------------------------------------
await test("deploy-db.sh --dry-run uses --remote=<url> (skips link) and redacts passwords containing @", () => {
  const secretPw = "Super@Secret@DbPass123";
  const res = runBash([
    resolve(DEPLOY_DIR, "deploy-db.sh"),
    "--project-ref",
    "vpqgwqbkdxaqtqpewcvf",
    "--env",
    "staging",
    "--db-url",
    `postgresql://postgres:${secretPw}@db.vpqgwqbkdxaqtqpewcvf.supabase.co:5432/postgres`,
    "--apply-seed",
    "--public-base-url",
    "https://eatae-web-staging.info-shiapenn.workers.dev",
    "--dry-run",
  ]);
  assert.equal(res.status, 0, res.stderr);
  assert.ok(!res.stdout.includes("supabase link"), "Should skip supabase link when explicit --db-url is provided");
  assert.ok(!res.stdout.includes("--db-url"), "Must not use deprecated --db-url flag on supabase db push");
  assert.ok(
    res.stdout.includes("[dry-run] supabase db push --remote="),
    `Expected --remote=<url>, got:\n${res.stdout}`
  );
  assert.ok(res.stdout.includes("[REDACTED]"), "Expected redacted credential marker");
  assert.ok(res.stdout.includes("load-config.sh"));
  assert.ok(res.stdout.includes("sharing.public_base_url"));
  assert.ok(res.stdout.includes("version = version + 1"));
  for (const leaked of [secretPw, "Secret@DbPass123", "DbPass123"]) {
    assert.ok(!res.stdout.includes(leaked), `DB password fragment '${leaked}' leaked in stdout`);
    assert.ok(!res.stderr.includes(leaked), `DB password fragment '${leaked}' leaked in stderr`);
  }
});

await test("deploy-db.sh --dry-run without --db-url runs supabase link and supabase db push --remote", () => {
  const res = runBash([
    resolve(DEPLOY_DIR, "deploy-db.sh"),
    "--project-ref",
    "vpqgwqbkdxaqtqpewcvf",
    "--env",
    "staging",
    "--dry-run",
  ]);
  assert.equal(res.status, 0, res.stderr);
  assert.ok(res.stdout.includes("[dry-run] supabase link --project-ref vpqgwqbkdxaqtqpewcvf"));
  assert.ok(res.stdout.includes("[dry-run] supabase db push --remote"));
});

await test("deploy-functions.sh --dry-run discovers exactly 24 functions and uses --remote=<ref> --no-verify-jwt", () => {
  const res = runBash([
    resolve(DEPLOY_DIR, "deploy-functions.sh"),
    "--project-ref",
    "vpqgwqbkdxaqtqpewcvf",
    "--dry-run",
  ]);
  assert.equal(res.status, 0, res.stderr);
  assert.ok(res.stdout.includes("Discovered 24/24 Edge Functions"));
  const deployLines = res.stdout
    .split("\n")
    .filter((line) => line.startsWith("[dry-run] supabase functions deploy "));
  assert.equal(deployLines.length, 24, `Expected 24 deploy commands, got ${deployLines.length}`);
  for (const line of deployLines) {
    assert.ok(line.includes("--remote=vpqgwqbkdxaqtqpewcvf"), line);
    assert.ok(line.includes("--no-verify-jwt"), line);
  }
});

await test("deploy-functions.sh --only deploys single valid function and rejects unknown slug", () => {
  const ok = runBash([
    resolve(DEPLOY_DIR, "deploy-functions.sh"),
    "--project-ref",
    "vpqgwqbkdxaqtqpewcvf",
    "--only",
    "generate-menu",
    "--dry-run",
  ]);
  assert.equal(ok.status, 0, ok.stderr);
  const deployLines = ok.stdout
    .split("\n")
    .filter((line) => line.startsWith("[dry-run] supabase functions deploy "));
  assert.equal(deployLines.length, 1);
  assert.ok(deployLines[0].includes("generate-menu"));

  const bad = runBash([
    resolve(DEPLOY_DIR, "deploy-functions.sh"),
    "--project-ref",
    "vpqgwqbkdxaqtqpewcvf",
    "--only",
    "does-not-exist",
    "--dry-run",
  ]);
  assert.notEqual(bad.status, 0);
});

// ---------------------------------------------------------------------------
// 5. Pure helpers in tests/e2e/staging-e2e.mjs
// ---------------------------------------------------------------------------
await test("staging-e2e.mjs pure helpers: target guards, redaction, PDF magic bytes, asset scan, metrics", () => {
  assert.equal(
    assertSafeStagingTarget("STAGING_FRONTEND_URL", "https://eatae-web-staging.info-shiapenn.workers.dev/"),
    "https://eatae-web-staging.info-shiapenn.workers.dev"
  );
  assert.throws(() => assertSafeStagingTarget("url", "https://yityvtolpcpbmxqnddan.supabase.co"));
  assert.throws(() => assertSafeStagingTarget("url", "https://YITYVTOLPCPBMXQNDDAN.supabase.co"));
  assert.throws(() => assertSafeStagingTarget("url", "https://ibuildeatae.lovable.app"));
  assert.throws(() => assertSafeStagingTarget("url", "https://eatae.xyz"));
  assert.throws(() => assertSafeStagingTarget("url", "https://eatae.xyz:443"));
  assert.throws(() => assertSafeStagingTarget("url", "https://eatae.xyz."));
  assert.throws(() => assertSafeStagingTarget("url", "https://www.eatae.xyz"));
  assert.throws(() => assertSafeStagingTarget("url", "http://eatae-web-staging.info-shiapenn.workers.dev"));

  const redacted = redactSensitive(
    "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc1234567890 key=sb_publishable_abcdef123456 email=test.user@example.com url=https://x.test/f?token=secretToken123",
    ["CustomSecretPass"]
  );
  assert.ok(!redacted.includes("eyJhbGci"));
  assert.ok(!redacted.includes("sb_publishable_abcdef"));
  assert.ok(!redacted.includes("test.user@example.com"));
  assert.ok(!redacted.includes("secretToken123"));

  assert.equal(hasPdfMagicBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])), true);
  assert.equal(hasPdfMagicBytes(new Uint8Array([0x3c, 0x68, 0x74, 0x6d, 0x6c])), false);

  assert.deepEqual(scanForLovableArtifacts("<html><body>Clean Eatae build</body></html>"), []);
  assert.ok(scanForLovableArtifacts("https://yityvtolpcpbmxqnddan.supabase.co").length > 0);
  assert.ok(scanForLovableArtifacts("https://ai.gateway.lovable.dev/v1").length > 0);
  assert.ok(scanForLovableArtifacts("https://ibuildeatae.lovable.app").length > 0);
  assert.ok(scanForLovableArtifacts("https://preview-abc.lovable.app").length > 0);

  const html = `<html><head><meta name="build" content="staging-sha-1234"><script src="/assets/index-abc.js"></script><link rel="stylesheet" href="/assets/index-abc.css"></head></html>`;
  assert.equal(extractBuildMeta(html), "staging-sha-1234");
  assert.deepEqual(extractAssetPaths(html), ["/assets/index-abc.js", "/assets/index-abc.css"]);

  const metrics = estimateGeminiMetrics({ latencyMs: 1450, outputChars: 2400, model: "gemini-3.5-flash-lite" });
  assert.equal(metrics.model, "gemini-3.5-flash-lite");
  assert.equal(metrics.approxOutputTokens, 600);
  assert.ok(metrics.approxCostUsd > 0 && metrics.approxCostUsd < 0.01);
});

// ---------------------------------------------------------------------------
// 6. Mock-HTTP end-to-end flow of runStagingE2E (full pass + PII/content redaction)
// ---------------------------------------------------------------------------
await test("runStagingE2E full authenticated mock-HTTP flow passes and redacts secrets & menu content", async () => {
  const FRONTEND = "https://eatae-web-staging.info-shiapenn.workers.dev";
  const SUPABASE = "https://vpqgwqbkdxaqtqpewcvf.supabase.co";
  const PUB_KEY = "sb_publishable_mockStagingKey123456";
  const EMAIL = "staging.tester@example.com";
  const PASS = "MockStagingPass!9876";
  const JWT = "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEyMzQifQ.mockSignature999999";
  const SECRET_DISH = "TopSecretDuckConfitTitleNeverLogMe";
  const MENU_ID = "11111111-2222-4333-8444-555555555555";
  const PAYMENT_ID = "22222222-3333-4444-8555-666666666666";
  const SIGNED_URL = `${SUPABASE}/storage/v1/object/sign/menu-exports/test.pdf?token=SignedDownloadTokenXYZ`;

  let isShared = false;
  let r5PostProbes = 0;

  const secHeaders = {
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-frame-options": "DENY",
    "permissions-policy": "camera=(), microphone=(), geolocation=(self)",
  };

  const mockFetch = async (url, init = {}) => {
    const u = new URL(url);
    const method = (init.method || "GET").toUpperCase();
    const headers = new Headers(init.headers || {});
    const bodyText = typeof init.body === "string" ? init.body : "";

    // Frontend routes
    if (u.origin === FRONTEND) {
      if (u.pathname === "/robots.txt") {
        return new Response("User-agent: *\nDisallow: /menu\nDisallow: /account\n", { status: 200 });
      }
      if (u.pathname === "/sitemap.xml") {
        return new Response('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', {
          status: 200,
          headers: { "content-type": "application/xml" },
        });
      }
      if (u.pathname === "/assets/app.js") {
        return new Response('console.log("clean eatae staging bundle");', {
          status: 200,
          headers: { "content-type": "application/javascript" },
        });
      }
      const routeHeaders = { ...secHeaders, "content-type": "text/html; charset=utf-8" };
      if (u.pathname === "/menu") {
        routeHeaders["x-robots-tag"] = "noindex, nofollow";
      }
      return new Response(
        '<!doctype html><html><head><meta name="build" content="wp7-mock-build"><script src="/assets/app.js"></script></head><body>Eatae</body></html>',
        { status: 200, headers: routeHeaders }
      );
    }

    // Supabase Auth
    if (u.pathname === "/auth/v1/authorize") {
      assert.equal(u.searchParams.get("redirect_to"), FRONTEND);
      return new Response(null, {
        status: 302,
        headers: { location: "https://accounts.google.com/o/oauth2/v2/auth?client_id=mock" },
      });
    }
    if (u.pathname === "/auth/v1/token") {
      assert.equal(headers.get("apikey"), PUB_KEY);
      return Response.json({ access_token: JWT, user: { id: "user-1234" } }, { status: 200 });
    }

    // Supabase Storage PDF download
    if (url === SIGNED_URL) {
      const pdfBytes = new Uint8Array(2048);
      pdfBytes.set([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]); // %PDF-1.4
      return new Response(pdfBytes, { status: 200, headers: { "content-type": "application/pdf" } });
    }

    // Supabase PostgREST
    if (u.pathname === "/rest/v1/option_policy_current") {
      assert.equal(headers.get("apikey"), PUB_KEY);
      return Response.json([{ version: 1, policy: { freeMaxPrefs: 3 }, created_at: "2026-12-23T00:00:00Z" }]);
    }
    if (u.pathname === "/rest/v1/feedback" || u.pathname === "/rest/v1/payment_contexts") {
      if (method === "POST") r5PostProbes += 1;
      return Response.json({ message: "permission denied" }, { status: 401 });
    }
    if (u.pathname === "/rest/v1/app_settings") {
      return Response.json([
        { key: "generation.model", is_public: true, value: "gemini-3.5-flash-lite" },
        { key: "sharing.public_base_url", is_public: true, value: FRONTEND },
      ]);
    }
    if (u.pathname === "/rest/v1/rpc/get_public_catalog") {
      const parsed = JSON.parse(bodyText);
      if (parsed.p_livemode === true) return Response.json([]);
      return Response.json([
        { product_key: "menu_pass", cycle: "one_time", amount_cents: 499, currency: "USD" },
        { product_key: "subscription.home_chef", cycle: "monthly", amount_cents: 999, currency: "USD" },
        { product_key: "subscription.home_chef", cycle: "annual", amount_cents: 9900, currency: "USD" },
        { product_key: "subscription.pro_host", cycle: "monthly", amount_cents: 1999, currency: "USD" },
        { product_key: "subscription.pro_host", cycle: "annual", amount_cents: 19900, currency: "USD" },
      ]);
    }
    if (u.pathname === "/rest/v1/saved_menus") {
      return Response.json([
        { id: MENU_ID, status: "saved", generation_meta: { model: "gemini-3.5-flash-lite" } },
      ]);
    }
    if (u.pathname === "/rest/v1/payments") {
      assert.equal(headers.get("authorization"), `Bearer ${JWT}`);
      return Response.json([
        { id: PAYMENT_ID, provider: "paddle", livemode: false, status: "pending" },
      ]);
    }
    if (u.pathname === "/rest/v1/rpc/set_menu_shared") {
      isShared = true;
      return Response.json(true);
    }
    if (u.pathname === "/rest/v1/rpc/set_menu_unshared") {
      isShared = false;
      return Response.json(true);
    }

    // Supabase Edge Functions
    if (u.pathname === "/functions/v1/generate-menu") {
      if (method === "OPTIONS") {
        const origin = headers.get("origin") || "";
        const acao = origin === FRONTEND ? FRONTEND : "https://eatae.xyz";
        return new Response(null, {
          status: 200,
          headers: { "access-control-allow-origin": acao },
        });
      }
      if (headers.get("authorization") !== `Bearer ${JWT}`) {
        return Response.json({ error: "authentication_required" }, { status: 401 });
      }
      return Response.json({
        menuId: MENU_ID,
        menu: {
          dishes: [
            { name: SECRET_DISH },
            { name: "Dish Two" },
            { name: "Dish Three" },
          ],
        },
      });
    }
    if (u.pathname === "/functions/v1/shared-menu") {
      if (!isShared) return Response.json({ error: "Menu not found" }, { status: 404 });
      return Response.json({ menu: { id: MENU_ID, dishes: [{ name: SECRET_DISH }] } });
    }
    if (u.pathname === `/functions/v1/menu-og/${MENU_ID}`) {
      return new Response(
        '<!doctype html><html><head><meta name="robots" content="noindex, nofollow"><meta property="og:title" content="Menu | Eatae"></head></html>',
        { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }
      );
    }
    if (u.pathname === "/functions/v1/authorize-menu-export") {
      return Response.json({ allowed: true });
    }
    if (u.pathname === "/functions/v1/export-menu") {
      return Response.json({ allowed: true, downloadUrl: SIGNED_URL, fileSizeBytes: 2048 });
    }
    if (u.pathname === "/functions/v1/submit-feedback") {
      return Response.json({ success: true, emailSent: true });
    }
    if (u.pathname === "/functions/v1/payment-webhook/paddle-sandbox") {
      return Response.json({ error: "invalid_signature" }, { status: 400 });
    }
    if (u.pathname === "/functions/v1/create-checkout") {
      // Exact production create-checkout response shape (no `livemode` field!)
      return Response.json({
        paymentId: PAYMENT_ID,
        provider: "paddle",
        providerSessionId: "txn_sandbox_mock_01",
        presentation: { type: "overlay", transactionId: "txn_sandbox_mock_01" },
        version: "p3-wp02c-v1",
      });
    }

    return new Response("Not Found", { status: 404 });
  };

  let tick = 1000;
  const result = await runStagingE2E({
    frontendUrl: FRONTEND,
    supabaseUrl: SUPABASE,
    publishableKey: PUB_KEY,
    testEmail: EMAIL,
    testPassword: PASS,
    fetchImpl: mockFetch,
    now: () => {
      tick += 420;
      return tick;
    },
  });

  assert.equal(result.report.summary.failed, 0, JSON.stringify(result.report.checks, null, 2));
  assert.equal(result.report.summary.skipped, 0);
  assert.equal(r5PostProbes, 2, "Expected R5 POST negative probes on feedback and payment_contexts");
  assert.equal(result.report.buildMeta, "wp7-mock-build");
  assert.equal(result.report.geminiMetrics.dishCount, 3);
  assert.equal(result.report.geminiMetrics.model, "gemini-3.5-flash-lite");
  assert.equal(result.report.risks.find((r) => r.risk === "R10")?.status, "PASS");

  // Strict privacy & redaction check on both JSON and Markdown reports
  for (const forbidden of [PUB_KEY, EMAIL, PASS, JWT, SECRET_DISH, "SignedDownloadTokenXYZ"]) {
    assert.ok(!result.json.includes(forbidden), `JSON report leaked sensitive string: ${forbidden}`);
    assert.ok(!result.markdown.includes(forbidden), `Markdown report leaked sensitive string: ${forbidden}`);
  }
});

// ---------------------------------------------------------------------------
// 7. Mock-HTTP negative test: catches Lovable leak, R10 live catalog leak, and R1 unshare failure
// ---------------------------------------------------------------------------
await test("runStagingE2E fails loudly on Lovable asset leak and R10 live catalog rows", async () => {
  const FRONTEND = "https://eatae-web-staging.info-shiapenn.workers.dev";
  const SUPABASE = "https://vpqgwqbkdxaqtqpewcvf.supabase.co";

  const badFetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.origin === FRONTEND) {
      return new Response("<html>https://yityvtolpcpbmxqnddan.supabase.co</html>", { status: 200 });
    }
    if (u.pathname === "/rest/v1/rpc/get_public_catalog") {
      const body = JSON.parse(init.body || "{}");
      if (body.p_livemode === true) {
        return Response.json([{ product_key: "menu_pass", livemode: true }]);
      }
      return Response.json([]);
    }
    return Response.json({}, { status: 500 });
  };

  const result = await runStagingE2E({
    frontendUrl: FRONTEND,
    supabaseUrl: SUPABASE,
    publishableKey: "sb_publishable_mockKey999999",
    fetchImpl: badFetch,
  });

  const byId = new Map(result.report.checks.map((c) => [c.id, c.status]));
  assert.equal(byId.get("frontend-no-lovable"), "FAIL");
  assert.equal(byId.get("postgrest-r10-catalog"), "FAIL");
  assert.ok(result.report.summary.failed >= 5);
});

await test("runStagingE2E handles unauthenticated mode cleanly (skips auth-only flows)", async () => {
  const FRONTEND = "https://eatae-web-staging.info-shiapenn.workers.dev";
  const SUPABASE = "https://vpqgwqbkdxaqtqpewcvf.supabase.co";
  const secHeaders = {
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-frame-options": "DENY",
    "permissions-policy": "camera=(), microphone=(), geolocation=(self)",
  };
  const mockFetch = async (url, init = {}) => {
    const u = new URL(url);
    const method = (init.method || "GET").toUpperCase();
    const headers = new Headers(init.headers || {});
    if (u.origin === FRONTEND) {
      if (u.pathname === "/robots.txt") return new Response("Disallow: /menu\n", { status: 200 });
      if (u.pathname === "/sitemap.xml") return new Response("<urlset></urlset>", { status: 200 });
      const rh = { ...secHeaders, ...(u.pathname === "/menu" ? { "x-robots-tag": "noindex" } : {}) };
      return new Response("<!doctype html><html><body>Eatae</body></html>", { status: 200, headers: rh });
    }
    if (u.pathname === "/auth/v1/authorize") {
      return new Response(null, { status: 302, headers: { location: "https://accounts.google.com/o/oauth2/v2/auth" } });
    }
    if (u.pathname === "/rest/v1/option_policy_current") {
      return Response.json([{ version: 1, policy: {}, created_at: "2026-12-23T00:00:00Z" }]);
    }
    if (u.pathname === "/rest/v1/feedback" || u.pathname === "/rest/v1/payment_contexts") {
      return Response.json({}, { status: 401 });
    }
    if (u.pathname === "/rest/v1/app_settings") {
      return Response.json([{ key: "generation.model", is_public: true, value: "gemini-3.5-flash-lite" }]);
    }
    if (u.pathname === "/rest/v1/rpc/get_public_catalog") {
      const body = JSON.parse(init.body || "{}");
      return Response.json(body.p_livemode ? [] : [{}, {}, {}, {}, {}]);
    }
    if (u.pathname === "/functions/v1/generate-menu") {
      if (method === "OPTIONS") {
        const origin = headers.get("origin") || "";
        return new Response(null, { status: 200, headers: { "access-control-allow-origin": origin === FRONTEND ? FRONTEND : "https://eatae.xyz" } });
      }
      return Response.json({ error: "authentication_required" }, { status: 401 });
    }
    if (u.pathname === "/functions/v1/payment-webhook/paddle-sandbox") {
      return Response.json({ error: "invalid_signature" }, { status: 400 });
    }
    return new Response("Not Found", { status: 404 });
  };

  const result = await runStagingE2E({
    frontendUrl: FRONTEND,
    supabaseUrl: SUPABASE,
    publishableKey: "sb_publishable_mockKey123456",
    fetchImpl: mockFetch,
  });
  assert.equal(result.report.summary.failed, 0, JSON.stringify(result.report.checks, null, 2));
  assert.equal(result.report.targets.authenticated, false);
  assert.equal(result.report.summary.skipped, 7);
  assert.notEqual(result.report.risks.find((r) => r.risk === "R10")?.status, "FAIL");
});

await test("runStagingE2E fails R1 share-unshare-lifecycle if shared-menu still returns 200 after unshare", async () => {
  const FRONTEND = "https://eatae-web-staging.info-shiapenn.workers.dev";
  const SUPABASE = "https://vpqgwqbkdxaqtqpewcvf.supabase.co";
  const MENU_ID = "11111111-2222-4333-8444-555555555555";
  const JWT = "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.mockSig1234567890";

  const mockFetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.origin === FRONTEND) return new Response("<html></html>", { status: 200 });
    if (u.pathname === "/auth/v1/token") return Response.json({ access_token: JWT });
    if (u.pathname === "/functions/v1/generate-menu" && init.method === "POST") {
      return Response.json({ menuId: MENU_ID, menu: { dishes: [{ name: "Soup" }] } });
    }
    if (u.pathname === "/rest/v1/rpc/set_menu_shared") return Response.json(true);
    if (u.pathname === "/rest/v1/rpc/set_menu_unshared") return Response.json(true);
    // Buggy R1 behavior: shared-menu still returns 200 even after set_menu_unshared
    if (u.pathname === "/functions/v1/shared-menu") return Response.json({ menu: { id: MENU_ID } });
    if (u.pathname === `/functions/v1/menu-og/${MENU_ID}`) {
      return new Response('<meta name="robots" content="noindex"><meta property="og:title" content="X">', { status: 200 });
    }
    if (u.pathname === "/functions/v1/authorize-menu-export") {
      return Response.json({ allowed: false, error: "menu_export_restricted" }, { status: 403 });
    }
    if (u.pathname === "/functions/v1/export-menu") {
      return Response.json({ allowed: false, error: "menu_export_restricted" }, { status: 403 });
    }
    return Response.json({}, { status: 200 });
  };

  const result = await runStagingE2E({
    frontendUrl: FRONTEND,
    supabaseUrl: SUPABASE,
    publishableKey: "sb_publishable_mockKey123456",
    testEmail: "free@example.com",
    testPassword: "Password123!",
    fetchImpl: mockFetch,
  });
  const byId = new Map(result.report.checks.map((c) => [c.id, c]));
  assert.equal(byId.get("share-unshare-lifecycle")?.status, "FAIL");
  assert.match(byId.get("share-unshare-lifecycle")?.detail ?? "", /R1 failure/);
  assert.equal(byId.get("pdf-authorize")?.status, "PASS");
  assert.equal(byId.get("pdf-export-bytes")?.status, "SKIP");
});

await test("runStagingE2E fails sandbox-create-checkout and R10 loudly when persisted payments row has livemode=true", async () => {
  const FRONTEND = "https://eatae-web-staging.info-shiapenn.workers.dev";
  const SUPABASE = "https://vpqgwqbkdxaqtqpewcvf.supabase.co";
  const PAYMENT_ID = "33333333-4444-4555-8666-777777777777";
  const JWT = "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJ1c2VyLTIifQ.mockSigLiveCheck999";

  const mockFetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.origin === FRONTEND) return new Response("<html></html>", { status: 200 });
    if (u.pathname === "/auth/v1/token") return Response.json({ access_token: JWT });
    // Ensure the other R10 checks PASS so R10=FAIL is strictly proven to come from sandbox-create-checkout
    if (u.pathname === "/rest/v1/rpc/get_public_catalog") {
      const body = JSON.parse(init.body || "{}");
      return Response.json(body.p_livemode ? [] : [{}, {}, {}, {}, {}]);
    }
    if (u.pathname === "/functions/v1/payment-webhook/paddle-sandbox") {
      return Response.json({ error: "invalid_signature" }, { status: 400 });
    }
    if (u.pathname === "/functions/v1/create-checkout") {
      // Real response omits `livemode`; R10 bug is only visible in persisted `payments` row!
      return Response.json({
        paymentId: PAYMENT_ID,
        provider: "paddle",
        providerSessionId: "txn_live_leak_01",
        presentation: { type: "overlay", transactionId: "txn_live_leak_01" },
        version: "p3-wp02c-v1",
      });
    }
    if (u.pathname === "/rest/v1/payments") {
      return Response.json([
        { id: PAYMENT_ID, provider: "paddle", livemode: true, status: "pending" },
      ]);
    }
    return Response.json({}, { status: 404 });
  };

  const result = await runStagingE2E({
    frontendUrl: FRONTEND,
    supabaseUrl: SUPABASE,
    publishableKey: "sb_publishable_mockKey123456",
    testEmail: "tester@example.com",
    testPassword: "Password123!",
    fetchImpl: mockFetch,
  });

  const byId = new Map(result.report.checks.map((c) => [c.id, c]));
  assert.equal(byId.get("postgrest-r10-catalog")?.status, "PASS");
  assert.equal(byId.get("payment-webhook-bad-sig")?.status, "PASS");
  assert.equal(byId.get("sandbox-create-checkout")?.status, "FAIL");
  assert.match(byId.get("sandbox-create-checkout")?.detail ?? "", /R10 VIOLATION.*livemode=true/);
  const r10 = result.report.risks.find((r) => r.risk === "R10");
  assert.equal(r10?.status, "FAIL");
  assert.match(r10?.evidence ?? "", /sandbox-create-checkout/);
});

await test("runStagingE2E fails sandbox-create-checkout on HTTP 400/403 (never SKIP) and only skips on 409 already_subscribed", async () => {
  const FRONTEND = "https://eatae-web-staging.info-shiapenn.workers.dev";
  const SUPABASE = "https://vpqgwqbkdxaqtqpewcvf.supabase.co";
  const JWT = "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJ1c2VyLTMifQ.mockSigStatusCheck999";

  const makeMock = (checkoutStatus, checkoutBody) => async (url, init = {}) => {
    const u = new URL(url);
    if (u.origin === FRONTEND) return new Response("<html></html>", { status: 200 });
    if (u.pathname === "/auth/v1/token") return Response.json({ access_token: JWT });
    if (u.pathname === "/rest/v1/rpc/get_public_catalog") {
      const body = JSON.parse(init.body || "{}");
      return Response.json(body.p_livemode ? [] : [{}, {}, {}, {}, {}]);
    }
    if (u.pathname === "/functions/v1/payment-webhook/paddle-sandbox") {
      return Response.json({ error: "invalid_signature" }, { status: 400 });
    }
    if (u.pathname === "/functions/v1/create-checkout") {
      return Response.json(checkoutBody, { status: checkoutStatus });
    }
    return Response.json({}, { status: 404 });
  };

  // HTTP 400 invalid_checkout_kind -> FAIL (not SKIP)
  const res400 = await runStagingE2E({
    frontendUrl: FRONTEND,
    supabaseUrl: SUPABASE,
    publishableKey: "sb_publishable_mockKey123456",
    testEmail: "tester@example.com",
    testPassword: "Password123!",
    fetchImpl: makeMock(400, { code: "invalid_checkout_kind" }),
  });
  const check400 = res400.report.checks.find((c) => c.id === "sandbox-create-checkout");
  assert.equal(check400?.status, "FAIL");
  assert.match(check400?.detail ?? "", /HTTP 400.*invalid_checkout_kind/);
  assert.ok(!(check400?.detail ?? "").includes("PAYMENT_SANDBOX_USER_IDS"));
  assert.equal(res400.report.risks.find((r) => r.risk === "R10")?.status, "FAIL");

  // HTTP 403 -> FAIL (not SKIP)
  const res403 = await runStagingE2E({
    frontendUrl: FRONTEND,
    supabaseUrl: SUPABASE,
    publishableKey: "sb_publishable_mockKey123456",
    testEmail: "tester@example.com",
    testPassword: "Password123!",
    fetchImpl: makeMock(403, { code: "forbidden" }),
  });
  const check403 = res403.report.checks.find((c) => c.id === "sandbox-create-checkout");
  assert.equal(check403?.status, "FAIL");
  assert.match(check403?.detail ?? "", /HTTP 403.*forbidden/);
  assert.ok(!(check403?.detail ?? "").includes("PAYMENT_SANDBOX_USER_IDS"));
  assert.equal(res403.report.risks.find((r) => r.risk === "R10")?.status, "FAIL");

  // HTTP 409 already_subscribed -> legitimate repeat-run SKIP (R10 must not FAIL)
  const res409 = await runStagingE2E({
    frontendUrl: FRONTEND,
    supabaseUrl: SUPABASE,
    publishableKey: "sb_publishable_mockKey123456",
    testEmail: "tester@example.com",
    testPassword: "Password123!",
    fetchImpl: makeMock(409, { code: "already_subscribed" }),
  });
  const check409 = res409.report.checks.find((c) => c.id === "sandbox-create-checkout");
  assert.equal(check409?.status, "SKIP");
  assert.match(check409?.detail ?? "", /already_subscribed/);
  assert.notEqual(res409.report.risks.find((r) => r.risk === "R10")?.status, "FAIL");
});

await test("deploy scripts and staging-e2e reject newline-injected --project-ref and bare lovable.app / lovableproject.com", () => {
  const injectedRef = "vpqgwqbkdxaqtqpewcvf\nevil";
  for (const script of ["deploy-db.sh", "deploy-functions.sh"]) {
    const res = runBash([
      resolve(DEPLOY_DIR, script),
      "--project-ref",
      injectedRef,
      "--dry-run",
    ]);
    assert.notEqual(res.status, 0, `${script} must reject newline-injected --project-ref`);
    assert.match(res.stderr.toLowerCase(), /invalid supabase project ref/);
  }

  for (const bareUrl of [
    "https://lovable.app",
    "https://LOVABLE.APP",
    "https://lovableproject.com",
    "https://LOVABLEPROJECT.COM",
  ]) {
    const dbRes = runBash([
      resolve(DEPLOY_DIR, "deploy-db.sh"),
      "--project-ref",
      "vpqgwqbkdxaqtqpewcvf",
      "--env",
      "staging",
      "--public-base-url",
      bareUrl,
      "--dry-run",
    ]);
    assert.notEqual(dbRes.status, 0, `deploy-db.sh must reject ${bareUrl}`);
    assert.match(dbRes.stderr.toLowerCase(), /refusing|lovable/);

    const edgeRes = runBash([
      resolve(DEPLOY_DIR, "verify-staging-edge.sh"),
      "--project-ref",
      "vpqgwqbkdxaqtqpewcvf",
      "--publishable-key",
      "sb_publishable_dummy_key",
      "--allowed-origin",
      bareUrl,
    ]);
    assert.notEqual(edgeRes.status, 0, `verify-staging-edge.sh must reject ${bareUrl}`);
    assert.match(edgeRes.stderr.toLowerCase(), /refusing|lovable/);

    assert.throws(
      () => assertSafeStagingTarget("STAGING_FRONTEND_URL", bareUrl),
      /retired Lovable domain/i,
      `assertSafeStagingTarget must reject ${bareUrl}`
    );
    assert.ok(
      scanForLovableArtifacts(`Visit ${bareUrl} now`).length > 0,
      `scanForLovableArtifacts must detect ${bareUrl}`
    );
  }

  const deployDbText = readFileSync(resolve(DEPLOY_DIR, "deploy-db.sh"), "utf8");
  assert.ok(
    deployDbText.includes("'%lovableproject.com%'"),
    "deploy-db.sh SQL post-check must reject lovableproject.com alongside lovable.app"
  );
});

await test("assertSafeStagingTarget and require_safe_db_url reject WHATWG-stripped ASCII control chars (\\t, \\n, \\r)", () => {
  for (const smuggledUrl of [
    "https://yityvtolpcpbmxqnd\tdan.supabase.co",
    "https://yityvtolpcpbmxqnd\ndan.supabase.co",
    "https://yityvtolpcpbmxqnd\rdan.supabase.co",
  ]) {
    assert.throws(
      () => assertSafeStagingTarget("STAGING_SUPABASE_URL", smuggledUrl),
      /control characters/i,
      `assertSafeStagingTarget must reject control-char-smuggled URL: ${JSON.stringify(smuggledUrl)}`
    );
  }

  for (const smuggledDbUrl of [
    "postgresql://postgres:pw@db.yityvtolpcpbmxqnd\ndan.supabase.co:5432/postgres",
    "postgresql://postgres:pw@db.yityvtolpcpbmxqnd\rdan.supabase.co:5432/postgres",
    "postgresql://postgres:pw@db.yityvtolpcpbmxqnd\tdan.supabase.co:5432/postgres",
  ]) {
    const res = runBash([
      resolve(DEPLOY_DIR, "deploy-db.sh"),
      "--project-ref",
      "vpqgwqbkdxaqtqpewcvf",
      "--db-url",
      smuggledDbUrl,
      "--dry-run",
    ]);
    assert.notEqual(res.status, 0, `deploy-db.sh must reject smuggled --db-url: ${JSON.stringify(smuggledDbUrl)}`);
    assert.match(res.stderr.toLowerCase(), /control characters/);
    assert.ok(!res.stderr.includes("postgres:pw"), "Error must not echo DB credentials");
  }
});

// ---------------------------------------------------------------------------
// 8. WP7c Pre-Cutover DB/Seed/Backup CLI Self-Tests (B1, M6)
// ---------------------------------------------------------------------------
await test("deploy-db.sh --apply-production-seed is refused on staging, refused with --apply-seed, refused on staging ref, and accepted on --env production --dry-run", () => {
  // Refused on staging
  const onStaging = runBash([
    resolve(DEPLOY_DIR, "deploy-db.sh"),
    "--project-ref",
    "prodprojectref12345",
    "--env",
    "staging",
    "--apply-production-seed",
    "--dry-run",
  ]);
  assert.notEqual(onStaging.status, 0, "Expected --apply-production-seed to fail on staging");
  assert.match(onStaging.stderr.toLowerCase(), /only permitted when --env production|refusing/);

  // Refused when combined with --apply-seed
  for (const envName of ["staging", "production"]) {
    const combined = runBash([
      resolve(DEPLOY_DIR, "deploy-db.sh"),
      "--project-ref",
      "prodprojectref12345",
      "--env",
      envName,
      "--apply-seed",
      "--apply-production-seed",
      "--dry-run",
    ]);
    assert.notEqual(combined.status, 0, `Expected combined seed flags to fail on ${envName}`);
    assert.match(combined.stderr.toLowerCase(), /combine|refusing/);
  }

  // Refused on both staging project refs (old and new) via --project-ref and --db-url, even with --env production
  for (const [stagingRef, pattern] of [
    ["vpqgwqbkdxaqtqpewcvf", /staging|vpqgwqbkdxaqtqpewcvf/],
    ["VPQGWQBKDXAQTQPEWCVF", /staging|vpqgwqbkdxaqtqpewcvf/],
    ["ozvezgyihzpfzalzpyho", /staging|ozvezgyihzpfzalzpyho/],
    ["OZVEZGYIHZPFZALZPYHO", /staging|ozvezgyihzpfzalzpyho/],
  ]) {
    const byProjectRef = runBash([
      resolve(DEPLOY_DIR, "deploy-db.sh"),
      "--project-ref",
      stagingRef,
      "--env",
      "production",
      "--apply-production-seed",
      "--dry-run",
    ]);
    assert.notEqual(
      byProjectRef.status,
      0,
      `Expected staging --project-ref ${stagingRef} to be refused with --apply-production-seed`
    );
    assert.match(byProjectRef.stderr.toLowerCase(), pattern);

    const byDbUrl = runBash([
      resolve(DEPLOY_DIR, "deploy-db.sh"),
      "--project-ref",
      "prodprojectref12345",
      "--env",
      "production",
      "--db-url",
      `postgresql://postgres:pw@db.${stagingRef}.supabase.co:5432/postgres`,
      "--apply-production-seed",
      "--dry-run",
    ]);
    assert.notEqual(
      byDbUrl.status,
      0,
      `Expected staging --db-url containing ${stagingRef} to be refused with --apply-production-seed`
    );
    assert.match(byDbUrl.stderr.toLowerCase(), pattern);
  }

  // Accepted on --env production --dry-run with password redaction
  const secretPw = "Prod@Secret@Pass99";
  const okProd = runBash([
    resolve(DEPLOY_DIR, "deploy-db.sh"),
    "--project-ref",
    "prodprojectref12345",
    "--env",
    "production",
    "--db-url",
    `postgresql://postgres:${secretPw}@db.prodprojectref12345.supabase.co:5432/postgres`,
    "--apply-production-seed",
    "--dry-run",
  ]);
  assert.equal(okProd.status, 0, okProd.stderr);
  assert.ok(okProd.stdout.includes("load-production-config.sh --confirm-production"), okProd.stdout);
  assert.ok(okProd.stdout.includes("[REDACTED]"), okProd.stdout);
  assert.ok(!okProd.stdout.includes(secretPw), "DB password leaked in stdout");
  assert.ok(!okProd.stderr.includes(secretPw), "DB password leaked in stderr");
});

await test("load-production-config.sh enforces legacy/staging/non-local guards and supports --dry-run", () => {
  const script = resolve(DB_SCRIPTS_DIR, "load-production-config.sh");

  // Refuses missing DB URL
  const missing = runBash([script, "--dry-run"]);
  assert.notEqual(missing.status, 0);

  // Refuses old Lovable project ref (case-insensitive)
  for (const ref of ["yityvtolpcpbmxqnddan", "YITYVTOLPCPBMXQNDDAN"]) {
    const res = runBash([
      script,
      "--db-url",
      `postgresql://postgres:pw@db.${ref}.supabase.co:5432/postgres`,
      "--confirm-production",
      "--dry-run",
    ]);
    assert.notEqual(res.status, 0, `Must refuse legacy ref ${ref}`);
    assert.match(res.stderr.toLowerCase(), /refusing|yityvtolpcpbmxqnddan/);
  }

  // Refuses both staging project refs (old and new, case-insensitive)
  for (const [ref, pattern] of [
    ["vpqgwqbkdxaqtqpewcvf", /staging|vpqgwqbkdxaqtqpewcvf/],
    ["VPQGWQBKDXAQTQPEWCVF", /staging|vpqgwqbkdxaqtqpewcvf/],
    ["ozvezgyihzpfzalzpyho", /staging|ozvezgyihzpfzalzpyho/],
    ["OZVEZGYIHZPFZALZPYHO", /staging|ozvezgyihzpfzalzpyho/],
  ]) {
    const res = runBash([
      script,
      "--db-url",
      `postgresql://postgres:pw@db.${ref}.supabase.co:5432/postgres`,
      "--confirm-production",
      "--dry-run",
    ]);
    assert.notEqual(res.status, 0, `Must refuse staging ref ${ref}`);
    assert.match(res.stderr.toLowerCase(), pattern);
  }

  // Refuses non-local DB URL without --confirm-production
  const noConfirm = runBash([
    script,
    "--db-url",
    "postgresql://postgres:pw@db.prodprojectref12345.supabase.co:5432/postgres",
    "--dry-run",
  ]);
  assert.notEqual(noConfirm.status, 0, "Must refuse non-local DB URL without --confirm-production");
  assert.match(noConfirm.stderr.toLowerCase(), /--confirm-production/);

  // Accepts local DB URL in --dry-run without --confirm-production
  const localDry = runBash([
    script,
    "--db-url",
    "postgresql://postgres:local@pw@127.0.0.1:54322/eatae_prod_rehearsal",
    "--dry-run",
  ]);
  assert.equal(localDry.status, 0, localDry.stderr);
  assert.ok(localDry.stdout.includes("local=1"), localDry.stdout);
  assert.ok(localDry.stdout.includes("[REDACTED]"), localDry.stdout);
  assert.ok(!localDry.stdout.includes("local@pw"), "Local password leaked");

  // Accepts non-local DB URL in --dry-run WITH --confirm-production and redacts password
  const prodPw = "Live@Prod@Secret42";
  const remoteDry = runBash([
    script,
    "--db-url",
    `postgresql://postgres:${prodPw}@db.prodprojectref12345.supabase.co:5432/postgres`,
    "--confirm-production",
    "--dry-run",
  ]);
  assert.equal(remoteDry.status, 0, remoteDry.stderr);
  assert.ok(remoteDry.stdout.includes("confirm_production=1"), remoteDry.stdout);
  assert.ok(remoteDry.stdout.includes("seed.production.sql"), remoteDry.stdout);
  assert.ok(!remoteDry.stdout.includes(prodPw), "Prod password leaked");
  assert.ok(!remoteDry.stderr.includes(prodPw), "Prod password leaked");
});

await test("backup-pg-dump.sh enforces legacy ref, outside-repo --out-dir, local-only --verify-restore-url, and --dry-run redaction", () => {
  const script = resolve(DB_SCRIPTS_DIR, "backup-pg-dump.sh");

  // Refuses old Lovable project ref
  const legacy = runBash([
    script,
    "--db-url",
    "postgresql://postgres:pw@db.YITYVTOLPCPBMXQNDDAN.supabase.co:5432/postgres",
    "--out-dir",
    "/tmp/eatae-backup-selftest",
    "--dry-run",
  ]);
  assert.notEqual(legacy.status, 0, "Must refuse old Lovable ref");
  assert.match(legacy.stderr.toLowerCase(), /refusing|yityvtolpcpbmxqnddan/);

  // Refuses --out-dir inside the git repository (relative, dot, and absolute)
  for (const badOutDir of [
    ".",
    "./tmp-backup-inside-repo",
    resolve(REPO_ROOT, "supabase/backups"),
  ]) {
    const inside = runBash([
      script,
      "--db-url",
      "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
      "--out-dir",
      badOutDir,
      "--dry-run",
    ]);
    assert.notEqual(inside.status, 0, `Must refuse inside-repo --out-dir: ${badOutDir}`);
    assert.match(inside.stderr.toLowerCase(), /outside the git repository/);
  }

  // Refuses remote --verify-restore-url
  const remoteVerify = runBash([
    script,
    "--db-url",
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
    "--out-dir",
    "/tmp/eatae-backup-selftest",
    "--verify-restore-url",
    "postgresql://postgres:pw@db.prodprojectref12345.supabase.co:5432/postgres",
    "--dry-run",
  ]);
  assert.notEqual(remoteVerify.status, 0, "Must refuse remote --verify-restore-url");
  assert.match(remoteVerify.stderr.toLowerCase(), /localhost|127\.0\.0\.1/);

  // Accepts safe --dry-run outside repo with local verify URL and redacts passwords
  const dumpPw = "Dump@Secret@Pass77";
  const okDry = runBash([
    script,
    "--db-url",
    `postgresql://postgres:${dumpPw}@db.prodprojectref12345.supabase.co:5432/postgres`,
    "--out-dir",
    "/tmp/eatae-backup-selftest",
    "--label",
    "pre-cutover",
    "--verify-restore-url",
    "postgresql://postgres:localpw@127.0.0.1:54322/eatae_restore_scratch",
    "--dry-run",
  ]);
  assert.equal(okDry.status, 0, okDry.stderr);
  assert.ok(okDry.stdout.includes("umask 077, mode 0600"), okDry.stdout);
  assert.ok(okDry.stdout.includes("pg_dump --format=custom --no-owner --no-privileges"), okDry.stdout);
  assert.ok(okDry.stdout.includes("pg_restore --list"), okDry.stdout);
  assert.ok(okDry.stdout.includes("pg_restore --schema=public --no-owner --no-privileges"), okDry.stdout);
  assert.ok(okDry.stdout.includes("[REDACTED]"), okDry.stdout);
  assert.ok(!okDry.stdout.includes(dumpPw), "Dump password leaked in stdout");
  assert.ok(!okDry.stderr.includes(dumpPw), "Dump password leaked in stderr");
  assert.ok(!okDry.stdout.includes("localpw"), "Verify restore password leaked in stdout");
});

await test("pause-checkout.sql and resume-checkout.sql enforce transactional idempotent route toggle without touching providers/prices", () => {
  const pauseSql = readFileSync(resolve(DB_SCRIPTS_DIR, "pause-checkout.sql"), "utf8");
  const resumeSql = readFileSync(resolve(DB_SCRIPTS_DIR, "resume-checkout.sql"), "utf8");

  assert.ok(pauseSql.includes("BEGIN;") && pauseSql.includes("COMMIT;"));
  assert.ok(pauseSql.includes("UPDATE public.payment_routes"));
  assert.ok(pauseSql.includes("enabled = false"));
  assert.ok(pauseSql.includes("P0002") && pauseSql.includes("no_payment_route_available"));
  assert.ok(!/UPDATE\s+public\.payment_providers/i.test(pauseSql));
  assert.ok(!/UPDATE\s+public\.catalog_prices/i.test(pauseSql));

  assert.ok(resumeSql.includes("BEGIN;") && resumeSql.includes("COMMIT;"));
  assert.ok(resumeSql.includes("UPDATE public.payment_routes"));
  assert.ok(resumeSql.includes("provider = 'paddle'"));
  assert.ok(resumeSql.includes("provider = 'stripe'"));
  assert.ok(resumeSql.includes("resolve_checkout_route"));
});

console.log(`\n=== Self-Test Summary: ${passed} passed, ${failed} failed ===`);
process.exit(failed === 0 ? 0 : 1);
