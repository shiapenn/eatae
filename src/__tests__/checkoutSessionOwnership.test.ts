/**
 * ## Modification Guide
 * Executes the REAL verify-menu-purchase and check-subscription handlers (transpiled) against a
 * filtering in-memory purchase/menu store and a synthetic Stripe. Guards: a client-supplied
 * session/menu ID only reaches Stripe after it is bound to the caller's own purchase row, and
 * only the caller's paid, unrefunded Menu Pass for that exact menu unlocks. No hosted writes.
 */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as billingRequest from "../../supabase/functions/_shared/payments/billing-request";
import * as failureModule from "../../supabase/functions/_shared/failure";
import * as persistence from "../../supabase/functions/_shared/payments/menu-persistence";
import * as auth from "../../supabase/functions/_shared/payments/checkout-session-authorization";
import { billingClientIp } from "../../supabase/functions/_shared/payments/billing-ip";

const A = "a1000000-0000-4000-8000-00000000000a";
const B = "a1000000-0000-4000-8000-00000000000b";
const MENU_A = "b1000000-0000-4000-8000-00000000000a";
const MENU_B = "b1000000-0000-4000-8000-00000000000b";
const SESSION_A = "cs_test_sessionA0001";
const SECRET = "PRIVATE_A_TITLE";

type Row = Record<string, unknown>;
type Handler = (req: Request) => Promise<Response>;
let tables: Record<string, Row[]>;
let stripeSession: Row;
let retrieve: ReturnType<typeof vi.fn>;

function store(table: string) {
  const filters: Array<(r: Row) => boolean> = [];
  let patch: Row | null = null;
  let insert: Row | null = null;
  const rows = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
  const run = () => {
    if (insert) {
      const row = { id: `new-${Math.random()}`, ...insert };
      (tables[table] ??= []).push(row);
      return { data: [row], error: null };
    }
    const hit = rows();
    if (patch) hit.forEach((r) => Object.assign(r, patch));
    return { data: hit.map((r) => ({ ...r })), error: null };
  };
  const q: Record<string, unknown> = {
    select: () => q,
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
    in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q),
    order: () => q,
    limit: () => q,
    update: (p: Row) => ((patch = p), q),
    insert: (p: Row) => ((insert = p), q),
    upsert: async () => ({ error: null }),
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => void) => resolve(run()),
  };
  return q;
}

