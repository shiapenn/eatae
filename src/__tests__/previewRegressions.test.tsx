// @vitest-environment jsdom
/** ## Modification Guide: exercise recovery and request effects, never snapshots or visual copy. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import en from "../i18n/locales/en.json";
import zh from "../i18n/locales/zh.json";
const state = vi.hoisted(() => ({
  locale: "en",
  invoke: vi.fn(),
  navigate: vi.fn(),
  user: { id: "ordinary" },
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: state.user, loading: false }) }));
vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: state.locale === "en" ? en : zh, language: state.locale }),
}));
vi.mock("react-router-dom", () => ({
  useNavigate: () => state.navigate,
  useLocation: () => ({ state: { startInput: true } }),
  useParams: () => ({ menuId: "old-saved-menu" }),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: state.invoke } },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/components/InputForm", () => ({
  InputForm: () => createElement("input", { "aria-label": "editable-form" }),
}));
vi.mock("@/components/GeneratingState", () => ({ GeneratingState: () => null }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/AuthModal", () => ({ AuthModal: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/MenuOutput", () => ({
  MenuOutput: () => createElement("output", { "data-menu": "opened" }),
}));
import Index from "../pages/Index";
import MenuView from "../pages/MenuView";
import { PENDING_GENERATION_KEY } from "../lib/pendingGeneration";
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  state.locale = "en";
  state.invoke.mockReset();
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.scrollTo = vi.fn();
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
describe("preview request recovery", () => {
  it("does not automatically resubmit a failed generation when language changes", async () => {
    localStorage.setItem(
      PENDING_GENERATION_KEY,
      JSON.stringify({
        requestId: "a1111111-1111-4111-8111-111111111111",
        createdAt: Date.now(),
        input: { location: "Shanghai" },
      })
    );
    state.invoke.mockResolvedValue({
      error: { message: "transport failure", context: new Response("{}", { status: 503 }) },
    });
    await act(async () => root.render(createElement(Index)));
    expect(state.invoke).toHaveBeenCalledTimes(1);
    expect(container.querySelector("input")?.disabled).toBe(false);
    state.locale = "zh";
    await act(async () => root.render(createElement(Index)));
    expect(state.invoke).toHaveBeenCalledTimes(1);
  });
  it("keeps a recoverable retry action for an owner content service failure", async () => {
    state.invoke.mockResolvedValue({ error: { context: new Response("{}", { status: 503 }) } });
    await act(async () => root.render(createElement(MenuView)));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(container.querySelector("[data-page-error] button")).not.toBeNull();
    state.invoke.mockResolvedValue({
      data: { menu: { is_owner: true, menu_data: { dishes: [] }, input_data: {} } },
    });
    await act(async () =>
      container.querySelector<HTMLButtonElement>("[data-page-error] button")?.click()
    );
    expect(container.querySelector('[data-menu="opened"]')).not.toBeNull();
  });
});
