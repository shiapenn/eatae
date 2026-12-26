import { afterEach, describe, expect, it, vi } from "vitest";
import { sanitizeClientPageHtml } from "../../supabase/functions/_shared/export/theme.ts";
import {
  buildCompletePdfDocument,
  FONT_READY_SCRIPT,
  FONT_READY_SCRIPT_SHA256,
  PDF_DOCUMENT_CSP,
} from "../../supabase/functions/_shared/export/templates.ts";
import {
  BrowserlessRenderer,
  CloudflareBrowserRenderer,
  REJECT_REQUEST_PATTERNS,
  UnifiedPdfRenderer,
} from "../../supabase/functions/_shared/export/renderers.ts";
import {
  currentUtcWeekStartDate,
  handleExportMenu,
  parseExportTypeAndFormat,
  sanitizeContentDispositionFilename,
  type ExportMenuDeps,
  type ExportMenuRepository,
} from "../../supabase/functions/export-menu/handler.ts";
import { checkExportSecurity } from "../../scripts/checkExportSecurity.ts";
import { buildMenuHtml } from "@/lib/pdf/menuTemplate";
import { STANDARD_TEMPLATES } from "@/lib/pdf/templates";
import { getDynamicSizing } from "@/lib/pdf/renderSpec";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const MENU_ID = "33333333-3333-4333-8333-333333333333";

function makeSettings(overrides: Record<string, unknown> = {}) {
  const defaults: Record<string, unknown> = {
    "sharing.public_base_url": "https://eatae.xyz/",
    "offers.subscription.enabled": true,
    "offers.menu_pass.enabled": true,
    "limits.free.weekly_pdfs": 0,
    "limits.home_chef.weekly_pdfs": 10,
    "limits.pro_host.weekly_pdfs": 20,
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
    Object.entries(defaults)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, { key, value, version: 1 }])
  );
}

function makeHarness(
  depOverrides: Partial<ExportMenuDeps> = {},
  repoOverrides: Partial<ExportMenuRepository> = {},
  settingsOverrides: Record<string, unknown> = {}
) {
  const counts = {
    menuLoads: 0,
    recipeLoads: 0,
    fontFetches: 0,
    renders: 0,
    stores: 0,
    charges: 0,
    rateLimits: 0,
  };

  const repo: ExportMenuRepository = {
    menu: async () => ({ id: MENU_ID, ownerId: OWNER_ID, isShared: false, status: "saved" }),
    subscription: async () => ({
      tier: "home_chef",
      status: "active",
      currentPeriodEnd: "2099-01-01T00:00:00Z",
    }),
    purchase: async () => null,
    settings: async () => makeSettings(settingsOverrides),
    ...repoOverrides,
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
    loadSavedMenu: async () => {
      counts.menuLoads += 1;
      return {
        data: {
          id: MENU_ID,
          user_id: OWNER_ID,
          menu_data: {
            carteBlanche: { phrase: "Winter Feast", symbol: "✦" },
            manifesto: ["Warmth"],
            dishes: [{ name: "Braised Short Rib", intro: "Rich reduction", cost: 28 }],
            totalCost: 28,
          },
          input_data: {},
        },
        error: null,
      };
    },
    loadRecipes: async () => {
      counts.recipeLoads += 1;
      return {
        data: [
          {
            dish_index: 0,
            recipe: { ingredients: ["Short rib 500g"], steps: ["Braise slowly"], tips: "Skim fat" },
          },
        ],
        error: null,
      };
    },
    fetchFontAsset: async () => {
      counts.fontFetches += 1;
      return new Response(new TextEncoder().encode("wOF2fixture"), {
        status: 200,
        headers: { "Content-Type": "font/woff2" },
      });
    },
    isRendererAvailable: () => true,
    renderPdf: async () => {
      counts.renders += 1;
      return {
        data: new TextEncoder().encode("%PDF-1.4 mock"),
        durationMs: 12,
        rendererName: "mock",
      };
    },
    storeAndSignPdf: async () => {
      counts.stores += 1;
      return "https://signed.example/export.pdf";
    },
    removeStoredPdf: async () => {},
    rpc: async (name) => {
      if (name === "check_rate_limit") {
        counts.rateLimits += 1;
        return { data: [{ allowed: true, current_count: 1 }], error: null };
      }
      counts.charges += 1;
      return { data: [{ allowed: true, used: 1, quota: 10, tier: "home_chef" }], error: null };
    },
    now: () => new Date("2026-12-26T10:00:00Z"),
    ...depOverrides,
  };

  return { deps, counts };
}

