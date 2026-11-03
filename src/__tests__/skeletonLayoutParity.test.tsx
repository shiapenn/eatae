// @vitest-environment jsdom
/** Skeletons must share their loaded page's container, grid columns and heading alignment.
 * Both sides read src/components/layout/pageLayouts.ts; this fails when either side drifts. */
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import { ADMIN, LIBRARY, MENU_VIEW } from "@/components/layout/pageLayouts";
import {
  AdminTableSkeleton,
  AdminToolkitSkeleton,
  MenuDetailSkeleton,
  MenuGridSkeleton,
} from "@/components/skeletons/LayoutSkeletons";

vi.mock("@/i18n/LanguageContext", () => ({ useLanguage: () => ({ t: en, language: "en" }) }));

async function render(node: React.ReactElement) {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  await act(async () => createRoot(host).render(node));
  return host;
}
const read = (f: string) => readFileSync(f, "utf8");
const cls = (el: Element | null) => el?.getAttribute("class") ?? "";

describe("menu detail skeleton parity", () => {
  it("renders the menu view's section, container, centred header, manifesto and dish list", async () => {
    const host = await render(createElement(MenuDetailSkeleton));
    const root = host.querySelector('[data-page-skeleton="menu"]');
    expect(cls(root)).toBe(MENU_VIEW.section);
    expect(cls(root?.firstElementChild ?? null)).toBe(MENU_VIEW.container);
    expect(cls(host.querySelector('[data-skeleton-slot="header"]'))).toBe(MENU_VIEW.header);
    expect(MENU_VIEW.header).toContain("text-center");
    expect(cls(host.querySelector('[data-skeleton-slot="meta"]'))).toBe(MENU_VIEW.meta);
    expect(cls(host.querySelector('[data-skeleton-slot="manifesto"]'))).toBe(
      MENU_VIEW.manifestoWrap
    );
    expect(cls(host.querySelector('[data-skeleton-slot="dishes"]'))).toBe(MENU_VIEW.dishList);
    // unboxed: no account-style bordered cards inside the menu skeleton
    expect(host.querySelector(".rounded-lg.border")).toBeNull();
  });
  it("loaded menu view uses the same constants, not literal copies", () => {
    const output = read("src/components/MenuOutput.tsx");
    for (const key of ["section", "container", "header", "meta", "manifestoWrap", "manifesto"])
      expect(output, key).toContain(`MENU_VIEW.${key}`);
    expect(read("src/components/menu-output/MenuDishList.tsx")).toContain("MENU_VIEW.dishList");
    const view = read("src/pages/MenuView.tsx");
    expect(view.match(/MENU_VIEW\.page/g)?.length).toBe(2);
    expect(view).toContain("<MenuDetailSkeleton");
    expect(output).not.toContain(MENU_VIEW.section);
  });
});

describe("menu library skeleton parity", () => {
  it("uses the library grid columns and card surface", async () => {
    const host = await render(createElement(MenuGridSkeleton));
    const root = host.querySelector('[data-page-skeleton="library"]');
    expect(cls(root)).toBe(LIBRARY.grid);
    const cards = host.querySelectorAll('[data-skeleton-slot="card"]');
    expect(cards.length).toBeGreaterThan(0);
    cards.forEach((c) => expect(cls(c)).toBe(LIBRARY.card));
  });
  it("loaded library uses the same grid and card constants", () => {
    const lib = read("src/pages/MenuLibrary.tsx");
    expect(lib).toContain("className={LIBRARY.grid}");
    expect(lib).toContain("LIBRARY.card");
    expect(read("src/components/PageDataBoundary.tsx")).toMatch(
      /layout === "library"\) return <MenuGridSkeleton/
    );
  });
});

describe("admin skeleton parity", () => {
  it("toolkit and table skeletons use the admin layout constants", async () => {
    const a = await render(createElement(AdminToolkitSkeleton));
    expect(cls(a.querySelector('[data-page-skeleton="admin-toolkit"]'))).toBe(ADMIN.stack);
    expect(cls(a.querySelector('[data-page-skeleton="admin-toolkit"] > div'))).toBe(
      ADMIN.statsGrid
    );
    const b = await render(createElement(AdminTableSkeleton, { rows: 2, columns: 3 }));
    expect(cls(b.querySelector('[data-page-skeleton="admin-table"]'))).toBe(ADMIN.table);
    expect(b.querySelectorAll('[data-page-skeleton="admin-table"] > div')).toHaveLength(3);
  });
  it("the six admin toolkit pages no longer render a page-level spinner", () => {
    for (const page of [
      "Purchases",
      "Options",
      "Monetization",
      "MenuFeedbackReview",
      "MenuDishReview",
      "Exports",
    ]) {
      const text = read(`src/pages/admin/toolkits/${page}.tsx`);
      expect(text, page).toContain("<AdminToolkitSkeleton />");
      expect(text, page).not.toMatch(/return <Loader2/);
    }
    expect(read("src/pages/admin/toolkits/MenuFeedbackReview.tsx")).toContain(
      "<AdminTableSkeleton />"
    );
  });
});
