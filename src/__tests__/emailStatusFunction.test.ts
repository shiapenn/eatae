/** ## Modification Guide: drives the real check-email-status handler with synthetic counters,
 * a fake clock and an in-memory status RPC; no network or hosted database. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  EMAIL_STATUS_LIMITS,
  EMAIL_STATUS_MIN_MS,
  EMAIL_STATUS_VERSION,
  handleEmailStatus,
} from "../../supabase/functions/_shared/auth/email-status";

type Row = { status: string; provider: string | null };
const ACCOUNTS: Record<string, Row> = {
  "known@example.test": { status: "registered", provider: null },
  "pending@example.test": { status: "unconfirmed", provider: null },
  "google@example.test": { status: "registered", provider: "google" },
  "sso@example.test": { status: "registered", provider: "other" },
};

function setup(opts: { limiterDown?: boolean; lookupDown?: boolean } = {}) {
  const counters = new Map<string, number>();
  let clock = 1_000_000;
  const lines: string[] = [];
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    clock += 5;
    if (name === "check_rate_limit") {
      if (opts.limiterDown) return { data: null, error: { message: "down" } };
      const key = String(args.p_key);
      const count = (counters.get(key) ?? 0) + 1;
      counters.set(key, count);
      return { data: [{ allowed: count <= Number(args.p_max_count) }], error: null };
    }
    if (opts.lookupDown) return { data: null, error: { message: "relation auth.users secret" } };
    const row = ACCOUNTS[String(args.p_email)] ?? { status: "not_registered", provider: null };
    return { data: [{ ...row, user_id: "leak", email_confirmed_at: "leak" }], error: null };
  });
  const sleep = vi.fn(async (ms: number) => {
    clock += ms;
  });
  const deps = {
    rpc,
    now: () => clock,
    sleep,
    random: () => 0,
    log: (line: string) => lines.push(line),
  };
  const call = async (email: unknown, init: { origin?: string | null; ip?: string } = {}) => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (init.origin !== null) headers.Origin = init.origin ?? "https://eatae.xyz";
    if (init.ip) headers["x-forwarded-for"] = init.ip;
    const started = clock;
    const res = await handleEmailStatus(
      new Request("https://fn.test/check-email-status", {
        method: "POST",
        headers,
        body: JSON.stringify({ email }),
      }),
      deps
    );
    return { res, body: await res.json(), elapsed: clock - started };
  };
  return { call, rpc, counters, lines, sleep };
}

describe("check-email-status function", () => {
  it.each([
    ["Known@Example.test ", { status: "registered" }],
    ["nobody@example.test", { status: "not_registered" }],
    ["pending@example.test", { status: "unconfirmed" }],
    ["google@example.test", { status: "registered", provider: "google" }],
    ["sso@example.test", { status: "registered", provider: "other" }],
  ])("%s returns only the status (and provider bucket)", async (email, expected) => {
    const { call, rpc } = setup();
    const { res, body } = await call(email);
    expect(res.status).toBe(200);
    expect(body).toStrictEqual(expected);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).toHaveBeenCalledWith("auth_email_status", {
      p_email: String(email).trim().toLowerCase(),
    });
  });

  it("pads every outcome to the same minimum response time", async () => {
    const { call } = setup();
    const times = [];
    for (const email of ["known@example.test", "nobody@example.test", "pending@example.test"])
      times.push((await call(email)).elapsed);
    expect(new Set(times)).toEqual(new Set([EMAIL_STATUS_MIN_MS]));
  });

  it("rejects malformed emails and non-allowlisted or missing origins without a lookup", async () => {
    const { call, rpc } = setup();
    expect((await call("not-an-email")).res.status).toBe(400);
    expect((await call({ email: "x" })).body).toStrictEqual({
      code: "invalid_email",
      version: EMAIL_STATUS_VERSION,
    });
    expect((await call("known@example.test", { origin: "https://evil.test" })).res.status).toBe(
      403
    );
    expect((await call("known@example.test", { origin: null })).res.status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("limits bursts per hashed email even when the client IP changes", async () => {
    const { call, counters } = setup();
    for (let i = 0; i < EMAIL_STATUS_LIMITS.email; i++)
      expect((await call("known@example.test", { ip: `203.0.113.${i}` })).res.status).toBe(200);
    const limited = await call("known@example.test", { ip: "198.51.100.7" });
    expect(limited.res.status).toBe(429);
    expect(limited.body).toStrictEqual({
      code: "rate_limit_exceeded",
      version: EMAIL_STATUS_VERSION,
    });
    expect(Number(limited.res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect([...counters.keys()].some((k) => k.includes("known"))).toBe(false);
    // A different email is unaffected by that email's bucket.
    expect((await call("nobody@example.test", { ip: "198.51.100.8" })).res.status).toBe(200);
  });

  it("applies the IP as an extra key and a global ceiling", async () => {
    const { call, counters } = setup();
    for (let i = 0; i < EMAIL_STATUS_LIMITS.ip; i++)
      await call(`user${i}@example.test`, { ip: "203.0.113.9" });
    expect((await call("fresh@example.test", { ip: "203.0.113.9" })).res.status).toBe(429);
    expect((await call("fresh2@example.test")).res.status).toBe(200);
    counters.set("email-status:global", EMAIL_STATUS_LIMITS.global);
    expect((await call("fresh3@example.test")).res.status).toBe(429);
  });

  it("fails closed with an opaque reference when the limiter or lookup is down", async () => {
    for (const opts of [{ limiterDown: true }, { lookupDown: true }]) {
      const { call } = setup(opts);
      const { res, body } = await call("known@example.test");
      expect(res.status).toBe(503);
      expect(Object.keys(body).sort()).toEqual(["code", "reference", "version"]);
      expect(body.code).toBe("email_status_unavailable");
      expect(JSON.stringify(body)).not.toMatch(/auth\.users|secret/);
    }
  });

  it("never logs the email in clear", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { call, lines } = setup();
    await call("known@example.test");
    const { call: down } = setup({ lookupDown: true });
    await down("pending@example.test");
    const logged = [...lines, ...spy.mock.calls.map((c) => String(c[0]))].join("\n");
    expect(logged).not.toMatch(/known|pending|@example/);
    spy.mockRestore();
  });

  it("the entry point only wires the service client and marker matches the deploy check", () => {
    const entry = readFileSync("supabase/functions/check-email-status/index.ts", "utf8");
    expect(entry).toContain("handleEmailStatus");
    expect(entry).not.toMatch(/console\.log/);
    expect(readFileSync("scripts/verify-edge-deploy.sh", "utf8")).toContain(
      `EMAIL_STATUS_VERSION="${EMAIL_STATUS_VERSION}"`
    );
    expect(readFileSync("supabase/config.toml", "utf8")).toMatch(
      /\[functions\.check-email-status\]\nverify_jwt = false/
    );
  });
});
