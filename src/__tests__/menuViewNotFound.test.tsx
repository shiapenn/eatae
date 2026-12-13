// @vitest-environment jsdom
/** ## Modification Guide: MenuView 404 not-found empty state presentation, copy, and no-retry/no-reference behavior. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import MenuView from "@/pages/MenuView";

const mocks = vi.hoisted(() => ({
  language: "en" as "en" | "zh",
  navigate: vi.fn(),
  invoke: vi.fn(),
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mocks.navigate };
});
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: null, loading: false }),
}));
vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: mocks.language === "zh" ? zh : en, language: mocks.language }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: mocks.invoke } },
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/AuthModal", () => ({ AuthModal: () => null }));
vi.mock("@/components/MenuOutput", () => ({
  MenuOutput: () => createElement("div", { "data-menu-loaded": "true" }),
}));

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

describe("MenuView 404 not-found page", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
    mocks.language = "en";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  const renderNotFound = async (menuId = "missing-menu-id") => {
    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: [`/menu/${menuId}`] },
          createElement(
            Routes,
            {},
            createElement(Route, { path: "/menu/:menuId", element: createElement(MenuView) })
          )
        )
      )
    );
  };

  for (const [language, copy] of [
    ["en", en],
    ["zh", zh],
  ] as const) {
    for (const width of [390, 1280]) {
      it(`centers the not-found EmptyState and shows ambiguous copy (${language}, ${width}px)`, async () => {
        const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        try {
          Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
          mocks.language = language;
          mocks.invoke.mockResolvedValue(make404Response());

          await renderNotFound();

          const empty = container.querySelector("[data-empty-state]");
          expect(empty).not.toBeNull();
          expect(empty?.className).toContain("text-center");
          expect(empty?.className).toContain("items-center");
          expect(empty?.className).toContain("mx-auto");
          expect(empty?.className).not.toContain("text-left");

          expect(empty?.textContent).toContain(copy.menuView.notFound);
          expect(empty?.textContent).toContain(copy.menuView.notFoundDescription);
          expect(container.querySelector("[data-page-error]")).toBeNull();
          expect(container.textContent).not.toMatch(/\bL-[A-F0-9]{8}\b/);
          expect(mocks.invoke).toHaveBeenCalledTimes(1);

          const button = empty?.querySelector("button");
          expect(button).not.toBeNull();
          expect(button?.textContent?.trim()).toBe(copy.menuView.createNew);
          await act(async () => button?.click());
          expect(mocks.navigate).toHaveBeenCalledWith("/", { state: { startInput: true } });
        } finally {
          consoleSpy.mockRestore();
        }
      });
    }
  }

  it("locale copy states the menu may be private, deleted, or the link wrong without revealing which", () => {
    expect(en.menuView.notFoundDescription).toMatch(/private/i);
    expect(en.menuView.notFoundDescription).toMatch(/deleted/i);
    expect(en.menuView.notFoundDescription).toMatch(/link.*wrong|wrong.*link/i);

    expect(zh.menuView.notFoundDescription).toContain("私密");
    expect(zh.menuView.notFoundDescription).toContain("删除");
    expect(zh.menuView.notFoundDescription).toContain("链接");
  });

  it("does not retry a 404 or emit an L- reference even after retry delay elapses", async () => {
    vi.useFakeTimers();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.invoke.mockResolvedValue(make404Response());

      await renderNotFound();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });

      expect(mocks.invoke).toHaveBeenCalledTimes(1);
      expect(container.querySelector("[data-page-error]")).toBeNull();
      expect(container.querySelector("[data-empty-state]")).not.toBeNull();
      expect(container.textContent).not.toMatch(/\bL-[A-F0-9]{8}\b/);
      expect(consoleSpy).toHaveBeenCalledWith(
        "Menu load failed",
        expect.objectContaining({ status: 404, kind: "not_found", reference: null })
      );
    } finally {
      consoleSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});
