// @vitest-environment jsdom
/** ## Modification Guide: fixture registries (one and two versions) drive the real LegalPage dropdown, ?version and language switch. */
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { LanguageProvider } from "@/i18n/LanguageContext";
import LegalPage from "@/pages/LegalPage";
import { buildLegalVersions, type LegalBody } from "@/content/legal/registry";
import { loadTranslations } from "@/i18n/loader";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/LanguageDropdown", async () => {
  const { useLanguage } = await import("@/i18n/LanguageContext");
  return {
    LanguageDropdown: () => {
      const { setLanguage } = useLanguage();
      return createElement(
        "div",
        {},
        createElement("button", { "data-lang": "en", onClick: () => setLanguage("en") }, "EN"),
        createElement("button", { "data-lang": "zh", onClick: () => setLanguage("zh") }, "ZH")
      );
    },
  };
});

const body = (title: string, text: string): { default: LegalBody } => ({
  default: { title, markdown: `## 1. Section\n\n${text}` },
});
const single = buildLegalVersions({
  "./versions/terms/2026-10-31.en.json": body("Terms", "Initial English"),
  "./versions/terms/2026-10-31.zh.json": body("条款", "初始中文"),
});
const double = buildLegalVersions({
  "./versions/terms/2026-10-31.en.json": body("Terms", "Initial English"),
  "./versions/terms/2026-10-31.zh.json": body("条款", "初始中文"),
  "./versions/terms/2027-03-01.en.json": body("Terms", "Second English"),
  "./versions/terms/2027-03-01.zh.json": body("条款", "第二版中文"),
});

describe("legal version dropdown with fixture registries", () => {
  let root: Root, container: HTMLDivElement;
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    localStorage.clear();
    localStorage.setItem("siteLang", "en");
    Element.prototype.scrollIntoView ??= () => {};
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.releasePointerCapture ??= () => {};
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });
  const settle = () => act(async () => new Promise((r) => setTimeout(r, 40)));
  const Probe = () => createElement("output", { "data-testid": "search" }, useLocation().search);
  const mount = async (registry: typeof single, path = "/legal/terms") => {
    await loadTranslations(localStorage.getItem("siteLang") === "zh" ? "zh" : "en");
    await act(async () =>
      root.render(
        createElement(LanguageProvider, {
          children: createElement(
            MemoryRouter,
            { initialEntries: [path] },
            createElement(
              Routes,
              {},
              createElement(Route, {
                path: "/legal/:type",
                element: createElement(
                  Fragment,
                  {},
                  createElement(LegalPage, { registry }),
                  createElement(Probe)
                ),
              })
            )
          ),
        })
      )
    );
    await settle();
  };
  const trigger = () => {
    const element = container.querySelector<HTMLButtonElement>('[role="combobox"]');
    if (!element) throw new Error("Missing legal version selector");
    return element;
  };
  const search = () => container.querySelector('[data-testid="search"]')?.textContent;
  const article = () => {
    const element = container.querySelector("article");
    if (!element) throw new Error("Missing legal article");
    return element.textContent ?? "";
  };
  const openOptions = async () => {
    await act(async () => {
      trigger().focus();
      trigger().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await settle();
    return Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));
  };
  const choose = async (option: HTMLElement) => {
    await act(async () => {
      option.focus();
      option.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await settle();
  };
  const switchLanguage = async (lang: "en" | "zh") => {
    await loadTranslations(lang);
    const control = container.querySelector<HTMLElement>(`[data-lang="${lang}"]`);
    if (!control) throw new Error("Missing language control");
    await act(async () => control.click());
    await settle();
  };

  it("single version: one Latest option, ignores unknown ?version, survives language switch", async () => {
    await mount(single, "/legal/terms?version=1999-01-01");
    expect(article()).toContain("Initial English");
    expect(trigger().textContent).toContain("October 31, 2026 (Latest)");
    const options = await openOptions();
    expect(options.map((o) => o.textContent)).toEqual(["October 31, 2026 (Latest)"]);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await switchLanguage("zh");
    expect(article()).toContain("初始中文");
    expect(trigger().textContent).toBe("2026年10月31日 (最新)");
    expect(article()).not.toContain("Latest");
  });

  it("two versions: newest is Latest, dropdown sets ?version, language switch keeps the selection", async () => {
    await mount(double);
    expect(article()).toContain("Second English");
    expect(article()).toContain("Last Updated: March 1, 2027");
    let options = await openOptions();
    expect(options.map((o) => o.textContent)).toEqual([
      "March 1, 2027 (Latest)",
      "October 31, 2026",
    ]);
    await choose(options[1]);
    expect(search()).toBe("?version=2026-10-31");
    expect(article()).toContain("Initial English");
    expect(article()).toContain("Effective Date: October 31, 2026");
    await switchLanguage("zh");
    expect(search()).toBe("?version=2026-10-31");
    expect(article()).toContain("初始中文");
    expect(article()).toContain("2026年10月31日");
    await switchLanguage("en");
    expect(article()).toContain("Initial English");
    options = await openOptions();
    await choose(options[0]);
    expect(search()).toBe("");
    expect(article()).toContain("Second English");
  });

  it("two versions: deep link ?version selects the older release directly", async () => {
    localStorage.setItem("siteLang", "zh");
    await mount(double, "/legal/terms?version=2026-10-31");
    expect(article()).toContain("初始中文");
    expect(article()).not.toContain("第二版中文");
  });
});
