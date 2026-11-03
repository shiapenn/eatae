// @vitest-environment jsdom
/**
 * ## Modification Guide
 * Guards the Chinese-only freeze (Nov 2026): the zh fallback Proxy returned a new nested
 * object on every read, so hooks depending on `t.section` re-ran forever. Uses the real
 * provider and real locale files — never mock translations here.
 */
import { act, createElement, useCallback, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LanguageProvider, useLanguage, createFallbackProxy } from "@/i18n/LanguageContext";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

function leaves(value: unknown, path = ""): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value))
    return Object.fromEntries(
      Object.entries(value).flatMap(([k, c]) => Object.entries(leaves(c, `${path}.${k}`)))
    );
  return { [path]: value };
}
const placeholders = (s: string) => (s.match(/\{[a-zA-Z0-9_]+\}/g) ?? []).sort();

describe("zh resources match English shape", () => {
  const enLeaves = leaves(en);
  const zhLeaves = leaves(zh);
  it("same value type for every key (no string-vs-object swaps)", () => {
    const bad = Object.keys(enLeaves).filter(
      (k) => k in zhLeaves && Array.isArray(enLeaves[k]) !== Array.isArray(zhLeaves[k])
    );
    const typeBad = Object.keys(enLeaves).filter(
      (k) => k in zhLeaves && typeof enLeaves[k] !== typeof zhLeaves[k]
    );
    expect([...bad, ...typeBad]).toEqual([]);
  });
  it("zh uses only placeholders English knows, with balanced braces", () => {
    // Four upgrade copy keys intentionally phrase plan limits differently (owner review);
    // every token must still be one the loader can fill, or users would see raw braces.
    const known = new Set(
      Object.values(enLeaves).flatMap((v) => (typeof v === "string" ? placeholders(v) : []))
    );
    const bad = Object.entries(zhLeaves).filter(
      ([, v]) =>
        typeof v === "string" &&
        (placeholders(v).some((p) => !known.has(p)) ||
          (v.match(/\{/g) ?? []).length !== (v.match(/\}/g) ?? []).length)
    );
    expect(bad).toEqual([]);
  });
  it("no empty zh values", () => {
    expect(Object.entries(zhLeaves).filter(([, v]) => v === "" || v == null)).toEqual([]);
  });
});

describe("fallback proxy identity", () => {
  it("returns the same nested object on repeated reads", () => {
    const t = createFallbackProxy(zh as object, en as object) as typeof en;
    expect(t.billing.errors).toBe(t.billing.errors);
    expect(t.billing).toBe(t.billing);
    expect(t.common).toBe(t.common);
  });
});

let renders = 0;
function LoopProbe() {
  const { t, setLanguage, language } = useLanguage();
  // Mirrors useStripeSubscription: a callback depending on a translation section,
  // invoked by an effect that sets state.
  const errors = t.billing.errors as Record<string, string>;
  const [, setTick] = useState(0);
  const check = useCallback(() => setTick((n) => n + 1), [errors]);
  useEffect(() => {
    // Cap so a regression fails the assertion instead of hanging the runner.
    if (renders < 200) check();
  }, [check]);
  renders += 1;
  return createElement(
    "button",
    { onClick: () => setLanguage(language === "en" ? "zh" : "en") },
    language
  );
}

describe("language switch never loops renders", () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    renders = 0;
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  const settle = () => act(async () => new Promise((r) => setTimeout(r, 50)));
  it("en -> zh -> en -> zh settles with bounded renders and no stuck body state", async () => {
    localStorage.setItem("siteLang", "en");
    await act(async () =>
      root.render(createElement(LanguageProvider, { children: createElement(LoopProbe) }))
    );
    await settle();
    for (const expected of ["zh", "en", "zh"]) {
      renders = 0;
      await act(async () => container.querySelector("button")?.click());
      await settle();
      expect(container.querySelector("button")?.textContent).toBe(expected);
      expect(renders).toBeLessThan(20);
      expect(document.body.style.pointerEvents).toBe("");
      expect(document.body.hasAttribute("data-scroll-locked")).toBe(false);
    }
  });
});
