import { describe, it, expect } from "vitest";
import { runBrowserScrollTests } from "../../scripts/test-recipe-modal-browser";

describe("Real Browser Playwright Scroll Verification", () => {
  it("proves PROVENANCE section can be scrolled fully into view above footer on 1440x900, 1024x700, and 375x667", async () => {
    const results = await runBrowserScrollTests();

    expect(results).toHaveLength(3);

    for (const r of results) {
      // 1. Modal height must not exceed 90% of viewport height
      expect(r.modalHeight).toBeLessThanOrEqual(r.viewportHeight * 0.901);

      // 2. Provenance element must be strictly above the footer with safe padding clearance
      expect(r.isProvenanceAboveFooter).toBe(true);
      expect(r.clearancePx).toBeGreaterThanOrEqual(16);
    }
  }, 30000);
});