function postExport(body: unknown): Request {
  return new Request("https://eatae.xyz/functions/v1/export-menu", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer user-jwt" },
    body: JSON.stringify(body),
  });
}

describe("SEC-001: allowlist client card HTML sanitizer", () => {
  it("blocks slash-separated SVG event handlers like <svg/onload=...>", () => {
    const out = sanitizeClientPageHtml(
      `<div><svg/onload=alert(1)><path d="M0,0 L10,10"/></svg><svg/onload="fetch('ws://evil')"/onmouseover=alert(2)></svg></div>`
    );
    expect(out).not.toBeNull();
    expect(out).not.toMatch(/onload|onmouseover|alert|fetch|ws:/i);
    expect(out).toContain("<svg>");
    expect(out).toContain('<path d="M0,0 L10,10" />');
  });

  it("blocks nested/reconstructed script tags like <scr<script>ipt>alert(1)</sc<script>ript>", () => {
    const reconstructed = sanitizeClientPageHtml(`<scr<script>ipt>alert(1)</sc<script>ript>`);
    expect(reconstructed).not.toBeNull();
    expect(reconstructed).not.toMatch(/<script/i);

    const viaIframe = sanitizeClientPageHtml(
      `<scr<iframe src=x>ipt>alert(1)</sc<iframe src=x>ript>`
    );
    expect(viaIframe).not.toBeNull();
    expect(viaIframe).not.toMatch(/<script|<iframe/i);

    const doubled = sanitizeClientPageHtml(`<<script>alert(1)</script>`);
    expect(doubled).not.toBeNull();
    expect(doubled).not.toMatch(/<script|alert/i);
  });

  it("blocks unclosed and paired <style>, <foreignObject>, and non-allowlisted tags", () => {
    const unclosedStyle = sanitizeClientPageHtml(
      `<div>ok</div><style>body{background:url(ws://evil.example/leak)}`
    );
    expect(unclosedStyle).toBe("<div>ok</div>");

    const svgInjection = sanitizeClientPageHtml(
      `<svg><foreignObject><script>alert(1)</script><img src=x onerror=alert(2)></foreignObject><use href="https://evil.example/a.svg#x"/><image href="ws://evil.example/img"/><a xlink:href="javascript:alert(3)">x</a></svg>`
    );
    expect(svgInjection).not.toBeNull();
    expect(svgInjection).not.toMatch(
      /foreignObject|script|onerror|evil|ws:|javascript:|xlink|href/i
    );
  });

  it("blocks unquoted attributes, entity-encoded CSS url(), CSS escapes, and non-PNG data URIs", () => {
    const payloads = [
      `<div style=background:url(ws://127.0.0.1:9222/devtools)>a</div>`,
      `<div style="background:&#117;rl(https://evil.example/a.png)">b</div>`,
      `<div style="background:\\75rl(https://evil.example/a.png)">c</div>`,
      `<div style="background-image:url('data:text/html,<script>alert(1)</script>')">d</div>`,
      `<div style="background-image:url('data:image/svg+xml;base64,PHN2Zz4=')">e</div>`,
      `<div style="background-image:url('data:image/jpeg;base64,/9j/4AAQ')">j</div>`,
      `<div style="background-image:url('data:image/webp;base64,UklGRg==')">w</div>`,
      `<img src=x onerror=alert(1)><a href=javascript:alert(1)>f</a><iframe src=file:///etc/passwd></iframe>`,
    ];
    for (const payload of payloads) {
      const out = sanitizeClientPageHtml(payload);
      expect(out).not.toBeNull();
      expect(out).not.toMatch(
        /ws:\/\/|https:\/\/evil|file:\/\/|javascript:|onerror|alert|data:text\/html|svg\+xml|image\/jpeg|image\/webp|<iframe|<img|<a\b/i
      );
    }
  });

  it("blocks Unicode toLowerCase() index-shift bypasses (Turkish İ) in CSS url() and raw elements", () => {
    const evilUrls = [
      "http://169.254.169.254/latest/meta-data/",
      "https://evil.example/exfil",
      "ws://127.0.0.1:9222/devtools",
      "wss://evil.example/ws",
      "file:///etc/passwd",
      "data:image/svg+xml;base64,PHN2Zz4=",
      "filesystem:http://127.0.0.1/t/x",
      "chrome://settings",
      "data:text/html,abc",
    ];
    for (const evil of evilUrls) {
      const shiftPrefix = "\u0130".repeat(evil.length + 12);
      const html = `<div style="background-image: var(--${shiftPrefix}, none), url(${evil}), url(data:image/png;base64,iVBORw0KGgo=)">ok</div>`;
      const out = sanitizeClientPageHtml(html);
      expect(out, `failed to block ${evil}`).toBe("<div>ok</div>");
    }

    const rawWithTurkishI = `<script>${"\u0130".repeat(20)}</script><div style="color:red">hi</div>`;
    expect(sanitizeClientPageHtml(rawWithTurkishI)).toBe('<div style="color: red">hi</div>');
  });

  it("prevents stray closing tags from breaking out of the wrapper container", () => {
    const out = sanitizeClientPageHtml(`</div></div><p>Safe</p></div>`);
    expect(out).toBe("<p>Safe</p>");
  });

  it("preserves legitimate buildMenuHtml output (patterns, PNG textures, dishes) across standard templates", () => {
    const menu = {
      carteBlanche: { phrase: "Autumn Table", phraseCn: "秋日餐桌", symbol: "✦" },
      manifesto: ["Seasonal warmth"],
      dishes: [
        { name: "Roasted Squash", nameCn: "烤南瓜", cost: 18, intro: "Brown butter and sage" },
        { name: "Seared Scallop", nameCn: "香煎扇贝", cost: 34, intro: "Citrus beurre blanc" },
      ],
      totalCost: 52,
    };
    for (const tpl of STANDARD_TEMPLATES) {
      const raw = buildMenuHtml({
        menu,
        input: {
          location: "Berlin",
          date: "2026-11-01",
          currency: "€",
          persons: 2,
          language: "en",
        },
        template: tpl,
        sizing: getDynamicSizing(menu.dishes.length, true),
        i18n: {
          carteBlancheLabel: "Carte Blanche",
          totalPerPerson: "Total per person",
          footerGenerated: "Generated by Eatae",
        },
      });
      const out = sanitizeClientPageHtml(raw);
      expect(out).not.toBeNull();
      expect(out).toContain("Autumn Table");
      expect(out).toContain("Roasted Squash");
      expect(out).toContain("Seared Scallop");
      if (tpl.patternId && tpl.patternId !== "none") {
        expect(out).toContain("<svg");
        expect(out).toContain("<pattern");
      }
      if (tpl.textureId && tpl.textureId !== "none") {
        expect(out).toContain("data:image/png;base64,");
      }
    }
  });
});

