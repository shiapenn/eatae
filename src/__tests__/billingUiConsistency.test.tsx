// @vitest-environment jsdom
/** ## Modification Guide: guard for the Billing/Purchased Menus/checkout-return/cancellation UI.
 * Add a component to GUARDED_FILES (and its locale section to GUARDED_SECTIONS) when it joins
 * this surface. Rules: colors only through design tokens, text only through the locale files,
 * limits/prices only from plan data (USAGE_LIMITS / TIER_CONFIGS). No network. */
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import { USAGE_LIMITS } from "@/config/usageLimits";
import { getTierConfig, PLAN_PRICE_CURRENCY } from "@/types/subscription";
import { fillCopy, formatDate, formatMoney } from "@/lib/localeFormat";
import CheckoutReturn from "@/pages/CheckoutReturn";

export const GUARDED_FILES = [
  "src/components/PageDataBoundary.tsx",
  "src/components/ui/alert.tsx",
  "src/pages/AccountBilling.tsx",
  "src/pages/AccountPurchasedMenus.tsx",
  "src/pages/CheckoutReturn.tsx",
  "src/pages/PaddleCheckout.tsx",
  "src/pages/Pricing.tsx",
  "src/components/pricing/CancellationModal.tsx",
  "src/components/pricing/RefundRequestNote.tsx",
  "src/components/menu/PurchaseReceiptLink.tsx",
  "src/components/menu/DeleteMenuDialog.tsx",
  "src/components/menu/PermanentDeleteMenuDialog.tsx",
  "src/components/account/AccountLayout.tsx",
  "src/lib/checkoutReturn.ts",
  "src/lib/purchasedMenus.ts",
  "src/lib/subscriptionRefunds.ts",
  "src/components/pricing/SubscriptionRefundCard.tsx",
  "src/hooks/useSubscriptionRefunds.ts",
  "src/hooks/useEndNoticeDismissal.ts",
  "src/lib/subscriptionEndNotice.ts",
  "src/lib/billingError.ts",
];
const GUARDED_SECTIONS = ["billing", "cancellation", "checkoutReturn", "purchasedMenus"] as const;

