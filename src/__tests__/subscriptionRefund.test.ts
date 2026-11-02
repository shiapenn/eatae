/** ## Modification Guide: subscription refund flow (owner decision: any refund on a
 * subscription payment ends paid access now, cancels the Stripe subscription and keeps a
 * refund record). Runs the real fulfillment/refund/resume/deletion logic over an in-memory
 * database and a fake Stripe; no network. */
import { describe, expect, it, vi } from "vitest";
import * as checkoutSessionAuthorization from "../../supabase/functions/_shared/payments/checkout-session-authorization";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as refundModule from "../../supabase/functions/_shared/payments/subscription-refund";
import * as stateModule from "../../supabase/functions/_shared/payments/subscription-state";
import * as reconcileModule from "../../supabase/functions/_shared/payments/subscription-reconcile";
import { stripeRefundDeps } from "../../supabase/functions/_shared/payments/stripe-refund-deps";
import { processPaymentEvent } from "../../supabase/functions/_shared/payments/fulfillment";
import {
  ensureRefundedSubscriptionCanceled,
  invoiceSubscriptionId,
  refundedSubscriptionIds,
  type RefundStripeDeps,
} from "../../supabase/functions/_shared/payments/subscription-refund";
import { resumeOwnSubscription } from "../../supabase/functions/_shared/payments/subscription-resume";
import { StripePaymentProvider } from "../../supabase/functions/_shared/payments/stripe-adapter";
import type { NormalizedWebhookEvent } from "../../supabase/functions/_shared/payments/types";
import { decideAccountDeletion } from "@/lib/accountDeletionState";
import { isRefundedSubscription } from "@/lib/subscriptionRefunds";
import {
  reconcileSubscriptionRefund,
  latestPaidCharge,
} from "../../supabase/functions/_shared/payments/subscription-reconcile";
import { handleSubscriptionRefund } from "../../supabase/functions/_shared/payments/subscription-refund";

import * as billingRequestModule from "../../supabase/functions/_shared/payments/billing-request";
import * as failureModule from "../../supabase/functions/_shared/failure";

type Row = Record<string, unknown>;

/** Minimal chainable table store: select/eq/neq/limit/order/maybeSingle/update/upsert/insert. */
function fakeDb(seed: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = {};
  for (const [k, v] of Object.entries(seed)) tables[k] = v.map((r) => ({ ...r }));
  const keyOf: Record<string, string> = { subscription_refunds: "charge_id" };
  function query(table: string) {
    tables[table] ??= [];
    const filters: Array<(r: Row) => boolean> = [];
    let mode: "select" | "update" = "select";
    let patch: Row = {};
    let limit = Infinity;
    const run = () => {
      const rows = tables[table].filter((r) => filters.every((f) => f(r)));
      if (mode === "update") {
        rows.forEach((r) => Object.assign(r, patch));
        return { data: rows, error: null };
      }
      return { data: rows.slice(0, limit).map((r) => ({ ...r })), error: null };
    };
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), chain),
      neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), chain),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), chain),
      order: () => chain,
      limit: (n: number) => ((limit = n), chain),
      maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
      update: (values: Row) => ((mode = "update"), (patch = values), chain),
      then: (resolve: (v: unknown) => void) => resolve(run()),
    };
    return chain;
  }
  return {
    tables,
    rpc: vi.fn(async () => ({ data: null, error: null })),
    from(table: string) {
      const q = query(table) as Record<string, unknown>;
      return {
        ...q,
        insert: async (values: Row) => {
          tables[table].push({ ...values });
          return { data: [values], error: null };
        },
        upsert: (values: Row, opts?: { onConflict?: string }) => {
          const key = opts?.onConflict ?? keyOf[table] ?? "id";
          const existing = tables[table].find((r) => r[key] === values[key]);
          if (existing) Object.assign(existing, values);
          else
            tables[table].push({
              stripe_cancel_status: "pending",
              stripe_cancel_error: null,
              ...values,
            });
          const result = { data: null, error: null };
          return {
            ...result,
            then: (resolve: (v: unknown) => void) => resolve(result),
            select: () => ({
              single: async () => ({
                data: tables[table].find((r) => r[key] === values[key]),
                error: null,
              }),
            }),
          };
        },
      } as never;
    },
  };
}

