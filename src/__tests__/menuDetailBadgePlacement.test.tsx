// @vitest-environment jsdom
/**
 * ## Modification Guide
 * Verifies Menu Detail Sharing Badge placement inside `MenuOutput`'s `MENU_VIEW.meta` row:
 * - Strict DOM order: location -> formattedDate -> menu-view-sharing-badge -> menu-purchased-badge.
 * - Both Shared (Globe) and Private (Lock) states share identical classes (including `select-none`),
 *   and decorative icons (`Globe`, `Lock`, `BadgeCheck`) carry `aria-hidden="true"`.
 * - Hidden when `isOwner={false}` (guest view) or when `isShared` is omitted (unsaved menu on Home).
 * - `MenuView.tsx` no longer renders a standalone top-of-page sharing badge above `MenuSharingProvider`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import { formatDate } from "@/lib/localeFormat";
import { MENU_VIEW } from "@/components/layout/pageLayouts";
import type { GeneratedMenu, MenuInput } from "@/types/menu";

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: en, language: "en" as const }),
}));

vi.mock("@/hooks/useMenuOutputActions", () => ({
  useMenuOutputActions: () => ({
    isSaving: false,
    handleSaveMenu: vi.fn(),
    handleExportPDF: vi.fn(),
    handleViewRecipe: vi.fn(),
  }),
}));

vi.mock("@/components/MenuFeedback", () => ({
  useMenuFeedback: () => ({}),
}));

vi.mock("@/components/menu-output/MenuDishList", () => ({
  MenuDishList: () => null,
}));

vi.mock("@/components/menu-output/MenuActionsBar", () => ({
  MenuActionsBar: () => null,
}));

vi.mock("@/components/menu-output/MenuModalsStack", () => ({
  MenuModalsStack: () => null,
}));

import { MenuOutput } from "@/components/MenuOutput";

const sampleMenu: GeneratedMenu = {
  carteBlanche: {
    phrase: "Still Waters",
    phraseCn: "静水流深",
    symbol: "❖",
  },
  manifesto: ["A calm autumn dinner."],
  dishes: [],
  totalCost: 120,
} as unknown as GeneratedMenu;

const sampleInput: MenuInput = {
  location: "San Francisco",
  date: "2026-12-08",
  persons: 4,
  budget: 30,
  currency: "USD",
  language: "en",
  devices: [],
  specialIngredient: "",
};

function classTokens(el: Element | null): string[] {
  return (el?.getAttribute("class") ?? "").trim().split(/\s+/).filter(Boolean);
}

function findMetaRow(container: HTMLElement): HTMLElement {
  const expectedTokens = MENU_VIEW.meta.split(/\s+/).filter(Boolean);
  const divs = Array.from(container.querySelectorAll("div"));
  const metaRow = divs.find((div) => {
    const tokens = classTokens(div);
    return expectedTokens.every((token) => tokens.includes(token));
  });
  expect(metaRow).toBeDefined();
  return metaRow!;
}

describe("Menu detail sharing badge placement", () => {
  let container: HTMLDivElement;
  let root: Root;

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
    container.remove();
  });

  it("renders location, date, sharing badge, and purchased badge in strict DOM order inside MENU_VIEW.meta", async () => {
    await act(async () => {
      root.render(
        createElement(MenuOutput, {
          menu: sampleMenu,
          input: sampleInput,
          user: null,
          menuId: "menu-1",
          isOwner: true,
          isShared: true,
          purchased: true,
        })
      );
    });

    const metaRow = findMetaRow(container);
    const formattedDate = formatDate(sampleInput.date, "en");
    const spans = Array.from(metaRow.children) as HTMLElement[];

    const locationEl = spans.find((el) => el.textContent === sampleInput.location);
    const dateEl = spans.find((el) => el.textContent === formattedDate);
    const sharingBadge = metaRow.querySelector('[data-testid="menu-view-sharing-badge"]');
    const purchasedBadge = metaRow.querySelector('[data-testid="menu-purchased-badge"]');

    expect(locationEl).toBeDefined();
    expect(dateEl).toBeDefined();
    expect(sharingBadge).not.toBeNull();
    expect(purchasedBadge).not.toBeNull();

    expect(
      locationEl!.compareDocumentPosition(dateEl!) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      dateEl!.compareDocumentPosition(sharingBadge!) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      sharingBadge!.compareDocumentPosition(purchasedBadge!) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    expect(classTokens(purchasedBadge)).toContain("select-none");
    const badgeCheckIcon = purchasedBadge!.querySelector("svg");
    expect(badgeCheckIcon).not.toBeNull();
    expect(badgeCheckIcon?.getAttribute("aria-hidden")).toBe("true");
  });

  it("renders Shared (Globe) and Private (Lock) states with identical classes, select-none, and aria-hidden icons", async () => {
    await act(async () => {
      root.render(
        createElement(MenuOutput, {
          menu: sampleMenu,
          input: sampleInput,
          user: null,
          menuId: "menu-shared",
          isOwner: true,
          isShared: true,
          purchased: true,
        })
      );
    });

    const sharedBadge = container.querySelector('[data-testid="menu-view-sharing-badge"]');
    expect(sharedBadge).not.toBeNull();
    expect(sharedBadge?.getAttribute("data-sharing-state")).toBe("shared");
    expect(sharedBadge?.textContent?.trim()).toBe(en.shareMenu.statusShared);
    const sharedClassName = sharedBadge!.className;
    expect(classTokens(sharedBadge)).toContain("select-none");

    const globeIcon = sharedBadge!.querySelector("svg");
    expect(globeIcon).not.toBeNull();
    expect(classTokens(globeIcon)).toContain("lucide-globe");
    expect(globeIcon?.getAttribute("aria-hidden")).toBe("true");

    await act(async () => {
      root.render(
        createElement(MenuOutput, {
          menu: sampleMenu,
          input: sampleInput,
          user: null,
          menuId: "menu-private",
          isOwner: true,
          isShared: false,
          purchased: true,
        })
      );
    });

    const privateBadge = container.querySelector('[data-testid="menu-view-sharing-badge"]');
    expect(privateBadge).not.toBeNull();
    expect(privateBadge?.getAttribute("data-sharing-state")).toBe("private");
    expect(privateBadge?.textContent?.trim()).toBe(en.shareMenu.statusPrivate);
    expect(privateBadge!.className).toBe(sharedClassName);
    expect(classTokens(privateBadge)).toContain("select-none");

    const lockIcon = privateBadge!.querySelector("svg");
    expect(lockIcon).not.toBeNull();
    expect(classTokens(lockIcon)).toContain("lucide-lock");
    expect(lockIcon?.getAttribute("aria-hidden")).toBe("true");

    const purchasedBadge = container.querySelector('[data-testid="menu-purchased-badge"]');
    const badgeCheckIcon = purchasedBadge?.querySelector("svg");
    expect(badgeCheckIcon?.getAttribute("aria-hidden")).toBe("true");
  });

  it("hides sharing badge for guests when isOwner is false", async () => {
    await act(async () => {
      root.render(
        createElement(MenuOutput, {
          menu: sampleMenu,
          input: sampleInput,
          user: null,
          menuId: "menu-guest",
          isOwner: false,
          isShared: true,
          purchased: false,
        })
      );
    });

    expect(container.querySelector('[data-testid="menu-view-sharing-badge"]')).toBeNull();
  });

  it("hides sharing badge when isShared is omitted (e.g. unsaved generated menu on Home)", async () => {
    await act(async () => {
      root.render(
        createElement(MenuOutput, {
          menu: sampleMenu,
          input: sampleInput,
          user: null,
          isOwner: true,
          purchased: false,
        })
      );
    });

    expect(container.querySelector('[data-testid="menu-view-sharing-badge"]')).toBeNull();
  });

  it("MenuView.tsx no longer renders a standalone top-of-page sharing badge above MenuSharingProvider", () => {
    const source = readFileSync(resolve(process.cwd(), "src/pages/MenuView.tsx"), "utf8");
    expect(source).not.toContain('data-testid="menu-view-sharing-badge"');
    expect(source).not.toContain("pt-4 flex justify-center");
    expect(source).toContain("isShared={Boolean(menuRecord.is_shared)}");
  });
});
