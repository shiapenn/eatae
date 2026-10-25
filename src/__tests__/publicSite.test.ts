/** ## Modification Guide: test URL decisions, not copy, styling or snapshots. */
import { describe, expect, it } from "vitest";
import {
  publicSiteBase,
  sharedMenuUrl,
  signupRedirect,
} from "../../supabase/functions/_shared/public-site";

describe("Phase 3 public links", () => {
  it("uses the configured public site instead of the editor preview for shared menus", () => {
    expect(
      sharedMenuUrl("https://eatae.xyz/", "https://preview--ibuildeatae.lovable.app", "menu-id")
    ).toBe("https://eatae.xyz/menu/menu-id");
  });
  it("falls back to the current origin only when the public setting is absent or invalid", () => {
    for (const value of [undefined, "", "javascript:alert(1)", "https://user:password@bad.test"])
      expect(publicSiteBase(value, "https://www.eatae.xyz")).toBe("https://www.eatae.xyz");
  });
  it.each([
    "https://id-preview--4c6bf681-94bf-4916-bd15-f78823fee882.lovable.app",
    "https://4c6bf681-94bf-4916-bd15-f78823fee882.lovableproject.com",
    "https://ibuildeatae.lovable.app",
    "https://eatae.xyz",
    "https://www.eatae.xyz",
  ])("confirms signup back to its own origin: %s", (origin) => {
    expect(signupRedirect(origin)).toBe(`${origin}/`);
  });
});
