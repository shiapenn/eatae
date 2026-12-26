/**
 * Security regression tests for `export-menu` (SEC-001, SEC-002, SEC-009) under Deno.
 */
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { sanitizeClientPageHtml } from "../../_shared/export/theme.ts";
import { buildCompletePdfDocument, PDF_DOCUMENT_CSP } from "../../_shared/export/templates.ts";
import { REJECT_REQUEST_PATTERNS } from "../../_shared/export/renderers.ts";
import {
  currentUtcWeekStartDate,
  handleExportMenu,
  type ExportMenuDeps,
  type ExportMenuRepository,
} from "../handler.ts";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const MENU_ID = "33333333-3333-4333-8333-333333333333";

function makeSettings(overrides: Record<string, unknown> = {}) {
  const entries: Record<string, unknown> = {
    "sharing.public_base_url": "https://eatae.xyz/",
    "offers.subscription.enabled": true,
    "offers.menu_pass.enabled": true,
    "limits.home_chef.weekly_pdfs": 10,
    "exports.menu_pdf.enabled": true,
    "exports.menu_pdf.audience": "user",
    "exports.menu_card.enabled": true,
    "exports.menu_card.audience": "admin",
    "exports.dish_pack.enabled": true,
    "exports.dish_pack.audience": "admin",
    "exports.menu_data.enabled": true,
    "exports.menu_data.audience": "admin",
    ...overrides,
  };
  return new Map(
    Object.entries(entries)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, { key, value, version: 1 }])
  );
}

function makeDeps(
  overrides: Partial<ExportMenuDeps> = {},
  settingsOverrides: Record<string, unknown> = {}
) {
  let renderCalls = 0;
  let storeCalls = 0;
  let fontCalls = 0;
  const repo: ExportMenuRepository = {
    menu: async () => ({ id: MENU_ID, ownerId: OWNER_ID, isShared: false, status: "saved" }),
    subscription: async () => ({
      tier: "home_chef",
      status: "active",
      currentPeriodEnd: "2099-01-01T00:00:00Z",
    }),
    purchase: async () => null,
    settings: async () => makeSettings(settingsOverrides),
  };

  const deps: ExportMenuDeps = {
    verifyViewer: async () => OWNER_ID,
    isAdmin: async () => false,
    repository: () => repo,
    loadWeeklyPdfUsage: async () => ({
      data: {
        weekly_pdfs: 0,
        week_start_date: currentUtcWeekStartDate(new Date("2026-12-26T10:00:00Z")),
      },
      error: null,
    }),
    loadSavedMenu: async () => ({
      data: {
        id: MENU_ID,
        user_id: OWNER_ID,
        menu_data: {
          carteBlanche: { phrase: "Test", symbol: "✦" },
          dishes: [{ name: "Dish", intro: "Intro", cost: 10 }],
          totalCost: 10,
        },
        input_data: {},
      },
      error: null,
    }),
    loadRecipes: async () => ({
      data: [{ dish_index: 0, recipe: { ingredients: ["Salt"], steps: ["Cook"] } }],
      error: null,
    }),
    fetchFontAsset: async () => {
      fontCalls += 1;
      return new Response(new TextEncoder().encode("wOF2fixture"), { status: 200 });
    },
    isRendererAvailable: () => true,
    renderPdf: async () => {
      renderCalls += 1;
      return {
        data: new TextEncoder().encode("%PDF-1.4 ok"),
        durationMs: 5,
        rendererName: "mock",
      };
    },
    storeAndSignPdf: async () => {
      storeCalls += 1;
      return "https://signed.example/export.pdf";
    },
    removeStoredPdf: async () => {},
    rpc: async (name) => {
      if (name === "check_rate_limit") {
        return { data: [{ allowed: true, current_count: 1 }], error: null };
      }
      return { data: [{ allowed: true, used: 1, quota: 10, tier: "home_chef" }], error: null };
    },
    now: () => new Date("2026-12-26T10:00:00Z"),
    ...overrides,
  };
  return { deps, counts: () => ({ renderCalls, storeCalls, fontCalls }) };
}

function postJson(body: unknown): Request {
  return new Request("https://eatae.xyz/functions/v1/export-menu", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer user-jwt" },
    body: JSON.stringify(body),
  });
}