const USER = "user-1";
const liveSub = (id = "sub_1", status = "active") => ({
  id,
  status,
  customer: "cus_1",
  metadata: { userId: USER },
  items: { data: [{ price: { product: "prod_home", recurring: { interval: "month" } } }] },
});

function fakeStripe(opts: { cancelFails?: number; subStatus?: string; subId?: string } = {}) {
  let failures = opts.cancelFails ?? 0;
  const state = { status: opts.subStatus ?? "active" };
  const subId = opts.subId ?? "sub_1";
  const deps: RefundStripeDeps & { cancelSubscription: ReturnType<typeof vi.fn> } = {
    findInvoiceForPayment: vi.fn(async () => ({ invoiceId: "in_1", subscriptionId: subId })),
    retrieveSubscription: vi.fn(async (id: string) => liveSub(id, state.status)),
    cancelSubscription: vi.fn(async (id: string) => {
      if (failures > 0) {
        failures -= 1;
        throw Object.assign(new Error("stripe down"), { code: "api_error" });
      }
      state.status = "canceled";
      return liveSub(id, "canceled");
    }),
    tierForProduct: vi.fn(async (p: string) => (p === "prod_home" ? "home_chef" : null)),
  };
  return { deps, state };
}

const paidRow = (subId = "sub_1"): Row => ({
  id: "row-1",
  user_id: USER,
  tier: "home_chef",
  status: "active",
  billing_cycle: "monthly",
  stripe_subscription_id: subId,
  stripe_customer_id: "cus_1",
  current_period_end: "2026-12-01T06:55:49.000Z",
  cancel_at_period_end: false,
});

function refundEvent(over: Partial<NormalizedWebhookEvent["data"]> = {}, id = "evt_r1") {
  return {
    id,
    type: "charge.refunded",
    rawType: "charge.refunded",
    data: {
      paymentRef: "pi_1",
      customerId: "cus_1",
      chargeId: "ch_1",
      chargeAmountCents: 799,
      amountRefundedCents: 799,
      currency: "usd",
      chargeCreatedAt: "2026-11-01T06:55:49.000Z",
      refundedAt: "2026-11-01T10:00:00.000Z",
      receiptUrl: "https://pay.stripe.com/receipts/x",
      ...over,
    },
  } as NormalizedWebhookEvent;
}

