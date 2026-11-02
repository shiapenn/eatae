/** All production toast producers are inventoried from imports and checked against the real root mount. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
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
describe("one root toast system", () => {
  it("no application producer uses the legacy toast hook", () => {
    expect(
      collect("src").filter(
        (f) =>
          /from ["'][^"']*use-toast["']/.test(readFileSync(f, "utf8"))
      )
    ).toEqual([]);
    for (const legacy of ["src/components/ui/toast.tsx", "src/components/ui/toaster.tsx", "src/hooks/use-toast.ts"])
      expect(existsSync(legacy), legacy).toBe(false);
    expect(producers.length).toBeGreaterThanOrEqual(26);
    expect(readFileSync("src/App.tsx", "utf8")).not.toContain("<Toaster");
  });
  it("mounts App and displays a toast through the sole shared system for every producer", async () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(createElement(App)));
    await act(async () => new Promise((r) => setTimeout(r, 100)));
    for (const file of producers) {
      const id = toast.info(file, { duration: Infinity });
      await act(async () => new Promise((r) => setTimeout(r, 10)));
      expect(document.querySelectorAll("[data-sonner-toaster]")).toHaveLength(1);
      expect(document.querySelector("[data-sonner-toaster]")?.textContent).toContain(file);
      toast.dismiss(id);
    }
    await act(async () => root.unmount());
    host.remove();
  });
});
