/** ## Modification Guide: pure naming enforcement; no hosted schema or data changes. */
import { describe, expect, it } from "vitest";
import { migrationNameIssues } from "../../scripts/monetization/checkMigrationNames";
describe("production migration names", () => {
  it("accepts only names recorded by the migration tool", () => {
    expect(
      migrationNameIssues(
        ["0018_phase8_menu_title_snapshot.sql", "meta"],
        ["0018_phase8_menu_title_snapshot"]
      )
    ).toEqual([]);
  });
  it("rejects an unapplied ledger sharing an applied number", () => {
    expect(
      migrationNameIssues(
        ["0018_phase4_payment_events_ledger.sql", "0018_phase8_menu_title_snapshot.sql"],
        ["0018_phase8_menu_title_snapshot"]
      )
    ).toEqual([
      "Unjournaled SQL: 0018_phase4_payment_events_ledger.sql",
      "Duplicate active migration number",
    ]);
  });
  it("rejects a logical source name instead of its recorded applied name", () => {
    expect(
      migrationNameIssues(
        ["0022_phase8_menu_title_snapshot.sql"],
        ["0018_phase8_menu_title_snapshot"]
      )
    ).toEqual([
      "Unjournaled SQL: 0022_phase8_menu_title_snapshot.sql",
      "Missing applied SQL: 0018_phase8_menu_title_snapshot.sql",
    ]);
  });
});