const PALETTE =
  "slate|gray|zinc|neutral|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const COLOR_RULES: Array<[string, RegExp]> = [
  ["raw hex color", /#[0-9a-fA-F]{3,8}\b/],
  ["raw rgb/hsl color", /\b(?:rgba?|hsla?)\s*\(/],
  [
    "inline style color",
    /style=\{\{[^}]*\b(?:color|background|backgroundColor|borderColor|fill|stroke)\b/,
  ],
  [
    "arbitrary Tailwind color",
    /\b(?:bg|text|border|ring|outline|fill|stroke|from|via|to|divide|shadow|decoration|accent|caret|placeholder)-\[(?:#|rgb|hsl|var\(|color:)/,
  ],
  [
    "raw palette class",
    new RegExp(
      `\\b(?:bg|text|border|ring|from|via|to|fill|stroke)-(?:white|black|(?:${PALETTE})-\\d{2,3})\\b`
    ),
  ],
];
const LIMIT_RULES: Array<[string, RegExp]> = [
  ["hardcoded generation limit", /\b\d+\s*(?:menu\s+)?generations?\b/i],
  ["hardcoded PDF limit", /\b\d+\s*(?:clean\s+)?PDF(?:s| exports?)?\b/i],
  ["hardcoded weekly limit (ZH)", /每周\s*\d+/],
  ["hardcoded price", /\$\s?\d/],
];
const TEXT_RULES: Array<[string, RegExp]> = [
  ["inline language ternary", /\bisZh\s*\?/],
  ["English fallback literal", /\|\|\s*["'`][A-Z][a-z]+ [A-Za-z]/],
  ["Chinese literal in source", /[\u4e00-\u9fff]/],
];

export function sourceViolations(source: string): string[] {
  return [...COLOR_RULES, ...LIMIT_RULES, ...TEXT_RULES]
    .filter(([, rule]) => rule.test(source))
    .map(([name]) => name);
}
function strings(value: unknown, path: string): Array<[string, string]> {
  if (typeof value === "string") return [[path, value]];
  return value && typeof value === "object"
    ? Object.entries(value).flatMap(([key, child]) => strings(child, `${path}.${key}`))
    : [];
}

/** Pricing page, plan cards, change-plan and upgrade pop-ups: same rules. */
export const PRICING_FILES = [
  "src/components/pricing/PaywallModal.tsx",
  "src/components/pricing/PricingSection.tsx",
  "src/components/pricing/PricingCard.tsx",
  "src/components/pricing/CheckoutCard.tsx",
  "src/components/pricing/ChangePlanModal.tsx",
  "src/components/pricing/UpgradeModal.tsx",
  "src/config/planOptions.ts",
];
const PRICING_SECTIONS = [
  "pricing",
  "changePlan",
  "upgradeTriggers",
  "paywallOffer",
  "menuPassOffer",
] as const;

describe("Pricing UI guard: plan numbers come only from plan data", () => {
  for (const file of PRICING_FILES)
    it(`${file} has no raw colors, inline text or hardcoded limits`, () => {
      expect(sourceViolations(readFileSync(file, "utf8"))).toEqual([]);
    });

  it("pricing/upgrade locale sections hold no limit numbers or prices (EN and ZH)", () => {
    for (const [name, bundle] of [
      ["en", en],
      ["zh", zh],
    ] as const)
      for (const section of PRICING_SECTIONS)
        for (const [path, text] of strings(bundle[section], `${name}.${section}`))
          for (const [rule, pattern] of LIMIT_RULES)
            expect(pattern.test(text), `${path}: ${rule}: ${text}`).toBe(false);
  });

  it("the loader fills plan placeholders from USAGE_LIMITS and TIER_CONFIGS", async () => {
    const { applyPlanCopy } = await import("@/i18n/planCopy");
    const filled = applyPlanCopy(en, "en");
    const home = getTierConfig("home_chef");
    expect(filled.pricing.features.homeChefMenusPerWeek).toBe(
      `${USAGE_LIMITS.home_chef.weeklyMenuLimit} menu generations/week`
    );
    expect(filled.pricing.features.proHostCleanPdfs).toBe(
      `${USAGE_LIMITS.pro_host.weeklyPdfLimit} clean PDF exports/week`
    );
    expect(filled.changePlan.tipsFreeToHomeChefMonthly).toContain(
      formatMoney(home.monthlyPrice, PLAN_PRICE_CURRENCY, "en")
    );
    expect(filled.changePlan.tipsProHostToHomeChefMonthly).toContain("{date}");
    const zhFilled = applyPlanCopy(zh, "zh");
    expect(zhFilled.upgradeTriggers.menuLimit.description).toContain(
      String(USAGE_LIMITS.free.weeklyMenuLimit)
    );
    const leftovers = strings(filled, "en").filter(([, text]) =>
      /\{(?:free|homeChef|proHost)[A-Za-z]*\}/.test(text)
    );
    expect(leftovers).toEqual([]);
  });
});

/** Sign-in / Create Account email step: same color and text rules. */
export const AUTH_FILES = [
  "src/components/AuthModal.tsx",
  "src/components/auth/AuthEmailNotice.tsx",
  "src/components/auth/PasswordStepForm.tsx",
  "src/components/auth/CheckEmailView.tsx",
  "src/hooks/useAuthForm.ts",
  "src/lib/emailStatus.ts",
];

describe("Auth email step guard: tokens and locale text only", () => {
  for (const file of AUTH_FILES)
    it(`${file} has no raw colors or inline text`, () => {
      expect(sourceViolations(readFileSync(file, "utf8"))).toEqual([]);
    });

  it("every email-step notice is translated (EN and ZH) and uses the shared Alert", () => {
    expect(Object.keys(zh.auth.notices).sort()).toEqual(Object.keys(en.auth.notices).sort());
    for (const text of [...Object.values(en.auth.notices), ...Object.values(zh.auth.notices)])
      expect(text.trim().length).toBeGreaterThan(0);
    const notice = readFileSync("src/components/auth/AuthEmailNotice.tsx", "utf8");
    expect(notice).toContain('from "@/components/ui/alert"');
    expect(notice).not.toMatch(/variant="destructive"/);
  });
});

describe("Billing UI guard: tokens, locale text and plan data only", () => {
  for (const file of GUARDED_FILES)
    it(`${file} has no raw colors, inline text or hardcoded limits`, () => {
      expect(sourceViolations(readFileSync(file, "utf8"))).toEqual([]);
    });

  it("guarded locale sections hold no limit numbers or prices (EN and ZH)", () => {
    for (const [name, bundle] of [
      ["en", en],
      ["zh", zh],
    ] as const)
      for (const section of GUARDED_SECTIONS)
        for (const [path, text] of strings(bundle[section], `${name}.${section}`))
          for (const [rule, pattern] of LIMIT_RULES)
            expect(pattern.test(text), `${path}: ${rule}: ${text}`).toBe(false);
  });

  it("EN and ZH have identical key parity across all pricing and billing locale sections and no Stripe wording", () => {
    for (const section of [...GUARDED_SECTIONS, ...PRICING_SECTIONS]) {
      const enPaths = strings(en[section], section)
        .map(([p]) => p)
        .sort();
      const zhPaths = strings(zh[section], section)
        .map(([p]) => p)
        .sort();
      expect(zhPaths, `locale key parity in ${section}`).toEqual(enPaths);
      for (const [path, text] of [
        ...strings(en[section], `en.${section}`),
        ...strings(zh[section], `zh.${section}`),
      ]) {
        expect(text.trim().length, `${path} must be non-empty`).toBeGreaterThan(0);
        expect(/stripe/i.test(text), `${path} must not mention Stripe: ${text}`).toBe(false);
      }
    }
    const billingSrc = readFileSync("src/pages/AccountBilling.tsx", "utf8");
    expect(billingSrc).not.toContain("stripe_portal_active");
    expect(billingSrc).toContain("billing_portal_active");
  });

  it("every rule catches its violation", () => {
    for (const sample of [
      'className="text-[#111]"',
      "color: rgb(0,0,0)",
      "style={{ color: 'red' }}",
      'className="bg-[hsl(var(--x))]"',
      'className="bg-white"',
      'className="text-gray-500"',
      "20 generations/week",
      "10 clean PDFs/week",
      "每周 20 次",
      "$7.99/month",
      'isZh ? "a" : "b"',
      '|| "Cancel Anyway"',
      "取消订阅",
    ])
      expect(sourceViolations(sample), sample).not.toEqual([]);
    expect(sourceViolations('className="bg-charcoal text-ivory border-stone/20"')).toEqual([]);
  });
});

const mocks = vi.hoisted(() => ({
  language: "en" as "en" | "zh",
  invoke: vi.fn(),
  // Stable identity, like the real auth hook (a new object per render re-runs the verifier).
  user: { id: "owner" },
}));
vi.mock("@/i18n/LanguageContext", async () => {
  const enJson = (await import("@/i18n/locales/en.json")).default;
  const zhJson = (await import("@/i18n/locales/zh.json")).default;
  return {
    useLanguage: () => ({ t: mocks.language === "zh" ? zhJson : enJson, language: mocks.language }),
  };
});
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: mocks.user, loading: false }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: mocks.invoke } },
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));

describe("rendered copy comes from locale + plan data", () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  const END = "2099-12-01T12:00:00Z";
  for (const language of ["en", "zh"] as const)
    for (const tier of ["home_chef", "pro_host"] as const)
      it(`cancellation dialog (${language}, ${tier}, annual)`, async () => {
        mocks.language = language;
        const t = language === "zh" ? zh : en;
        const { CancellationModal } = await import("@/components/pricing/CancellationModal");
        await act(async () =>
          root.render(
            createElement(
              MemoryRouter,
              {},
              createElement(CancellationModal, {
                open: true,
                onOpenChange: () => {},
                subscription: {
                  tier,
                  billingCycle: "annual",
                  status: "active",
                  currentPeriodEnd: END,
                } as never,
                refund: null,
                refundStatus: "ready",
                onConfirmCancel: async () => {},
              })
            )
          )
        );
        const text = document.body.textContent ?? "";
        const tierName = tier === "pro_host" ? t.pricing.tiers.proHost : t.pricing.tiers.homeChef;
        expect(text).toContain(fillCopy(t.cancellation.dialogTitle, { tier: tierName }));
        expect(text).toContain(formatDate(END, language, "long")!);
        expect(text).toContain(String(USAGE_LIMITS[tier].weeklyMenuLimit));
        expect(text).not.toMatch(/\{\w+\}/);
        expect(text).not.toContain("$25");
        if (language === "zh") expect(text).not.toMatch(/Cancel|You'll keep/);
      });

  const renderReturn = async () => {
    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          {
            initialEntries: [
              "/checkout/return?payment_id=00000000-0000-4000-8000-000000000001&menu_id=menu-1",
            ],
          },
          createElement(
            Routes,
            {},
            createElement(Route, {
              path: "/checkout/return",
              element: createElement(CheckoutReturn),
            })
          )
        )
      )
    );
  };
  for (const language of ["en", "zh"] as const) {
    const t = language === "zh" ? zh : en;
    it(`checkout return failed state (${language})`, async () => {
      mocks.language = language;
      mocks.invoke.mockResolvedValue({ data: null, error: { message: "boom" } });
      await renderReturn();
      await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
      const text = container.textContent ?? "";
      expect(text).toContain(t.checkoutReturn.failedTitle);
      expect(text).toContain(t.checkoutReturn.verifyFailed);
      expect(text).toContain(t.checkoutReturn.retryVerification);
      expect(text).not.toMatch(/\{\w+\}/);
    });
    it(`checkout verification 429 (${language}) is localized and stops polling`, async () => {
      mocks.language = language;
      mocks.invoke.mockResolvedValue({
        data: null,
        error: {
          message: "Edge Function returned a non-2xx status code",
          context: new Response(
            JSON.stringify({
              code: "rate_limit_exceeded",
              error: "rate_limit_exceeded",
              reference: "ABC1234567",
            }),
            { status: 429 }
          ),
        },
      });
      await renderReturn();
      await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
      expect(container.textContent).toContain(t.billing.errors.rate_limit_exceeded);
      expect(container.textContent).toContain("ABC1234567");
      expect(container.textContent).not.toContain("non-2xx");
      expect(mocks.invoke).toHaveBeenCalledTimes(1);
    });
    it(`checkout return processing state after 30 s (${language})`, async () => {
      vi.useFakeTimers();
      mocks.language = language;
      mocks.invoke.mockResolvedValue({ data: { status: "unpaid" }, error: null });
      await renderReturn();
      for (let i = 0; i < 16; i++) await act(async () => vi.advanceTimersByTimeAsync(2000));
      const text = container.textContent ?? "";
      expect(text).toContain(t.checkoutReturn.processingTitle);
      expect(text).toContain(t.checkoutReturn.checkAgain);
      expect(text).not.toMatch(/\{\w+\}/);
    });
    it(`checkout success buttons use the shared black primary (${language})`, async () => {
      mocks.language = language;
      mocks.invoke.mockResolvedValue({
        data: { status: "paid", unlocked: true, purchaseType: "menu_pass", purchaseId: "p1" },
        error: null,
      });
      await renderReturn();
      await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
      const primary = Array.from(container.querySelectorAll("button")).find((b) =>
        b.textContent?.includes(t.checkoutReturn.viewFullMenu)
      );
      expect(primary?.className).toContain("bg-hero");
      expect(container.textContent).toContain(t.checkoutReturn.menuPassBadge);
      expect(container.textContent).toContain(t.checkoutReturn.merchantOfRecord);
      expect(container.textContent).toContain("Paddle.com");
    });
    it(`pricing card renders plus-tax disclosure on paid tiers and omits it on Free (${language})`, async () => {
      mocks.language = language;
      const { PricingCard } = await import("@/components/pricing/PricingCard");
      await act(async () =>
        root.render(
          createElement(
            MemoryRouter,
            {},
            createElement(
              "div",
              {},
              createElement(PricingCard, {
                tier: getTierConfig("free"),
                isAnnual: true,
                onSelect: () => {},
              }),
              createElement(PricingCard, {
                tier: getTierConfig("home_chef"),
                isAnnual: true,
                onSelect: () => {},
              })
            )
          )
        )
      );
      const cards = Array.from(container.children[0]?.children ?? []);
      expect(cards[0]?.textContent ?? "").not.toContain(t.pricing.plusTaxShort);
      expect(cards[1]?.textContent ?? "").toContain(t.pricing.plusTaxShort);
    });
  }
});