describe("subscription refund webhook", () => {
  it("full refund: records it, ends paid access (Free) and cancels in Stripe without proration", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const { deps } = fakeStripe();
    const result = await processPaymentEvent(db as never, refundEvent(), { stripe: deps });
    expect(result.status).toBe("processed");
    const [record] = db.tables.subscription_refunds;
    expect(record).toMatchObject({
      charge_id: "ch_1",
      user_id: USER,
      stripe_subscription_id: "sub_1",
      invoice_id: "in_1",
      tier: "home_chef",
      billing_cycle: "monthly",
      amount_paid_cents: 799,
      amount_refunded_cents: 799,
      currency: "USD",
      stripe_cancel_status: "canceled",
    });
    expect(db.tables.subscriptions[0]).toMatchObject({ tier: "free", status: "canceled" });
    expect(deps.cancelSubscription).toHaveBeenCalledTimes(1);
    expect(deps.cancelSubscription).toHaveBeenCalledWith("sub_1");
  });

  it("partial (prorated) refund also ends access and stores the partial amount", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const { deps } = fakeStripe();
    await processPaymentEvent(db as never, refundEvent({ amountRefundedCents: 300 }), {
      stripe: deps,
    });
    expect(db.tables.subscription_refunds[0]).toMatchObject({ amount_refunded_cents: 300 });
    expect(db.tables.subscriptions[0].tier).toBe("free");
    expect(deps.cancelSubscription).toHaveBeenCalledTimes(1);
  });

  it("duplicate replay and a second partial refund upsert one record (cumulative amount)", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const { deps } = fakeStripe();
    await processPaymentEvent(db as never, refundEvent({ amountRefundedCents: 300 }), {
      stripe: deps,
    });
    await processPaymentEvent(db as never, refundEvent({ amountRefundedCents: 300 }), {
      stripe: deps,
    });
    await processPaymentEvent(db as never, refundEvent({ amountRefundedCents: 799 }, "evt_r2"), {
      stripe: deps,
    });
    expect(db.tables.subscription_refunds).toHaveLength(1);
    expect(db.tables.subscription_refunds[0].amount_refunded_cents).toBe(799);
    // Already canceled in Stripe: no second cancel call.
    expect(deps.cancelSubscription).toHaveBeenCalledTimes(1);
  });

  it("out of order: subscription.deleted first, then the refund; and refund first, then deleted", async () => {
    const deleted = {
      id: "evt_d",
      type: "subscription.deleted",
      rawType: "customer.subscription.deleted",
      data: { customerId: "cus_1", subscriptionId: "sub_1", subscriptionStatus: "canceled" },
    } as NormalizedWebhookEvent;
    const a = fakeDb({ subscriptions: [paidRow()] });
    const sa = fakeStripe({ subStatus: "canceled" });
    await processPaymentEvent(a as never, deleted, { stripe: sa.deps });
    await processPaymentEvent(a as never, refundEvent(), { stripe: sa.deps });
    expect(a.tables.subscriptions[0]).toMatchObject({ tier: "free", status: "canceled" });
    expect(a.tables.subscription_refunds[0].stripe_cancel_status).toBe("canceled");
    expect(sa.deps.cancelSubscription).not.toHaveBeenCalled();

    const b = fakeDb({ subscriptions: [paidRow()] });
    const sb = fakeStripe();
    await processPaymentEvent(b as never, refundEvent(), { stripe: sb.deps });
    await processPaymentEvent(b as never, deleted, { stripe: sb.deps });
    expect(b.tables.subscriptions[0]).toMatchObject({ tier: "free", status: "canceled" });
  });

  it("a late subscription.updated (active) never re-grants a refunded subscription", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const { deps } = fakeStripe();
    await processPaymentEvent(db as never, refundEvent(), { stripe: deps });
    await processPaymentEvent(
      db as never,
      {
        id: "evt_u",
        type: "subscription.updated",
        rawType: "customer.subscription.updated",
        data: {
          customerId: "cus_1",
          subscriptionId: "sub_1",
          subscriptionStatus: "active",
          subscriptionTier: "home_chef",
          currentPeriodEnd: "2026-12-01T06:55:49.000Z",
        },
      } as NormalizedWebhookEvent
    );
    expect(db.tables.subscriptions[0]).toMatchObject({ tier: "free", status: "canceled" });
  });

  it("refund of a renewal invoice also ends access", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const { deps } = fakeStripe();
    const result = await processPaymentEvent(
      db as never,
      refundEvent({ chargeId: "ch_renewal", paymentRef: "pi_renewal" }),
      { stripe: deps }
    );
    expect(result.status).toBe("processed");
    expect(db.tables.subscriptions[0].tier).toBe("free");
    expect(db.tables.subscription_refunds[0].charge_id).toBe("ch_renewal");
  });

  it("cancel call failing keeps the record, ends access, returns failed for retry; retry converges", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const { deps } = fakeStripe({ cancelFails: 1 });
    const log = vi.fn();
    const first = await processPaymentEvent(db as never, refundEvent(), { stripe: deps, log });
    expect(first.status).toBe("failed");
    expect(db.tables.subscription_refunds[0]).toMatchObject({
      stripe_cancel_status: "failed",
      stripe_cancel_error: "api_error",
    });
    expect(db.tables.subscriptions[0].tier).toBe("free");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("cancel failed"), expect.anything());
    // Status-check retry (check-subscription path).
    const ok = await ensureRefundedSubscriptionCanceled(db as never, deps, "sub_1", log);
    expect(ok).toBe(true);
    expect(db.tables.subscription_refunds[0].stripe_cancel_status).toBe("canceled");
    expect(db.tables.subscription_refunds).toHaveLength(1);
  });

  it("Menu Pass refund is unchanged and stores the refunded amount", async () => {
    const db = fakeDb({
      menu_purchases: [
        {
          id: "p1",
          user_id: USER,
          menu_id: "m1",
          amount_cents: 299,
          provider_payment_ref: "pi_pass",
          status: "paid",
        },
      ],
    });
    const { deps } = fakeStripe();
    const result = await processPaymentEvent(
      db as never,
      refundEvent({ paymentRef: "pi_pass", amountRefundedCents: 299 }),
      { stripe: deps }
    );
    expect(result).toMatchObject({ status: "processed", purchaseId: "p1" });
    expect(db.tables.menu_purchases[0]).toMatchObject({
      status: "refunded",
      refunded_amount_cents: 299,
    });
    expect(db.tables.subscription_refunds ?? []).toHaveLength(0);
    expect(deps.cancelSubscription).not.toHaveBeenCalled();
  });

  it("maps invoices to subscriptions for legacy and newer API payload shapes", () => {
    expect(invoiceSubscriptionId({ subscription: "sub_old" })).toBe("sub_old");
    expect(
      invoiceSubscriptionId({ parent: { subscription_details: { subscription: "sub_new" } } })
    ).toBe("sub_new");
    expect(
      invoiceSubscriptionId({
        lines: { data: [{ parent: { subscription_item_details: { subscription: "sub_line" } } }] },
      })
    ).toBe("sub_line");
    expect(invoiceSubscriptionId({})).toBeNull();
  });

  it("normalizes a newer charge.refunded payload (no charge.invoice) with cumulative amounts", async () => {
    const provider = new StripePaymentProvider({
      checkout: { sessions: { create: vi.fn() } },
      webhooks: {
        constructEventAsync: vi.fn(async () => ({
          id: "evt_x",
          type: "charge.refunded",
          created: 1793529600,
          data: {
            object: {
              id: "ch_9",
              object: "charge",
              amount: 799,
              amount_refunded: 799,
              currency: "usd",
              customer: "cus_1",
              payment_intent: "pi_9",
              created: 1793516150,
              receipt_url: "https://pay.stripe.com/receipts/y",
            },
          },
        })),
      },
    } as never);
    const event = await provider.parseWebhook("{}", "sig", "whsec");
    expect(event.data).toMatchObject({
      chargeId: "ch_9",
      paymentRef: "pi_9",
      chargeAmountCents: 799,
      amountRefundedCents: 799,
      invoiceId: null,
      refundedAt: new Date(1793529600 * 1000).toISOString(),
    });
  });
});

