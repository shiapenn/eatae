/**
 * ## Modification Guide
 * Unit tests and negative proofs for the `public.profiles` column-level UPDATE
 * grants and RLS CI guard (`scripts/monetization/checkProfilesGrants.ts`).
 */
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALLOWED_PROFILES_UPDATE_COLUMNS,
  checkProfilesGrants,
  scanClientProfilesUpdates,
} from "../../scripts/monetization/checkProfilesGrants";

describe("CI Guard: Profiles Column-Level UPDATE Grants & RLS", () => {
  it("passes cleanly on current migrations and src/", () => {
    const result = checkProfilesGrants();
    expect(result.issues).toEqual([]);
    expect(result.migrationsChecked).toBeGreaterThanOrEqual(4);
    expect(result.srcFilesChecked).toBeGreaterThan(50);
    expect(result.authenticatedUpdateColumns).toEqual([...ALLOWED_PROFILES_UPDATE_COLUMNS].sort());
    expect(result.updatePolicies).toEqual([
      {
        name: "users can update their own profile",
        roles: ["authenticated"],
        hasWithCheck: true,
      },
    ]);
  });

  it("negative proof: fails against baseline without the column-level grant migration", () => {
    const migDir = mkdtempSync(join(tmpdir(), "profiles-guard-baseline-"));
    const srcDir = mkdtempSync(join(tmpdir(), "profiles-guard-src-"));
    try {
      copyFileSync(
        resolve("supabase/migrations/20261223000000_baseline.sql"),
        join(migDir, "20261223000000_baseline.sql")
      );
      const result = checkProfilesGrants(migDir, srcDir);
      expect(
        result.issues.some((i) => i.includes('Role "authenticated" has table-level UPDATE'))
      ).toBe(true);
      expect(result.issues.some((i) => i.includes("must be scoped TO authenticated only"))).toBe(
        true
      );
      expect(
        result.issues.some((i) => i.includes("must include an explicit WITH CHECK clause"))
      ).toBe(true);
    } finally {
      rmSync(migDir, { recursive: true, force: true });
      rmSync(srcDir, { recursive: true, force: true });
    }
  });

  it("negative proof: fails if a later migration re-grants table-level UPDATE or server-owned columns", () => {
    const migDir = mkdtempSync(join(tmpdir(), "profiles-guard-regress-"));
    const srcDir = mkdtempSync(join(tmpdir(), "profiles-guard-src-"));
    try {
      copyFileSync(
        resolve("supabase/migrations/20261223000000_baseline.sql"),
        join(migDir, "20261223000000_baseline.sql")
      );
      copyFileSync(
        resolve("supabase/migrations/20261226124306_profiles_column_update_grants.sql"),
        join(migDir, "20261226124306_profiles_column_update_grants.sql")
      );
      writeFileSync(
        join(migDir, "20261227000000_bad_grant.sql"),
        `GRANT UPDATE (email, subscription_end_notice_dismissed) ON TABLE public.profiles TO authenticated;`
      );
      const colResult = checkProfilesGrants(migDir, srcDir);
      expect(
        colResult.issues.some((i) =>
          i.includes(
            "non-allowlisted public.profiles column(s): email, subscription_end_notice_dismissed"
          )
        )
      ).toBe(true);

      writeFileSync(
        join(migDir, "20261227000000_bad_grant.sql"),
        `GRANT UPDATE ON TABLE public.profiles TO authenticated;`
      );
      const tableResult = checkProfilesGrants(migDir, srcDir);
      expect(
        tableResult.issues.some((i) => i.includes('Role "authenticated" has table-level UPDATE'))
      ).toBe(true);
    } finally {
      rmSync(migDir, { recursive: true, force: true });
      rmSync(srcDir, { recursive: true, force: true });
    }
  });

  it("negative proof: fails if a later migration weakens the UPDATE RLS policy", () => {
    const migDir = mkdtempSync(join(tmpdir(), "profiles-guard-rls-"));
    const srcDir = mkdtempSync(join(tmpdir(), "profiles-guard-src-"));
    try {
      copyFileSync(
        resolve("supabase/migrations/20261223000000_baseline.sql"),
        join(migDir, "20261223000000_baseline.sql")
      );
      copyFileSync(
        resolve("supabase/migrations/20261226124306_profiles_column_update_grants.sql"),
        join(migDir, "20261226124306_profiles_column_update_grants.sql")
      );
      writeFileSync(
        join(migDir, "20261227000000_weak_policy.sql"),
        `
        DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
        CREATE POLICY "Users can update their own profile"
          ON public.profiles
          FOR UPDATE
          USING (auth.uid() = user_id);
        `
      );
      const result = checkProfilesGrants(migDir, srcDir);
      expect(result.issues.some((i) => i.includes("must be scoped TO authenticated only"))).toBe(
        true
      );
      expect(
        result.issues.some((i) => i.includes("must include an explicit WITH CHECK clause"))
      ).toBe(true);
    } finally {
      rmSync(migDir, { recursive: true, force: true });
      rmSync(srcDir, { recursive: true, force: true });
    }
  });

  it("negative proof: fails if client code updates a server-owned column on profiles", () => {
    const srcDir = mkdtempSync(join(tmpdir(), "profiles-guard-client-"));
    try {
      writeFileSync(
        join(srcDir, "badClient.ts"),
        `
        await supabase
          .from("profiles")
          .update({ display_name: "Ok", subscription_end_notice_dismissed: "bypass", email: "x@y.test" })
          .eq("user_id", uid);
        `
      );
      const scan = scanClientProfilesUpdates(srcDir);
      expect(scan.violations).toHaveLength(2);
      expect(scan.violations[0]).toContain("subscription_end_notice_dismissed");
      expect(scan.violations[1]).toContain("email");
    } finally {
      rmSync(srcDir, { recursive: true, force: true });
    }
  });
});
