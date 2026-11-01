import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/localeFormat";
import { purchaseDate } from "@/lib/purchasedMenus";

describe("app-wide date format", () => {
  it("shows dates as 'December 1, 2026'", () => {
    expect(formatDate("2026-12-01", "en")).toBe("December 1, 2026");
    expect(formatDate("2026-12-01", "zh")).toBe("2026年12月1日");
  });
  it("shows date and time as 'December 1, 2026, 2:46 PM'", () => {
    const local = new Date(2026, 11, 1, 14, 46);
    expect(formatDate(local, "en", "datetime")).toBe("December 1, 2026, 2:46 PM");
    expect(formatDate(local, "zh", "datetime")).toBe("2026年12月1日 14:46");
  });
  it("purchase dates no longer use 12/01/2026", () => {
    expect(purchaseDate("2026-11-01T12:00:00Z", "en")).toBe("November 1, 2026");
  });
});
