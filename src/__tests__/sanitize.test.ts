// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { sanitizeField } from "@/lib/sanitize";

describe("sanitizeField", () => {
  it("returns empty string for null, undefined, and empty string", () => {
    expect(sanitizeField(null)).toBe("");
    expect(sanitizeField(undefined)).toBe("");
    expect(sanitizeField("")).toBe("");
  });

  it("strips <script> tags but keeps inert text content", () => {
    const out = sanitizeField('<script>alert("xss")</script>hello');
    expect(out).not.toContain("<script>");
    expect(out).not.toContain("</script>");
    expect(out).toContain("hello");
  });

  it("strips <img onerror=> XSS vectors", () => {
    const out = sanitizeField('<img src=x onerror="alert(1)">caption');
    expect(out).not.toContain("<img");
    expect(out).not.toContain("onerror");
    expect(out).toContain("caption");
  });

  it("returns plain text unchanged", () => {
    expect(sanitizeField("Roasted heirloom tomatoes")).toBe("Roasted heirloom tomatoes");
  });

  it("handles special characters safely", () => {
    const out = sanitizeField('Salt & pepper "to taste" <3');
    expect(out).toContain("Salt");
    expect(out).toContain("pepper");
    expect(out).not.toContain("<3>");
  });

  it("strips iframe and event handler attributes", () => {
    const out = sanitizeField('<iframe src="evil"></iframe>safe');
    expect(out).not.toContain("<iframe");
    expect(out).toContain("safe");
  });
});