function load(name: string): Handler {
  let handler: Handler | undefined;
  const db = {
    auth: {
      getUser: async (token: string) =>
        token === "anon"
          ? { data: { user: null }, error: new Error("no") }
          : { data: { user: { id: token, email: `${token}@example.test` } }, error: null },
    },
    rpc: vi.fn(async (fn: string) =>
      fn === "check_rate_limit" ? { data: [{ allowed: true }], error: null } : { data: null }
    ),
    from: (t: string) => store(t),
  };
  retrieve = vi.fn(async () => structuredClone(stripeSession));
  const stripe = {
    checkout: { sessions: { retrieve } },
    customers: { list: async () => ({ data: [] }) },
  };
  const compiled = ts.transpileModule(readFileSync(`supabase/functions/${name}/index.ts`, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(compiled, {
    exports: {},
    Request,
    Response,
    URL,
    Error,
    Date,
    Map,
    Set,
    crypto,
    structuredClone,
    console: {
      log: () => {},
      error: (...a: unknown[]) => process.env.DBG && console.log(...a),
      warn: () => {},
    },
    Deno: { env: { get: () => "synthetic-config" } },
    require: (id: string) => {
      if (id.includes("http/server")) return { serve: (fn: Handler) => void (handler = fn) };
      if (id.includes("stripe@"))
        return {
          default: function () {
            return stripe;
          },
        };
      if (id.includes("supabase-js")) return { createClient: () => db };
      if (id.includes("cors")) return { buildCorsHeaders: () => ({}), resolveOrigin: () => "" };
      if (id.includes("billing-request")) return billingRequest;
      if (id.includes("billing-ip")) return { billingClientIp };
      if (id.includes("checkout-session-authorization")) return auth;
      if (id.includes("menu-persistence")) return persistence;
      if (id.includes("failure"))
        return {
          ...failureModule,
          failureReference: (e: string, err: unknown, c?: never) => (
            process.env.DBG && console.log(String(err), (err as Error)?.stack),
            failureModule.failureReference(e, err, c)
          ),
        };
      if (id.includes("events")) return { emitServerEvent: async () => {} };
      if (id.includes("recovery-flight"))
        return { claimRecovery: async () => "lease", releaseRecovery: async () => {} };
      if (id.includes("subscription-refund"))
        return { refundedSubscriptionIds: async () => new Set() };
      return {};
    },
  });
  if (!handler) throw new Error("missing handler");
  return handler;
}

const call = (h: Handler, body: unknown, user: string | null = A) =>
  h(
    new Request("https://eatae.xyz", {
      method: "POST",
      headers: user ? { Authorization: `Bearer ${user}` } : {},
      body: JSON.stringify(body),
    })
  );

beforeEach(() => {
  tables = {
    saved_menus: [
      { id: MENU_A, user_id: A, status: "saved", menu_name: SECRET, carte_blanche_phrase: SECRET },
      { id: MENU_B, user_id: B, status: "saved", menu_name: "B", carte_blanche_phrase: "B" },
    ],
    menu_purchases: [
      {
        id: "pa",
        user_id: A,
        menu_id: MENU_A,
        status: "pending",
        provider_session_id: SESSION_A,
        menu_title_snapshot: SECRET,
      },
    ],
  };
  stripeSession = {
    id: SESSION_A,
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    amount_total: 299,
    currency: "usd",
    metadata: { type: "menu_unlock", user_id: A, userId: A, menu_id: MENU_A, menuId: MENU_A },
    payment_intent: { id: "pi_a", latest_charge: { refunded: false, amount_refunded: 0 } },
  };
});

const purchaseA = () => tables.menu_purchases.find((r) => r.id === "pa")!;

describe("verify-menu-purchase ownership and validation", () => {
  it("owner with a paid session unlocks exactly the session's menu", async () => {
    const res = await call(load("verify-menu-purchase"), { sessionId: SESSION_A, menuId: MENU_A });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "paid", unlocked: true, menuId: MENU_A });
    expect(purchaseA().status).toBe("paid");
  });

  it("another signed-in user using A's session ID is refused before any Stripe call", async () => {
    const res = await call(load("verify-menu-purchase"), { sessionId: SESSION_A }, B);
    expect(res.status).toBe(404);
    const text = await res.text();
    expect(text).not.toMatch(new RegExp(`${A}|${MENU_A}|${SECRET}|pi_a`));
    expect(retrieve).not.toHaveBeenCalled();
    expect(purchaseA().status).toBe("pending");
  });

  it("another user using A's menu ID gets nothing and no Stripe call", async () => {
    const res = await call(load("verify-menu-purchase"), { menuId: MENU_A }, B);
    expect(await res.json()).toMatchObject({ status: "unpaid", unlocked: false });
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("signed-out callers are refused", async () => {
    const h = load("verify-menu-purchase");
    expect((await call(h, { sessionId: SESSION_A }, null)).status).toBe(401);
    expect((await call(h, { sessionId: SESSION_A }, "anon")).status).toBe(401);
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("a different menu than the session was created for is refused", async () => {
    const res = await call(load("verify-menu-purchase"), { sessionId: SESSION_A, menuId: MENU_B });
    expect(res.status).toBe(403);
    expect(purchaseA().status).toBe("pending");
  });

  it("session metadata pointing to another user's menu is refused", async () => {
    stripeSession.metadata = {
      ...(stripeSession.metadata as Row),
      menu_id: MENU_B,
      menuId: MENU_B,
    };
    purchaseA().menu_id = null;
    const res = await call(load("verify-menu-purchase"), { sessionId: SESSION_A });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "menu_not_owned" });
  });

  it.each([
    ["unpaid", { payment_status: "unpaid", status: "open" }, 200, "session_unpaid"],
    [
      "complete but unpaid",
      { payment_status: "unpaid", status: "complete" },
      200,
      "session_unpaid",
    ],
    ["expired", { payment_status: "unpaid", status: "expired" }, 410, "session_expired"],
    ["wrong mode", { mode: "subscription" }, 403, "wrong_mode"],
    ["wrong product", { metadata: { user_id: A, menu_id: MENU_A } }, 403, "wrong_product"],
    [
      "refunded charge",
      { payment_intent: { id: "pi_a", latest_charge: { refunded: true, amount_refunded: 299 } } },
      409,
      "purchase_refunded",
    ],
  ])("%s session is refused", async (_label, patch, status, code) => {
    Object.assign(stripeSession, patch);
    const res = await call(load("verify-menu-purchase"), { sessionId: SESSION_A });
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject({ unlocked: false, code });
    expect(purchaseA().status).toBe("pending");
  });

  it("a locally refunded purchase is never flipped back to paid by a replay", async () => {
    purchaseA().status = "refunded";
    const res = await call(load("verify-menu-purchase"), { sessionId: SESSION_A });
    expect(res.status).toBe(409);
    expect(purchaseA().status).toBe("refunded");
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("replay is idempotent: one paid row, second call answers locally", async () => {
    const h = load("verify-menu-purchase");
    await call(h, { sessionId: SESSION_A });
    const again = await call(h, { sessionId: SESSION_A });
    expect(await again.json()).toMatchObject({ status: "paid", unlocked: true });
    expect(retrieve).toHaveBeenCalledTimes(1);
    expect(tables.menu_purchases.filter((r) => r.status === "paid")).toHaveLength(1);
  });

  it("malformed IDs are rejected without lookups", async () => {
    const h = load("verify-menu-purchase");
    expect((await call(h, { sessionId: "cs_x; drop" })).status).toBe(400);
    expect((await call(h, { menuId: "not-a-uuid" })).status).toBe(400);
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("responses carry no raw Stripe object", async () => {
    const res = await call(load("verify-menu-purchase"), { sessionId: SESSION_A });
    expect(Object.keys(await res.json()).sort()).toEqual(
      ["menuId", "purchaseId", "purchaseType", "status", "unlocked", "version"].sort()
    );
  });
});

describe("check-subscription explicit session ownership", () => {
  it("another user's session ID is never looked up at Stripe or reconciled", async () => {
    tables.menu_purchases[0].status = "paid";
    const extra = {
      id: "pb",
      user_id: B,
      menu_id: MENU_B,
      status: "paid",
      provider_session_id: "cs_test_sessionB0001",
    };
    tables.menu_purchases.push(extra);
    purchaseA().status = "pending";
    const h = load("check-subscription");
    await call(h, { sessionId: SESSION_A, menuId: MENU_A }, B);
    expect(retrieve.mock.calls.map((c) => c[0])).not.toContain(SESSION_A);
    expect(purchaseA().status).toBe("pending");
  });

  it("refunded rows are never reconciled back to paid", async () => {
    purchaseA().status = "refunded";
    await call(load("check-subscription"), { sessionId: SESSION_A, menuId: MENU_A });
    expect(retrieve).not.toHaveBeenCalled();
    expect(purchaseA().status).toBe("refunded");
  });

  it("owner's paid session reconciles", async () => {
    await call(load("check-subscription"), { sessionId: SESSION_A, menuId: MENU_A });
    expect(purchaseA().status).toBe("paid");
  });

  it("owner's refunded-at-Stripe session stays pending", async () => {
    stripeSession.payment_intent = { id: "pi_a", latest_charge: { refunded: true } };
    await call(load("check-subscription"), { sessionId: SESSION_A, menuId: MENU_A });
    expect(purchaseA().status).toBe("pending");
  });
});

describe("pure session decisions", () => {
  it("binds only the caller's own non-refunded row", () => {
    const row = { id: "x", user_id: A, menu_id: MENU_A, status: "pending" };
    expect(auth.boundLocalSession(row, A).ok).toBe(true);
    expect(auth.boundLocalSession(row, B)).toEqual({ ok: false, code: "session_not_found" });
    expect(auth.boundLocalSession(null, A)).toEqual({ ok: false, code: "session_not_found" });
    expect(auth.boundLocalSession({ ...row, status: "disputed" }, A)).toEqual({
      ok: false,
      code: "purchase_refunded",
    });
  });
  it("client_reference_id is accepted only when it equals the caller", () => {
    const session = {
      ...(stripeSession as unknown as auth.SessionFacts),
      metadata: { type: "menu_unlock", menu_id: MENU_A },
      client_reference_id: A,
    };
    expect(auth.authorizeMenuPassSession({ session, callerId: A, menuOwnerId: A }).ok).toBe(true);
    expect(auth.authorizeMenuPassSession({ session, callerId: B, menuOwnerId: A })).toEqual({
      ok: false,
      code: "session_not_owned",
    });
  });
});
