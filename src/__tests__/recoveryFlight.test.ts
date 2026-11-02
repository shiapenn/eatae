/** ## Modification Guide: production cross-isolate claim semantics without network. */
import { describe, expect, it } from "vitest";
import {
  claimRecovery,
  releaseRecovery,
  RECOVERY_LEASE_MS,
} from "../../supabase/functions/_shared/payments/recovery-flight";

function store() {
  const rows: Array<Record<string, unknown>> = [];
  return {
    rows,
    from: () => {
      const filters: Array<(row: Record<string, unknown>) => boolean> = [];
      const chain = {
        delete: () => chain,
        eq: (key: string, value: unknown) => {
          filters.push((row) => row[key] === value);
          return chain;
        },
        lt: (key: string, value: string) => {
          filters.push((row) => String(row[key]) < value);
          return chain;
        },
        then: (resolve: (result: unknown) => void) => {
          for (let i = rows.length - 1; i >= 0; i--)
            if (filters.every((f) => f(rows[i]))) rows.splice(i, 1);
          resolve({ error: null });
        },
        insert: async (row: Record<string, unknown>) => {
          if (rows.some((r) => r.key === row.key && r.window_start === row.window_start))
            return { error: { code: "23505" } };
          rows.push(row);
          return { error: null };
        },
      };
      return chain;
    },
  };
}

describe("verified-user refund recovery single flight", () => {
  it("four concurrent first loads claim exactly one recovery across independent callers", async () => {
    const db = store();
    const claims = await Promise.all(
      Array.from({ length: 4 }, () => claimRecovery(db, "owner", 1000))
    );
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(db.rows).toHaveLength(1);
    const token = claims.find((value): value is string => Boolean(value));
    if (!token) throw new Error("no claim");
    await releaseRecovery(db, token);
    expect(await claimRecovery(db, "owner", 2000)).not.toBeNull();
  });
  it("independent owners do not block each other", async () => {
    const db = store();
    expect(
      (await Promise.all([claimRecovery(db, "a"), claimRecovery(db, "b")])).filter(Boolean)
    ).toHaveLength(2);
  });
  it("expired lease recovers and an old worker cannot release the new claim", async () => {
    const db = store();
    const old = await claimRecovery(db, "owner", 0);
    expect(await claimRecovery(db, "owner", RECOVERY_LEASE_MS - 1)).toBeNull();
    const fresh = await claimRecovery(db, "owner", RECOVERY_LEASE_MS + 1);
    expect(fresh).not.toBeNull();
    if (!old) throw new Error("no old claim");
    await releaseRecovery(db, old);
    expect(db.rows[0]?.id).toBe(fresh);
  });
});
