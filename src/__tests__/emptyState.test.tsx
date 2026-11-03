// @vitest-environment jsdom
/** ## Modification Guide: neutral semantic behavior and optional real action, no hosted data. */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { it, expect, vi } from "vitest";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

for (const copy of [en, zh])
  it("empty state is silent and its optional single action works", async () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    const container = document.createElement("div");
    const root = createRoot(container);
    const onClick = vi.fn();
    try {
      await act(async () =>
        root.render(createElement(EmptyState, { children: copy.purchasedMenus.deletedEmpty }))
      );
      expect(
        container.querySelector('[role="alert"], [role="status"], [aria-live], svg')
      ).toBeNull();
      expect(container.querySelector("button")).toBeNull();
      await act(async () =>
        root.render(
          createElement(EmptyState, {
            title: copy.library.emptyTitle,
            children: copy.library.emptyDescription,
            action: createElement(Button, { onClick }, copy.library.createFirst),
          })
        )
      );
      expect(container.querySelectorAll("button")).toHaveLength(1);
      await act(async () => container.querySelector("button")?.click());
      expect(onClick).toHaveBeenCalledOnce();
    } finally {
      await act(async () => root.unmount());
    }
  });