describe("refund safety net", () => {
  it("refunded subscription ids are read per user; stored refunded plan never counts as paid", async () => {
    const db = fakeDb({
      subscription_refunds: [{ charge_id: "ch_1", user_id: USER, stripe_subscription_id: "sub_1" }],
    });
    const ids = await refundedSubscriptionIds(db as never, USER);
    // check-subscription skips these even while Stripe reports them active.
    const stripeList = [liveSub("sub_1", "active")];
    expect(stripeList.find((s) => s.status === "active" && !ids.has(s.id))).toBeUndefined();
    expect(isRefundedSubscription("sub_1", [{ stripe_subscription_id: "sub_1" }])).toBe(true);
    expect(isRefundedSubscription("sub_2", [{ stripe_subscription_id: "sub_1" }])).toBe(false);
  });

  it("resume is refused for a refunded subscription without touching Stripe", async () => {
    const retrieve = vi.fn();
    const outcome = await resumeOwnSubscription(
      {
        loadOwnRow: async () => ({
          tier: "home_chef",
          stripe_subscription_id: "sub_1",
          stripe_customer_id: "cus_1",
        }),
        retrieve,
        update: vi.fn(),
        persist: vi.fn(),
        hasRefund: async (id) => id === "sub_1",
      },
      USER
    );
    expect(outcome).toEqual({ status: 409, body: { code: "subscription_refunded" } });
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("account deletion is allowed at once after a refund (row is Free/canceled)", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const { deps } = fakeStripe();
    await processPaymentEvent(db as never, refundEvent(), { stripe: deps });
    const row = db.tables.subscriptions[0] as Record<string, never>;
    const decision = decideAccountDeletion(row, new Date("2026-11-01T12:00:00Z"));
    expect(decision).toEqual({ enabled: true, block: null, endsAt: null });
    // Mirrors delete-account: blocks only a paid tier that is active/not canceled or in period.
    expect(row.tier).toBe("free");
  });

  it("a new subscription after a refund is a new subscription with no leftover block", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const { deps } = fakeStripe();
    await processPaymentEvent(db as never, refundEvent(), { stripe: deps });
    // New subscription sub_2 arrives (created/updated webhook).
    db.tables.subscriptions[0].stripe_subscription_id = "sub_2";
    const result = await processPaymentEvent(
      db as never,
      {
        id: "evt_new",
        type: "subscription.updated",
        rawType: "customer.subscription.created",
        data: {
          customerId: "cus_1",
          subscriptionId: "sub_2",
          subscriptionStatus: "active",
          subscriptionTier: "pro_host",
          billingCycle: "annual",
          currentPeriodEnd: "2027-11-01T00:00:00.000Z",
          subscriptionStartedAt: "2026-11-02T00:00:00.000Z",
          periodStart: "2026-11-02T00:00:00.000Z",
          periodEnd: "2027-11-01T00:00:00.000Z",
        },
      } as NormalizedWebhookEvent
    );
    expect(result.status).toBe("processed");
    expect(db.tables.subscriptions[0]).toMatchObject({ tier: "pro_host", status: "active" });
    // New start record for the new Stripe subscription (first-payment guarantee restarts).
    expect(db.rpc).toHaveBeenCalledWith(
      "record_subscription_start",
      expect.objectContaining({ p_subscription: "sub_2", p_user: USER })
    );
    const ids = await refundedSubscriptionIds(db as never, USER);
    expect(ids.has("sub_2")).toBe(false);
    // A late event for the old refunded subscription leaves the new plan untouched.
    await processPaymentEvent(
      db as never,
      {
        id: "evt_old",
        type: "subscription.deleted",
        rawType: "customer.subscription.deleted",
        data: { customerId: "cus_1", subscriptionId: "sub_1", subscriptionStatus: "canceled" },
      } as NormalizedWebhookEvent
    );
    expect(db.tables.subscriptions[0]).toMatchObject({ tier: "pro_host", status: "active" });
  });
});