describe("SEC-001: PDF document CSP and renderer request rejection", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("embeds a strict CSP meta tag matching the exact SHA-256 of the static font-ready script", async () => {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(FONT_READY_SCRIPT)
    );
    const base64 = Buffer.from(digest).toString("base64");
    expect(base64).toBe(FONT_READY_SCRIPT_SHA256);

    const html = buildCompletePdfDocument(["<div>Menu</div>"], "Test", {
      pageBackground: "url(https://evil.example/bg.png)",
    });
    expect(html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="${PDF_DOCUMENT_CSP}" />`
    );
    expect(PDF_DOCUMENT_CSP).toContain("default-src 'none'");
    expect(PDF_DOCUMENT_CSP).toContain(`script-src 'sha256-${base64}'`);
    expect(PDF_DOCUMENT_CSP).toContain("connect-src 'none'");
    expect(PDF_DOCUMENT_CSP).toContain("frame-src 'none'");
    expect(PDF_DOCUMENT_CSP).toContain("object-src 'none'");
    expect(PDF_DOCUMENT_CSP).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(html).not.toContain("evil.example");
  });

  it("enforces strict request allowlist in both renderers (blocking non-allowlisted schemes and uppercase bypasses)", async () => {
    const regexes = REJECT_REQUEST_PATTERNS.map((p) => new RegExp(p));
    const blocked = [
      "http://127.0.0.1/",
      "HTTP://169.254.169.254/latest/meta-data/",
      "https://evil.example/a",
      "ws://127.0.0.1:9222/devtools",
      "WS://127.0.0.1:9222/devtools",
      "wss://evil.example/ws",
      "file:///etc/passwd",
      "ftp://evil.example/x",
      "blob:null/abc",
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
    for (const url of blocked) {
      expect(
        regexes.some((re) => re.test(url)),
        `expected blocked: ${url}`
      ).toBe(true);
    }
    expect(regexes.some((re) => re.test("data:font/woff2;base64,AA"))).toBe(false);
    expect(regexes.some((re) => re.test("data:image/png;base64,AA"))).toBe(false);

    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)));
        return new Response(new TextEncoder().encode("%PDF-1.4 ok"), { status: 200 });
      })
    );

    const cf = new CloudflareBrowserRenderer("acct", "tok");
    const bl = new BrowserlessRenderer("key", "https://bl.example");
    await cf.render("<html></html>");
    await bl.render("<html></html>");

    expect(bodies).toHaveLength(2);
    expect(bodies[0].rejectRequestPattern).toEqual([...REJECT_REQUEST_PATTERNS]);
    expect(bodies[1].rejectRequestPattern).toEqual([...REJECT_REQUEST_PATTERNS]);
  });
});

describe("SEC-002: export-menu type/format allowlist, filename sanitization, and menu_data authorization", () => {
  it("rejects path traversal, slashes, quote injection, and mismatched type/format with 400", async () => {
    const invalidPayloads = [
      { menuId: MENU_ID, type: "../other-user/x", format: "pdf" },
      { menuId: MENU_ID, type: "nested/path", format: "pdf" },
      { menuId: MENU_ID, type: 'menu_pdf"; filename="evil.exe', format: "pdf" },
      { menuId: MENU_ID, type: "menu_pdf", format: "../evil" },
      { menuId: MENU_ID, type: "menu_pdf", format: 'pdf"; filename="x.html' },
      { menuId: MENU_ID, type: "menu_pdf", format: "json" },
      { menuId: MENU_ID, type: "menu_data", format: "pdf" },
      { menuId: MENU_ID, format: "json" },
      { menuId: MENU_ID, type: "", format: "pdf" },
    ];

    for (const payload of invalidPayloads) {
      const { deps, counts } = makeHarness();
      const res = await handleExportMenu(postExport(payload), deps);
      expect(res.status, `payload: ${JSON.stringify(payload)}`).toBe(400);
      expect(counts.menuLoads).toBe(0);
      expect(counts.renders).toBe(0);
      expect(counts.stores).toBe(0);
    }

    expect(parseExportTypeAndFormat(undefined, undefined)).toEqual({
      type: "menu_pdf",
      format: "pdf",
    });
    expect(parseExportTypeAndFormat("menu_data", undefined)).toEqual({
      type: "menu_data",
      format: "json",
    });
  });

  it("sanitizes Content-Disposition filenames against quote, CRLF, and path injection", () => {
    const safe = sanitizeContentDispositionFilename('../foo"; filename="evil\r\n.exe');
    expect(safe).not.toMatch(/["';/\r\n]/);
    expect(safe).not.toContain("..");
  });

  it("rejects non-admin menu_data/json requests with 403 even for paid subscribers", async () => {
    const { deps, counts } = makeHarness({ isAdmin: async () => false });
    const res = await handleExportMenu(
      postExport({ menuId: MENU_ID, type: "menu_data", format: "json" }),
      deps
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("admin_required");
    expect(counts.menuLoads).toBe(0);
    expect(counts.recipeLoads).toBe(0);
    expect(counts.renders).toBe(0);
  });

  it("rejects menu_data when exports.menu_data.enabled is false or missing (fail-closed)", async () => {
    const disabled = makeHarness(
      { isAdmin: async () => true },
      {},
      { "exports.menu_data.enabled": false }
    );
    const resDisabled = await handleExportMenu(
      postExport({ menuId: MENU_ID, type: "menu_data", format: "json" }),
      disabled.deps
    );
    expect(resDisabled.status).toBe(403);
    expect((await resDisabled.json()).error).toBe("export_type_disabled");

    const missing = makeHarness(
      { isAdmin: async () => true },
      {},
      { "exports.menu_data.enabled": undefined }
    );
    const resMissing = await handleExportMenu(
      postExport({ menuId: MENU_ID, type: "menu_data", format: "json" }),
      missing.deps
    );
    expect(resMissing.status).toBe(403);
  });

  it("fails closed for menu_card, dish_pack, and menu_pdf when enabled/audience settings are missing", async () => {
    for (const type of ["menu_card", "dish_pack", "menu_pdf"] as const) {
      const missingAudience = makeHarness(
        { isAdmin: async () => false },
        {},
        { [`exports.${type}.audience`]: undefined }
      );
      const resNoAudience = await handleExportMenu(
        postExport({ menuId: MENU_ID, type, format: "pdf" }),
        missingAudience.deps
      );
      expect(resNoAudience.status, `${type} missing audience`).toBe(403);
      expect((await resNoAudience.json()).error).toBe("export_type_disabled");
      expect(missingAudience.counts.renders).toBe(0);

      const missingEnabled = makeHarness(
        { isAdmin: async () => true },
        {},
        { [`exports.${type}.enabled`]: undefined }
      );
      const resNoEnabled = await handleExportMenu(
        postExport({ menuId: MENU_ID, type, format: "pdf" }),
        missingEnabled.deps
      );
      expect(resNoEnabled.status, `${type} missing enabled`).toBe(403);
      expect((await resNoEnabled.json()).error).toBe("export_type_disabled");
      expect(missingEnabled.counts.renders).toBe(0);
    }
  });

  it("allows authorized admin menu_data JSON export with Cache-Control: no-store and safe Content-Disposition", async () => {
    const { deps, counts } = makeHarness({ isAdmin: async () => true });
    const res = await handleExportMenu(
      postExport({ menuId: MENU_ID, type: "menu_data", format: "json" }),
      deps
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Content-Disposition")).toBe(
      `attachment; filename="eatae-${MENU_ID.slice(0, 8)}-menu_data.json"`
    );
    const body = await res.json();
    expect(body.menuId).toBe(MENU_ID);
    expect(counts.renders).toBe(0);
  });
});

describe("SEC-009: pre-render quota, rate-limit enforcement, and concurrent pacing", () => {
  it("returns 429 quota_exceeded BEFORE fetching fonts, rendering, or storing when weekly quota is exhausted", async () => {
    const { deps, counts } = makeHarness({
      loadWeeklyPdfUsage: async () => ({
        data: { weekly_pdfs: 10, week_start_date: "2026-12-21" }, // Saturday 2026-12-26 -> Monday 2026-12-21
        error: null,
      }),
    });
    const res = await handleExportMenu(
      postExport({ menuId: MENU_ID, type: "menu_pdf", format: "pdf" }),
      deps
    );
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toBe("quota_exceeded");
    expect(body.used).toBe(10);
    expect(body.quota).toBe(10);
    expect(counts.fontFetches).toBe(0);
    expect(counts.renders).toBe(0);
    expect(counts.stores).toBe(0);
    expect(counts.charges).toBe(0);
  });

  it("does not block when usage_counters row belongs to a previous UTC week", async () => {
    const { deps, counts } = makeHarness({
      loadWeeklyPdfUsage: async () => ({
        data: { weekly_pdfs: 10, week_start_date: "2026-12-14" },
        error: null,
      }),
    });
    const res = await handleExportMenu(
      postExport({ menuId: MENU_ID, type: "menu_pdf", format: "pdf" }),
      deps
    );
    expect(res.status).toBe(200);
    expect(counts.renders).toBe(1);
    expect(counts.stores).toBe(1);
    expect(counts.charges).toBe(1);
  });

  it("treats usage lookup failure as 503 service failure rather than false 429 paywall", async () => {
    const { deps, counts } = makeHarness({
      loadWeeklyPdfUsage: async () => ({ data: null, error: new Error("db timeout") }),
    });
    const res = await handleExportMenu(
      postExport({ menuId: MENU_ID, type: "menu_pdf", format: "pdf" }),
      deps
    );
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("export_unavailable");
    expect(counts.renders).toBe(0);
  });

  it("returns 429 rate_limit_exceeded with Retry-After BEFORE loading menu, fonts, or rendering", async () => {
    const { deps, counts } = makeHarness({
      rpc: async (name) => {
        if (name === "check_rate_limit") {
          return { data: [{ allowed: false, current_count: 21 }], error: null };
        }
        return { data: [{ allowed: true }], error: null };
      },
    });
    const res = await handleExportMenu(
      postExport({ menuId: MENU_ID, type: "menu_pdf", format: "pdf" }),
      deps
    );
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe("rate_limit_exceeded");
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(counts.menuLoads).toBe(0);
    expect(counts.fontFetches).toBe(0);
    expect(counts.renders).toBe(0);
    expect(counts.stores).toBe(0);
    expect(counts.charges).toBe(0);
  });

  it("fails closed with 503 if loadWeeklyPdfUsage dependency is missing at runtime", async () => {
    const { deps, counts } = makeHarness({
      loadWeeklyPdfUsage: undefined as unknown as ExportMenuDeps["loadWeeklyPdfUsage"],
    });
    const res = await handleExportMenu(
      postExport({ menuId: MENU_ID, type: "menu_pdf", format: "pdf" }),
      deps
    );
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("export_unavailable");
    expect(counts.renders).toBe(0);
  });

  it("paces 3+ concurrent UnifiedPdfRenderer.render() calls by at least 500ms each", async () => {
    const timestamps: number[] = [];
    const primary = {
      name: "mock",
      available: () => true,
      render: async () => {
        timestamps.push(Date.now());
        return {
          data: new TextEncoder().encode("%PDF-1.4"),
          mimeType: "application/pdf",
          durationMs: 1,
          rendererName: "mock",
        };
      },
    };
    const unified = new UnifiedPdfRenderer(primary, {
      name: "fb",
      available: () => false,
      render: async () => {
        throw new Error("unused");
      },
    });
    await Promise.all([
      unified.render("<html>1</html>"),
      unified.render("<html>2</html>"),
      unified.render("<html>3</html>"),
    ]);
    expect(timestamps).toHaveLength(3);
    expect(timestamps[1] - timestamps[0]).toBeGreaterThanOrEqual(450);
    expect(timestamps[2] - timestamps[1]).toBeGreaterThanOrEqual(450);
  });

  it("passes the export security CI guard cleanly", () => {
    expect(checkExportSecurity()).toEqual([]);
  });
});
