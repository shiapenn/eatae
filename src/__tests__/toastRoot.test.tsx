// @vitest-environment jsdom
/** All production toast producers are inventoried from imports and checked against the real root mount. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import en from "@/i18n/locales/en.json";
vi.mock("@/pages/Index", () => ({ default: () => null }));
vi.mock("@/i18n/LanguageContext", () => ({
  LanguageProvider: ({ children }: { children: React.ReactNode }) => children,
  useLanguage: () => ({ t: en, language: "en" }),
}));
const collect = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((p): string[] =>
    p.isDirectory()
      ? p.name === "__tests__"
        ? []
        : collect(join(dir, p.name))
      : /\.tsx?$/.test(p.name)
        ? [join(dir, p.name)]
        : []
  );
const producers = collect("src").filter(
  (f) =>
    /from ["']sonner["']/.test(readFileSync(f, "utf8")) &&
    /\btoast(?:\.|\()/.test(readFileSync(f, "utf8")) &&
    !f.endsWith("ui/sonner.tsx")
);
// Sonner removes a dismissed toast on its own ~200 ms timer and the toaster schedules state
// updates; dismiss everything and let those timers fire inside act() before unmounting so no
// timer can outlive the jsdom environment (the CI "window is not defined" unhandled error).
const SONNER_SETTLE_MS = 600;
let mounted: { root: ReturnType<typeof createRoot>; host: HTMLElement } | null = null;
async function teardown(root: ReturnType<typeof createRoot>, host: HTMLElement) {
  // Every Sonner call notifies the mounted Toaster synchronously, so it must run inside act()
  // (CI printed "An update to ForwardRef ... not wrapped in act" when it did not).
  await act(async () => {
    toast.dismiss();
    await new Promise((r) => setTimeout(r, SONNER_SETTLE_MS));
  });
  await act(async () => root.unmount());
  await act(async () => new Promise((r) => setTimeout(r, SONNER_SETTLE_MS)));
  host.remove();
  mounted = null;
}
afterEach(async () => {
  if (mounted) await teardown(mounted.root, mounted.host);
  // No Toaster is mounted any more, so this cannot schedule React updates.
  toast.dismiss();
});
describe("one root toast system", () => {
  it("no application producer uses the legacy toast hook", () => {
    expect(
      collect("src").filter((f) => /from ["'][^"']*use-toast["']/.test(readFileSync(f, "utf8")))
    ).toEqual([]);
    for (const legacy of [
      "src/components/ui/toast.tsx",
      "src/components/ui/toaster.tsx",
      "src/hooks/use-toast.ts",
    ])
      expect(existsSync(legacy), legacy).toBe(false);
    expect(producers.length).toBeGreaterThanOrEqual(26);
    expect(readFileSync("src/App.tsx", "utf8")).not.toContain("<Toaster");
  });
  it("mounts App and displays a toast through the sole shared system for every producer", async () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    mounted = { root, host };
    await act(async () => root.render(createElement(App)));
    await act(async () => new Promise((r) => setTimeout(r, 100)));
    for (const file of producers) {
      let id: string | number = "";
      await act(async () => {
        id = toast.info(file, { duration: Infinity });
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(document.querySelectorAll("[data-sonner-toaster]")).toHaveLength(1);
      expect(document.querySelector("[data-sonner-toaster]")?.textContent).toContain(file);
      await act(async () => {
        toast.dismiss(id);
      });
    }
    await teardown(root, host);
  });
});