describe("missed subscription refund recovery", () => {
  const charge = (amount = 799) => ({
    id: "ch_1",
    customer: "cus_1",
    amount: 799,
    amount_refunded: amount,
    currency: "usd",
    created: 1793516150,
    payment_intent: "pi_1",
  });
  const sub = () => ({
    ...liveSub(),
    latest_invoice: {
      id: "in_1",
      status: "paid",
      amount_paid: 799,
      parent: { subscription_details: { subscription: "sub_1" } },
    },
  });
  const reader = (amount = 799) => ({
    charge: vi.fn(async () => charge(amount)),
    intent: vi.fn(async () => ({ latest_charge: charge(amount) })),
    invoicePayments: vi.fn(async () => [
      {
        status: "paid",
        payment: { type: "payment_intent", payment_intent: { latest_charge: charge(amount) } },
      },
    ]),
  });
  for (const order of ["missed", "webhook first", "reconcile first", "race"] as const)
    it(`${order}: active Home Chef, fully refunded $7.99 charge, zero records converges to Free and one record`, async () => {
      const db = fakeDb({ subscriptions: [paidRow()] });
      const { deps, state } = fakeStripe();
      const read = reader();
      const reconcile = () => reconcileSubscriptionRefund(db, sub(), USER, new Set(), deps, read);
      const webhook = () => handleSubscriptionRefund(db, refundEvent(), deps);
      if (order === "webhook first") {
        await webhook();
        await reconcile();
      } else if (order === "reconcile first") {
        await reconcile();
        await webhook();
      } else if (order === "race") await Promise.all([reconcile(), webhook()]);
      else await reconcile();
      expect(db.tables.subscription_refunds).toHaveLength(1);
      expect(db.tables.subscription_refunds[0]).toMatchObject({
        amount_refunded_cents: 799,
        amount_paid_cents: 799,
        stripe_cancel_status: "canceled",
      });
      expect(db.tables.subscriptions[0].tier).toBe("free");
      expect(state.status).toBe("canceled");
      expect(read.invoicePayments).toHaveBeenCalledTimes(1);
      expect(read.charge).not.toHaveBeenCalled();
      expect(read.intent).not.toHaveBeenCalled();
    });
  it("partial refund ends access through the same handler", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const { deps } = fakeStripe();
    await reconcileSubscriptionRefund(db, sub(), USER, new Set(), deps, reader(300));
    expect(db.tables.subscription_refunds[0].amount_refunded_cents).toBe(300);
    expect(db.tables.subscriptions[0].tier).toBe("free");
  });
  it("unrefunded active plan is untouched", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const { deps } = fakeStripe();
    expect(await reconcileSubscriptionRefund(db, sub(), USER, new Set(), deps, reader(0))).toEqual({
      status: "unchanged",
    });
    expect(db.tables.subscriptions[0].tier).toBe("home_chef");
    expect(db.tables.subscription_refunds ?? []).toHaveLength(0);
    expect(deps.cancelSubscription).not.toHaveBeenCalled();
  });
  for (const status of ["canceled", "past_due", "trialing"])
    it(`no extra Stripe read for ${status}`, async () => {
      const db = fakeDb({ subscriptions: [paidRow()] });
      const { deps } = fakeStripe();
      const read = reader();
      await reconcileSubscriptionRefund(db, { ...sub(), status }, USER, new Set(), deps, read);
      expect(read.invoicePayments).not.toHaveBeenCalled();
    });
  it("recorded refund skips charge read", async () => {
    const read = reader();
    const { deps } = fakeStripe();
    await reconcileSubscriptionRefund(fakeDb({}), sub(), USER, new Set(["sub_1"]), deps, read);
    expect(read.invoicePayments).not.toHaveBeenCalled();
  });
  it("Stripe read failure logs a reference without modifying the plan or crashing", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const { deps } = fakeStripe();
    const read = reader();
    read.invoicePayments.mockRejectedValueOnce(new Error("provider unavailable"));
    const log = vi.fn();
    const consoleLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const outcome = await reconcileSubscriptionRefund(db, sub(), USER, new Set(), deps, read, log);
    expect(outcome).toMatchObject({
      status: "unverified",
      reference: expect.stringMatching(/^[A-Z0-9]{10}$/),
    });
    expect(db.tables.subscriptions[0].tier).toBe("home_chef");
    expect(deps.cancelSubscription).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.any(String), { reference: outcome.reference });
    consoleLog.mockRestore();
  });
  for (const shape of ["charge", "intent", "expanded"])
    it(`legacy ${shape} uses at most one extra read`, async () => {
      const read = reader();
      const invoice = {
        id: "in_1",
        status: "paid",
        amount_paid: 799,
        subscription: "sub_1",
        ...(shape === "charge"
          ? { charge: "ch_1" }
          : shape === "intent"
            ? { payment_intent: "pi_1" }
            : { charge: charge() }),
      };
      expect(
        (await latestPaidCharge({ ...liveSub(), latest_invoice: invoice }, read))?.charge
          .amount_refunded
      ).toBe(799);
      expect(
        read.charge.mock.calls.length +
          read.intent.mock.calls.length +
          read.invoicePayments.mock.calls.length
      ).toBe(shape === "expanded" ? 0 : 1);
    });
  it("failed cancellation retains the record and Free plan for subsequent retry", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const { deps } = fakeStripe({ cancelFails: 1 });
    const ids = new Set<string>();
    expect(await reconcileSubscriptionRefund(db, sub(), USER, ids, deps, reader())).toEqual({
      status: "refunded",
    });
    expect(ids.has("sub_1")).toBe(true);
    expect(db.tables.subscriptions[0].tier).toBe("free");
    expect(db.tables.subscription_refunds[0].stripe_cancel_status).toBe("failed");
  });

  it("recovery persistence failure logs a reference and returns stored-access fallback, never a page failure", async () => {
    const db = fakeDb({ subscriptions: [paidRow()] });
    const from = db.from;
    db.from = (table) =>
      table === "subscription_refunds"
        ? (Object.assign(from(table) as object, {
            upsert: async () => ({ error: { code: "40001" } }),
          }) as never)
        : from(table);
    const { deps } = fakeStripe();
    const log = vi.fn();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await reconcileSubscriptionRefund(db, sub(), USER, new Set(), deps, reader(), log)
    ).toMatchObject({ status: "unverified", reference: expect.stringMatching(/^[A-Z0-9]{10}$/) });
    expect(db.tables.subscriptions[0].tier).toBe("home_chef");
    expect(deps.cancelSubscription).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it("a terminal cancellation skips Stripe even with a stale active snapshot", async () => {
    const db = fakeDb({
      subscription_refunds: [{ stripe_subscription_id: "sub_1", stripe_cancel_status: "canceled" }],
    });
    const { deps } = fakeStripe();
    expect(await ensureRefundedSubscriptionCanceled(db, deps, "sub_1", vi.fn(), liveSub())).toBe(
      true
    );
    expect(deps.cancelSubscription).not.toHaveBeenCalled();
  });

  it("missing invoice expansion fails safe without another read", async () => {
    const read = reader();
    await expect(latestPaidCharge({ ...liveSub(), latest_invoice: "in_1" }, read)).rejects.toThrow(
      "refund_invoice_not_expanded"
    );
    expect(read.invoicePayments).not.toHaveBeenCalled();
  });

  for (const scenario of ["refunded", "read fails paid", "read fails free", "no refund"] as const)
    it(`actual check-subscription handler: ${scenario}`, async () => {
      const db = fakeDb({
        subscriptions: [
          scenario === "read fails free" ? { ...paidRow(), tier: "free" } : paidRow(),
        ],
      });
      const cancel = vi.fn(async () => ({ ...sub(), status: "canceled" }));
      const payments = vi.fn(async () => {
        if (scenario.startsWith("read fails")) throw new Error("Stripe read unavailable");
        return {
          data: [
            {
              status: "paid",
              payment: {
                payment_intent: { latest_charge: charge(scenario === "no refund" ? 0 : 799) },
              },
            },
          ],
        };
      });
      const sdk = {
        customers: { list: vi.fn(async () => ({ data: [{ id: "cus_1" }] })) },
        subscriptions: { list: vi.fn(async () => ({ data: [sub()] })), cancel, retrieve: vi.fn() },
        invoicePayments: { list: payments },
      };
      let handler: ((request: Request) => Promise<Response>) | undefined;
      const source = ts.transpileModule(
        readFileSync("supabase/functions/check-subscription/index.ts", "utf8"),
        { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
      ).outputText;
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      runInNewContext(source, {
        exports: {},
        Request,
        Response,
        console: { log: vi.fn() },
        Deno: { env: { get: () => "synthetic" } },
        require: (path: string) => {
          if (path.includes("http/server"))
            return {
              serve: (fn: typeof handler) => {
                handler = fn;
              },
            };
          if (path.includes("stripe@"))
            return {
              default: function () {
                return sdk;
              },
            };
          if (path.includes("supabase-js"))
            return {
              createClient: () => ({
                ...db,
                auth: {
                  getUser: async () => ({
                    data: { user: { id: USER, email: "test@example.test" } },
                    error: null,
                  }),
                },
              }),
            };
          if (path.includes("cors")) return { buildCorsHeaders: () => ({}) };
          if (path.includes("recovery-flight"))
            return { claimRecovery: async () => "test-lease", releaseRecovery: async () => {} };
          if (path.includes("checkout-session-authorization")) return checkoutSessionAuthorization;
          if (path.includes("billing-request")) return billingRequestModule;
          if (path.includes("failure")) return failureModule;
          if (path.includes("subscription-refund")) return refundModule;
          if (path.includes("subscription-reconcile")) return reconcileModule;
          if (path.includes("subscription-state")) return stateModule;
          if (path.includes("stripe-refund-deps")) return { stripeRefundDeps };
          if (path.includes("billing-settings"))
            return {
              loadBillingSettings: async () => ({
                products: new Map([["prod_home", "home_chef"]]),
              }),
            };
          return {};
        },
      });
      if (!handler) throw new Error("handler not registered");
      const response = await handler(
        new Request("https://eatae.xyz", {
          method: "POST",
          headers: { Authorization: "Bearer synthetic" },
          body: "{}",
        })
      );
      expect(response.status).toBe(200);
      const result = await response.json();
      expect(result.tier).toBe(
        scenario === "read fails paid" || scenario === "no refund" ? "home_chef" : "free"
      );
      expect(payments).toHaveBeenCalledTimes(1);
      expect(sdk.subscriptions.retrieve).not.toHaveBeenCalled();
      if (scenario === "refunded") {
        expect(cancel).toHaveBeenCalledExactlyOnceWith("sub_1", {
          prorate: false,
          invoice_now: false,
        });
        expect(result.refunded).toBe(true);
        expect(db.tables.subscription_refunds).toHaveLength(1);
      } else if (scenario.startsWith("read fails")) {
        expect(result.refundCheck).toBe("unavailable");
        expect(result.reference).toMatch(/^[A-Z0-9]{10}$/);
        expect(cancel).not.toHaveBeenCalled();
        expect(db.tables.subscriptions[0].tier).toBe(
          scenario === "read fails paid" ? "home_chef" : "free"
        );
        expect(db.rpc).not.toHaveBeenCalled();
      } else {
        expect(result.subscribed).toBe(true);
        expect(result.refunded).toBe(false);
        expect(cancel).not.toHaveBeenCalled();
      }
      errors.mockRestore();
    });
});
