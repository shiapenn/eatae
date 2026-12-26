/** ## Modification Guide: unit tests and negative proofs for the anon write grant / RLS migration guard. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { anonWriteGrantViolations, checkAnonWriteGrants } from "../../scripts/checkAnonWriteGrants";

describe("CI Guard: Anon Write Grants", () => {
  it("passes cleanly across active supabase/migrations", () => {
    expect(checkAnonWriteGrants()).toEqual([]);
  });

  it("fails on baseline alone before waitlist_signups revocation migration", () => {
    const baseline = readFileSync(
      resolve("supabase/migrations/20261223000000_baseline.sql"),
      "utf8"
    );
    const violations = anonWriteGrantViolations([
      { name: "20261223000000_baseline.sql", sql: baseline },
    ]);
    expect(violations).toEqual(
      expect.arrayContaining([
        expect.stringContaining("public.waitlist_signups"),
        expect.stringContaining("Anyone can sign up for waitlist with valid email"),
      ])
    );
  });

  it("rejects any future migration granting anon write privileges on a table", () => {
    const violations = anonWriteGrantViolations([
      {
        name: "20270101000000_bad_grant.sql",
        sql: `
          GRANT SELECT ON TABLE public.safe_table TO anon;
          GRANT INSERT ON TABLE public.public_intake TO anon;
          GRANT UPDATE(col_a) ON TABLE public.other_table TO authenticated, anon;
        `,
      },
    ]);
    expect(violations).toEqual([
      "Table public.other_table grants anon write privileges: UPDATE",
      "Table public.public_intake grants anon write privileges: INSERT",
    ]);
  });

  it("rejects permissive anon write RLS policies while allowing explicit deny-all and SELECT policies", () => {
    const violations = anonWriteGrantViolations([
      {
        name: "20270101000000_policies.sql",
        sql: `
          CREATE POLICY "anon_read" ON public.settings FOR SELECT TO anon USING (true);
          CREATE POLICY "deny_insert" ON public.waitlist_signups FOR INSERT TO authenticated, anon WITH CHECK (false);
          CREATE POLICY "service_only" ON public.internal_logs TO authenticated, anon USING (false) WITH CHECK (false);
          CREATE POLICY "open_anon_insert" ON public.public_intake FOR INSERT TO anon WITH CHECK (email IS NOT NULL);
        `,
      },
    ]);
    expect(violations).toEqual([
      '20270101000000_policies.sql: permissive anon INSERT policy "open_anon_insert" on public.public_intake',
    ]);
  });

  it("clears violations when a later migration revokes the grant and drops the permissive policy", () => {
    const violations = anonWriteGrantViolations([
      {
        name: "20270101000000_open.sql",
        sql: `
          GRANT INSERT ON TABLE public.waitlist_signups TO anon;
          CREATE POLICY "open_insert" ON public.waitlist_signups FOR INSERT TO anon WITH CHECK (true);
        `,
      },
      {
        name: "20270102000000_close.sql",
        sql: `
          REVOKE ALL ON TABLE public.waitlist_signups FROM PUBLIC, anon, authenticated;
          DROP POLICY IF EXISTS "open_insert" ON public.waitlist_signups;
          CREATE POLICY "deny_insert" ON public.waitlist_signups FOR INSERT TO authenticated, anon WITH CHECK (false);
        `,
      },
    ]);
    expect(violations).toEqual([]);
  });
});
