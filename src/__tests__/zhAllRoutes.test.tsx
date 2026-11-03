// @vitest-environment jsdom
/**
 * ## Modification Guide: renders the real App on every non-admin route in Chinese (real zh.json
 * through the real LanguageProvider), signed out and signed in. Service boundaries are a
 * read-only chainable fixture returning empty data. Fails on any console.error, any error
 * boundary fallback / thrown render, or more than MAX_COMMITS React commits in the first second
 * (effect-loop detector: the Chinese freeze committed thousands of times). Add new routes to ROUTES.
 */
import { act, createElement, Profiler } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ signedIn: false }));
const MAX_COMMITS = 60;
const ROUTES = [
  "/",
  "/pricing",
  "/support",
  "/legal/terms",
  "/legal/privacy",
  "/legal/cookie",
  "/legal/ai-disclaimer",
  "/legal/refund",
  "/checkout/return",
  "/menu",
  "/menu/00000000-0000-4000-8000-000000000001",
  "/account/settings",
  "/account/billing",
  "/account/purchased-menus",
  "/no-such-page",
];

vi.mock("@/integrations/supabase/client", () => {
  const result = { data: [], error: null, count: 0 };
  const chain: unknown = new Proxy(function () {}, {
    get: (_t, key) =>
      key === "then"
        ? (resolve: (v: unknown) => void) => Promise.resolve(result).then(resolve)
        : chain,
    apply: () => chain,
  });
  const menuFixture = () => ({
    menu: {
      id: "00000000-0000-4000-8000-000000000001",
      menu_data: {
        carteBlanche: { phrase: "霜降小宴", symbol: "Leaf" },
        manifesto: [],
        dishes: [{ course: "Main", name: "香煎鸭胸", cost: 12, intro: "黑莓酱汁" }],
        totalCost: 12,
      },
      input_data: { diners: 2, language: "zh", currency: "CNY" },
      currency: "CNY",
      diners: 2,
      language: "zh",
      is_shared: false,
      status: "saved",
      carte_blanche_phrase: "霜降小宴",
      location: "上海",
      dining_date: "2026-11-07",
      is_owner: auth.signedIn,
    },
    content: null,
    access: { reason: auth.signedIn ? "free_owner" : "public_share" },
  });
  const user = { id: "00000000-0000-4000-8000-0000000000aa", email: "zh-test@example.com" };
  const session = () => (auth.signedIn ? { user, access_token: "fixture" } : null);
  return {
    supabase: new Proxy(
      {
        auth: {
          getSession: async () => ({ data: { session: session() }, error: null }),
          getUser: async () => ({ data: { user: session()?.user ?? null }, error: null }),
          onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
          signOut: async () => ({ error: null }),
        },
        functions: {
          invoke: async (name: string) =>
            name === "menu-content"
              ? { data: menuFixture(), error: null }
              : { data: null, error: null },
        },
        channel: () => chain,
        removeChannel: () => {},
      },
      { get: (t, k: string) => (k in t ? t[k as keyof typeof t] : chain) }
    ),
  };
});

describe.each([false, true])("every route in Chinese (signed in: %s)", (signedIn) => {
  let errors: string[];
  beforeEach(() => {
    auth.signedIn = signedIn;
    errors = [];
    localStorage.clear();
    localStorage.setItem("siteLang", "zh");
    vi.spyOn(console, "error").mockImplementation((...a) => errors.push(a.map(String).join(" ")));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("[]", { headers: { "content-type": "application/json" } }))
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it.each(ROUTES)(
    "%s renders without errors or a render loop",
    async (route) => {
      window.history.pushState({}, "", route);
      const { default: App } = await import("@/App");
      let commits = 0;
      const thrown: string[] = [];
      const onError = (e: ErrorEvent) => thrown.push(String(e.error ?? e.message));
      window.addEventListener("error", onError);
      const host = document.body.appendChild(document.createElement("div"));
      const root = createRoot(host);
      await act(async () =>
        root.render(
          createElement(Profiler, { id: "app", onRender: () => commits++ }, createElement(App))
        )
      );
      await act(async () => new Promise((r) => setTimeout(r, 1000)));
      expect(document.documentElement.lang).toBe("zh-CN");
      // A thrown render reaches console.error (React reports boundary-caught errors) and the
      // window error event; both are collected below.
      expect(thrown).toEqual([]);
      expect(commits, `commits in first second on ${route}`).toBeLessThanOrEqual(MAX_COMMITS);
      await act(async () => root.unmount());
      window.removeEventListener("error", onError);
      // NotFound deliberately logs the unknown path; anything else is a failure.
      expect(errors.filter((e) => !e.startsWith("404 Error: User attempted"))).toEqual([]);
    },
    15_000
  );
});
