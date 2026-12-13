// @vitest-environment jsdom
/**
 * ## Modification Guide
 * Verifies UI audit compliance for ShareMenuPopover and MenuView:
 * 1. Action buttons rely on Button's canonical transition-control (no transition-colors).
 * 2. Action buttons rely on Button's accessible disabled styles (no disabled:opacity-50).
 * 3. Action button icons inherit currentColor (no hardcoded text-charcoal) and decorative icons are aria-hidden.
 * 4. PopoverContent allows Radix auto-focus on open (does not suppress onOpenAutoFocus).
 * 5. Action buttons wrap cleanly inside w-72 (whitespace-normal, text-left, h-auto, min-h-10).
 * 6. MenuView not-found primary CTA uses size="lg" (h-12 >= 44px touch target) and sharing badge icons are aria-hidden.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import type { GeneratedMenu, MenuInput } from "@/types/menu";

const mocks = vi.hoisted(() => ({
  user: { id: "owner-1" } as { id: string } | null,
  invoke: vi.fn(),
  rpc: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mocks.navigate };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...args: unknown[]) => mocks.rpc(...args),
    functions: { invoke: (...args: unknown[]) => mocks.invoke(...args) },
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: () => Promise.resolve({ data: { value: "https://eatae.app" }, error: null }),
      };
      return chain;
    },
  },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.user, loading: false }),
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: en, language: "en" as const }),
}));

vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/AuthModal", () => ({ AuthModal: () => null }));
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
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => createElement("div", null, children),
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => children,
  TooltipContent: () => null,
}));

import { ShareMenuPopover } from "@/components/ShareMenuPopover";
import MenuView from "@/pages/MenuView";

const sampleMenu: GeneratedMenu = {
  carteBlanche: {
    phrase: "Still Waters",
    phraseCn: "静水流深",
    symbol: "❖",
  },
  manifesto: ["A calm autumn dinner."],
  dishes: [
    {
      name: "Braised Short Rib",
      nameCn: "红烧牛小排",
      description: "Tender beef",
      descriptionCn: "鲜嫩牛肉",
      course: "main",
      estimatedCost: 40,
      prepTime: "30m",
      cookTime: "2h",
      difficulty: "medium",
      ingredients: [],
      instructions: [],
      chefsTips: "",
    },
  ],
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

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  });
}

function make404Response() {
  return {
    data: null,
    error: {
      context: new Response(JSON.stringify({ error: "not_found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      }),
    },
  };
}

describe("UI Audit Compliance", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
    mocks.user = { id: "owner-1" };
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  async function renderAndOpenSharePopover(isShared = true) {
    await act(async () => {
      root.render(
        createElement(ShareMenuPopover, {
          menu: sampleMenu,
          input: sampleInput,
          menuId: "menu-audit-1",
          isShared,
          isOwner: true,
        })
      );
    });
    const trigger = container.querySelector(
      `button[aria-label="${en.shareMenu.shareMenu}"]`
    ) as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    await act(async () => {
      trigger.focus();
      trigger.click();
    });
    await flush();

    const popover = document.body.querySelector("[data-radix-popper-content-wrapper]");
    expect(popover).not.toBeNull();
    return { trigger, popover: popover as HTMLElement };
  }

  it("ShareMenuPopover action buttons omit transition-colors and disabled:opacity-50 and support clean wrapping", async () => {
    const { popover } = await renderAndOpenSharePopover(true);
    const actionButtons = Array.from(popover.querySelectorAll("button"));
    expect(actionButtons.length).toBe(3);

    for (const button of actionButtons) {
      const classes = button.className.split(/\s+/);
      expect(classes).not.toContain("transition-colors");
      expect(classes).not.toContain("disabled:opacity-50");
      expect(classes).toContain("transition-control");
      expect(classes).toContain("whitespace-normal");
      expect(classes).toContain("text-left");
      expect(classes).toContain("h-auto");
      expect(classes).toContain("min-h-10");
    }
  });

  it("ShareMenuPopover button icons inherit currentColor (no hardcoded text-charcoal) and decorative icons are aria-hidden", async () => {
    const { popover } = await renderAndOpenSharePopover(true);
    const actionButtons = Array.from(popover.querySelectorAll("button"));
    expect(actionButtons.length).toBe(3);

    for (const button of actionButtons) {
      const svg = button.querySelector("svg");
      expect(svg).not.toBeNull();
      const svgClasses = (svg?.getAttribute("class") ?? "").split(/\s+/);
      expect(svgClasses).not.toContain("text-charcoal");
      expect(svg?.getAttribute("aria-hidden")).toBe("true");
    }

    const statusBadgeIcon = popover.querySelector('[data-testid="share-popover-status"] svg');
    expect(statusBadgeIcon?.getAttribute("aria-hidden")).toBe("true");
  });

  it("ShareMenuPopover does not suppress onOpenAutoFocus so focus enters the popover on open", async () => {
    const { trigger, popover } = await renderAndOpenSharePopover(false);
    expect(document.activeElement).not.toBe(trigger);
    expect(popover.contains(document.activeElement)).toBe(true);
  });

  it("MenuView not-found primary CTA uses size='lg' (h-12 >= 44px touch target, not h-9)", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.user = null;
      mocks.invoke.mockResolvedValue(make404Response());

      await act(async () => {
        root.render(
          createElement(
            MemoryRouter,
            { initialEntries: ["/menu/missing-menu-id"] },
            createElement(
              Routes,
              {},
              createElement(Route, { path: "/menu/:menuId", element: createElement(MenuView) })
            )
          )
        );
      });
      await flush();

      const empty = container.querySelector("[data-empty-state]");
      const button = empty?.querySelector("button");
      expect(button).not.toBeNull();
      const classes = (button?.className ?? "").split(/\s+/);
      expect(classes).toContain("h-12");
      expect(classes).not.toContain("h-9");
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("MenuView owner sharing badge marks decorative icon as aria-hidden", async () => {
    mocks.invoke.mockResolvedValue({
      data: {
        menu: {
          id: "menu-view-audit-1",
          menu_data: sampleMenu,
          input_data: sampleInput,
          currency: "USD",
          diners: 4,
          language: "en",
          is_shared: true,
          status: "saved",
          carte_blanche_phrase: "Still Waters",
          location: "San Francisco",
          dining_date: "2026-12-08",
          is_owner: true,
        },
        content: { mode: "full", dishes: [] },
        access: { reason: "owner" },
      },
      error: null,
    });

    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ["/menu/menu-view-audit-1"] },
          createElement(
            Routes,
            {},
            createElement(Route, { path: "/menu/:menuId", element: createElement(MenuView) })
          )
        )
      );
    });
    await flush();

    const badgeIcon = container.querySelector('[data-testid="menu-view-sharing-badge"] svg');
    expect(badgeIcon).not.toBeNull();
    expect(badgeIcon?.getAttribute("aria-hidden")).toBe("true");
  });
});
