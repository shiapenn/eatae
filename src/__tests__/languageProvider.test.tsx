// @vitest-environment jsdom
/** ## Modification Guide: exercises the real provider and locale loader, not a mock context. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider, useLanguage } from "@/i18n/LanguageContext";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import * as loader from "@/i18n/loader";

function Probe() {
  const { language, t, setLanguage } = useLanguage();
  return createElement(
    "div",
    {},
    createElement("output", { "data-language": language }, t.account.backToEatae),
    createElement("button", { onClick: () => setLanguage("en") }, "en"),
    createElement("button", { onClick: () => setLanguage("zh") }, "zh")
  );
}
describe("real language provider", () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });
  const settle = async () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
  const mount = async () => {
    await act(async () =>
      root.render(createElement(LanguageProvider, { children: createElement(Probe) }))
    );
    await settle();
  };
  const switchTo = async (language: string) => {
    await act(async () =>
      Array.from(container.querySelectorAll("button"))
        .find((b) => b.textContent === language)
        ?.click()
    );
    await settle();
  };
  it("en to zh to en restores English translations, not just the language flag", async () => {
    localStorage.setItem("siteLang", "en");
    await mount();
    expect(container.querySelector("output")?.textContent).toBe(en.account.backToEatae);
    await switchTo("zh");
    expect(container.querySelector("output")?.textContent).toBe(zh.account.backToEatae);
    await switchTo("en");
    expect(container.querySelector("output")?.getAttribute("data-language")).toBe("en");
    expect(container.querySelector("output")?.textContent).toBe(en.account.backToEatae);
  });
  it("zh to en to zh survives remount with persisted choice", async () => {
    localStorage.setItem("siteLang", "zh");
    await mount();
    await switchTo("en");
    expect(container.querySelector("output")?.textContent).toBe(en.account.backToEatae);
    await switchTo("zh");
    expect(localStorage.getItem("siteLang")).toBe("zh");
    await act(async () => root.unmount());
    root = createRoot(container);
    await mount();
    expect(container.querySelector("output")?.textContent).toBe(zh.account.backToEatae);
  });
  it("late Chinese loading cannot overwrite a newer English request", async () => {
    localStorage.setItem("siteLang", "en");
    await mount();
    let resolveChinese: ((value: typeof en) => void) | undefined;
    const pending = new Promise<typeof en>((resolve) => {
      resolveChinese = resolve;
    });
    const original = loader.loadTranslations;
    vi.spyOn(loader, "loadTranslations").mockImplementation((language) =>
      language === "zh" ? pending : original(language)
    );
    await switchTo("zh");
    expect(container.querySelector("output")?.textContent).toBe(en.account.backToEatae);
    await switchTo("en");
    await act(async () => resolveChinese?.(zh as unknown as typeof en));
    await settle();
    expect(container.querySelector("output")?.getAttribute("data-language")).toBe("en");
    expect(container.querySelector("output")?.textContent).toBe(en.account.backToEatae);
  });
});