Deno.test(
  "SEC-001: sanitizer blocks svg/onload, nested script, unquoted ws://, and CSP + reject patterns hold",
  () => {
    const out = sanitizeClientPageHtml(
      `<svg/onload=alert(1)></svg><<script>alert(2)</script><div style=background:url(ws://127.0.0.1)>ok</div>`
    );
    assert(out !== null);
    assert(!/onload|alert|<script|ws:/i.test(out));
    assert(out.includes("ok"));

    const nested = sanitizeClientPageHtml(`<scr<script>ipt>alert(2)</sc<script>ript>`);
    assert(nested !== null);
    assert(!/<script/i.test(nested));

    const unicodeShift = sanitizeClientPageHtml(
      `<div style="background-image: var(--${"\u0130".repeat(48)}, none), url(http://169.254.169.254/latest/meta-data/), url(data:image/png;base64,iVBORw0KGgo=)">ok</div>`
    );
    assertEquals(unicodeShift, "<div>ok</div>");

    const unicodeRaw = sanitizeClientPageHtml(
      `<script>${"\u0130".repeat(20)}</script><div style="color:red">hi</div>`
    );
    assertEquals(unicodeRaw, '<div style="color: red">hi</div>');

    const doc = buildCompletePdfDocument(["<div>ok</div>"], "Title");
    assert(
      doc.includes(`<meta http-equiv="Content-Security-Policy" content="${PDF_DOCUMENT_CSP}" />`)
    );

    const regexes = REJECT_REQUEST_PATTERNS.map((p) => new RegExp(p));
    assert(regexes.some((re) => re.test("ws://127.0.0.1:9222/devtools")));
    assert(regexes.some((re) => re.test("WS://127.0.0.1:9222/devtools")));
    assert(regexes.some((re) => re.test("wss://evil.example/ws")));
    assert(regexes.some((re) => re.test("file:///etc/passwd")));
    assert(regexes.some((re) => re.test("filesystem:http://127.0.0.1/t/x")));
    assert(regexes.some((re) => re.test("chrome://settings")));
    assert(regexes.some((re) => re.test("javascript:alert(1)")));
    assert(regexes.some((re) => re.test("DATA:text/html,<script>alert(1)</script>")));
    assert(regexes.some((re) => re.test("data:text/html,<script>alert(1)</script>")));
    assert(regexes.some((re) => re.test("data:image/jpeg;base64,/9j/4AAQ")));
    assert(!regexes.some((re) => re.test("data:font/woff2;base64,AA")));
    assert(!regexes.some((re) => re.test("data:image/png;base64,AA")));
  }
);

Deno.test(
  "SEC-002: rejects traversal, quote injection, and non-admin menu_data/json requests",
  async () => {
    for (const payload of [
      { menuId: MENU_ID, type: "../escape", format: "pdf" },
      { menuId: MENU_ID, type: "a/b", format: "pdf" },
      { menuId: MENU_ID, type: 'menu_pdf";x="1', format: "pdf" },
      { menuId: MENU_ID, type: "menu_pdf", format: "json" },
    ]) {
      const { deps, counts } = makeDeps();
      const res = await handleExportMenu(postJson(payload), deps);
      assertEquals(res.status, 400);
      assertEquals(counts().renderCalls, 0);
    }

    const nonAdmin = makeDeps({ isAdmin: async () => false });
    const denied = await handleExportMenu(
      postJson({ menuId: MENU_ID, type: "menu_data", format: "json" }),
      nonAdmin.deps
    );
    assertEquals(denied.status, 403);

    const missingCardPolicy = makeDeps(
      { isAdmin: async () => false },
      { "exports.menu_card.audience": undefined, "exports.dish_pack.audience": undefined }
    );
    assertEquals(
      (
        await handleExportMenu(
          postJson({ menuId: MENU_ID, type: "menu_card", format: "pdf" }),
          missingCardPolicy.deps
        )
      ).status,
      403
    );
    assertEquals(
      (
        await handleExportMenu(
          postJson({ menuId: MENU_ID, type: "dish_pack", format: "pdf" }),
          missingCardPolicy.deps
        )
      ).status,
      403
    );

    const admin = makeDeps({ isAdmin: async () => true });
    const allowed = await handleExportMenu(
      postJson({ menuId: MENU_ID, type: "menu_data", format: "json" }),
      admin.deps
    );
    assertEquals(allowed.status, 200);
    assertEquals(allowed.headers.get("Cache-Control"), "no-store");
  }
);

Deno.test(
  "SEC-009: quota-exhausted and rate-limited requests return 429 before fonts or rendering",
  async () => {
    const exhausted = makeDeps({
      loadWeeklyPdfUsage: async () => ({
        data: { weekly_pdfs: 10, week_start_date: "2026-12-21" },
        error: null,
      }),
    });
    const resQuota = await handleExportMenu(postJson({ menuId: MENU_ID }), exhausted.deps);
    assertEquals(resQuota.status, 429);
    assertEquals((await resQuota.json()).error, "quota_exceeded");
    assertEquals(exhausted.counts().fontCalls, 0);
    assertEquals(exhausted.counts().renderCalls, 0);
    assertEquals(exhausted.counts().storeCalls, 0);

    const limited = makeDeps({
      rpc: async (name) =>
        name === "check_rate_limit"
          ? { data: [{ allowed: false, current_count: 21 }], error: null }
          : { data: [{ allowed: true }], error: null },
    });
    const resLimit = await handleExportMenu(postJson({ menuId: MENU_ID }), limited.deps);
    assertEquals(resLimit.status, 429);
    assertEquals((await resLimit.json()).error, "rate_limit_exceeded");
    assertEquals(limited.counts().fontCalls, 0);
    assertEquals(limited.counts().renderCalls, 0);
    assertEquals(limited.counts().storeCalls, 0);
  }
);
