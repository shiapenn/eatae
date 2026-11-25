// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { TierAvatarRing } from "@/components/TierAvatarRing";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("TierAvatarRing (PX4 neutral free ring vs paid badge rings)", () => {
  it("renders a subtle 1px neutral border ring on free without paid ring-2/ring-offset-1 halo", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(TierAvatarRing, {
          tier: "free",
          size: 32,
          avatarUrl: null,
          displayName: "Alice",
        })
      );
    });
    const avatar = host.firstElementChild as HTMLElement | null;
    expect(avatar).not.toBeNull();
    expect(avatar?.className).toContain("h-8 w-8");
    expect(avatar?.className).toContain("ring-1");
    expect(avatar?.className).toContain("ring-border");
    expect(avatar?.className).not.toContain("ring-2");
    expect(avatar?.className).not.toContain("ring-offset-1");
    expect(avatar?.className).not.toContain("ring-tier-home-chef");
    expect(avatar?.className).not.toContain("ring-tier-pro-host");
    expect(avatar?.textContent).toBe("A");
    await act(async () => root.unmount());
  });

  it("renders distinct paid 2px offset rings for home_chef and pro_host", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);

    await act(async () => {
      root.render(
        createElement(TierAvatarRing, {
          tier: "home_chef",
          size: 32,
          avatarUrl: null,
          displayName: "Bob",
        })
      );
    });
    const hcClass = host.firstElementChild?.className ?? "";
    expect(hcClass).toContain("ring-2");
    expect(hcClass).toContain("ring-offset-1");
    expect(hcClass).toContain("ring-tier-home-chef");
    expect(hcClass).not.toContain("ring-tier-pro-host");
    expect(hcClass).not.toContain("ring-border");

    await act(async () => {
      root.render(
        createElement(TierAvatarRing, {
          tier: "pro_host",
          size: 48,
          avatarUrl: null,
          displayName: "Carol",
        })
      );
    });
    const phClass = host.firstElementChild?.className ?? "";
    expect(phClass).toContain("h-12 w-12");
    expect(phClass).toContain("ring-2");
    expect(phClass).toContain("ring-offset-1");
    expect(phClass).toContain("ring-tier-pro-host");
    expect(phClass).not.toContain("ring-tier-home-chef");
    expect(phClass).not.toContain("ring-border");
    expect(hcClass).not.toBe(phClass);
    await act(async () => root.unmount());
  });
});
