// @vitest-environment jsdom
/** ## Modification Guide: page reveal timing/cache authority; no hosted calls or snapshots. */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { usePageDataGate, type PageResource } from "@/hooks/usePageDataGate";
import { boundedPageRead, pageQueryOptions } from "@/lib/pageData";
import { quietPageRead } from "@/lib/pageData";
import { PageDataBoundary, PageCardError, PAGE_LAYOUTS } from "@/components/PageDataBoundary";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
const state = vi.hoisted(() => ({ language: "en" }));
vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: state.language === "zh" ? zh : en }),
}));

describe("one bounded page reveal", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let resources: PageResource[];
  let identity: string;
  let retry: () => void;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    root = createRoot(container);
    resources = [];
    identity = "owner-a";
    state.language = "en";
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  function Probe({ layout }: { layout: keyof typeof PAGE_LAYOUTS }) {
    const gate = usePageDataGate(identity, resources);
    retry = gate.retry;
    return createElement(PageDataBoundary, {
      pending: gate.pending,
      layout,
      children: createElement(
        "div",
        {},
        ...resources.map((r) =>
          createElement(
            "section",
            { key: r.id, "data-resource": r.id },
            gate.unavailable(r.id) ? createElement(PageCardError, { onRetry: gate.retry }) : r.id
          )
        )
      ),
    });
  }
  const render = async (layout: keyof typeof PAGE_LAYOUTS) => {
    await act(async () => root.render(createElement(Probe, { layout })));
  };
  for (const layout of Object.keys(PAGE_LAYOUTS) as Array<keyof typeof PAGE_LAYOUTS>)
    for (const language of ["en", "zh"])
      it(`${layout} ${language}: siblings reveal together in final order; background updates never reopen`, async () => {
        state.language = language;
        resources = PAGE_LAYOUTS[layout].map((id, i) => ({ id: `${id}-${i}`, pending: true }));
        await render(layout);
        expect(container.querySelectorAll("section")).toHaveLength(0);
        resources[0].pending = false;
        await render(layout);
        expect(container.querySelectorAll("section")).toHaveLength(0);
        resources = resources.map((r) => ({ ...r, pending: false }));
        await render(layout);
        const order = () =>
          Array.from(container.querySelectorAll("section")).map((el) =>
            el.getAttribute("data-resource")
          );
        expect(order()).toEqual(resources.map((r) => r.id));
        const initial = Array.from(container.querySelectorAll("section"));
        resources[0].pending = true;
        await render(layout);
        expect(container.querySelector("[data-page-skeleton]")).toBeNull();
        expect(Array.from(container.querySelectorAll("section"))).toEqual(initial);
        expect(order()).toEqual(resources.map((r) => r.id));
      });
  it("a slow secondary resource settles to its reserved retry slot at exactly 3 seconds", async () => {
    resources = [
      { id: "plan", pending: false },
      { id: "history", pending: true },
    ];
    await render("billing");
    await act(async () => vi.advanceTimersByTimeAsync(2999));
    expect(container.querySelector("section")).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(container.querySelector('[data-resource="plan"]')?.textContent).toBe("plan");
    expect(container.querySelector('[data-resource="history"] [data-page-error]')).not.toBeNull();
    const slot = container.querySelector('[data-resource="history"]');
    resources[1].pending = false;
    await render("billing");
    expect(container.querySelector('[data-resource="history"]')).toBe(slot);
    expect(container.querySelector('[data-resource="history"] [data-page-error]')).not.toBeNull();
    await act(async () => retry());
    expect(container.querySelector("[data-page-error]")).toBeNull();
  });
  it("returning to an earlier identity receives a fresh three-second budget", async () => {
    resources = [{ id: "profile", pending: true }];
    await render("settings");
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    identity = "owner-b";
    await render("settings");
    identity = "owner-a";
    await render("settings");
    expect(container.querySelector("[data-page-skeleton]")).not.toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(2999));
    expect(container.querySelector("[data-page-skeleton]")).not.toBeNull();
  });
  it("a failed sibling does not prevent successful siblings from appearing", async () => {
    resources = [
      { id: "profile", error: true },
      { id: "deletion", error: false },
    ];
    await render("settings");
    expect(container.querySelector('[data-resource="profile"] [data-page-error]')).not.toBeNull();
    expect(container.querySelector('[data-resource="deletion"]')?.textContent).toBe("deletion");
  });
  it("shared cache deduplicates parallel/prefetch reads and scopes them by owner", async () => {
    const client = new QueryClient();
    const read = vi.fn(async () => "display-data");
    await Promise.all([
      client.prefetchQuery(pageQueryOptions(["profile", "a"], read)),
      client.fetchQuery(pageQueryOptions(["profile", "a"], read)),
    ]);
    await client.fetchQuery(pageQueryOptions(["profile", "a"], read));
    expect(read).toHaveBeenCalledTimes(1);
    await client.fetchQuery(pageQueryOptions(["profile", "b"], read));
    expect(read).toHaveBeenCalledTimes(2);
    client.clear();
  });
  it("late transport results never populate a timed-out query", async () => {
    const client = new QueryClient();
    let resolve: ((value: string) => void) | undefined;
    const result = client
      .fetchQuery(
        pageQueryOptions(
          ["late"],
          () =>
            new Promise<string>((r) => {
              resolve = r;
            })
        )
      )
      .catch((e) => e.message);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await result).toBe("page_data_timeout");
    resolve?.("too-late");
    await Promise.resolve();
    expect(client.getQueryData(["late"])).toBeUndefined();
    client.clear();
  });
  it("bounded reads pass through promptly on success", async () => {
    expect(await boundedPageRead(async () => 42)).toBe(42);
  });
  it("quiet retry uses a short backoff and succeeds before surfacing an error", async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error("temporary")).mockResolvedValueOnce(42);
    const result = quietPageRead(read);
    await vi.advanceTimersByTimeAsync(249);
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toBe(42);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
