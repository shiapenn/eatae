// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import adminEn from "@/i18n/admin/en.json";
import {
  buildPaddleTransactionUrl,
  filterPurchases,
  formatRefundSummary,
  getRefundWindowStatus,
  PAYMENT_STATUS_VALUES,
  type PurchaseRow,
} from "@/pages/admin/toolkits/purchasesLedger";

const rpcMock = vi.fn();
const fromMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (...args: unknown[]) => fromMock(...args),
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}));

vi.mock("@/hooks/useAdminLanguage", () => ({
  useAdminLanguage: () => adminEn,
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ language: "en" }),
}));

vi.mock("@/components/admin/AdminLayout", () => ({
  AdminLayout: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

import PurchasesToolkit from "@/pages/admin/toolkits/Purchases";

function makeRow(overrides: Partial<PurchaseRow> = {}): PurchaseRow {
  return {
    id: "pay-1",
    user_id: "user-1111-2222",
    menu_id: "menu-1111-2222",
    provider: "paddle",
    livemode: true,
    kind: "menu_pass",
    provider_session_id: "sess_1",
    provider_payment_ref: "txn_live_01",
    amount_cents: 499,
    tax_cents: 50,
    refunded_amount_cents: 0,
    currency: "USD",
    status: "paid",
    refund_reason: null,
    paid_at: "2026-12-01T00:00:00Z",
    created_at: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

describe("adminPurchasesLedger helpers (Task AD)", () => {
  it("lists all 8 real payment status enum values", () => {
    expect(PAYMENT_STATUS_VALUES).toEqual([
      "pending",
      "paid",
      "partially_refunded",
      "refunded",
      "disputed",
      "canceled",
      "failed",
      "expired",
    ]);
  });

  it("filters by environment, kind, status, and provider_payment_ref search", () => {
    const rows: PurchaseRow[] = [
      makeRow({
        id: "1",
        livemode: true,
        kind: "menu_pass",
        status: "paid",
        provider_payment_ref: "txn_live_pass",
      }),
      makeRow({
        id: "2",
        livemode: true,
        kind: "subscription",
        status: "partially_refunded",
        provider_payment_ref: "txn_live_sub",
      }),
      makeRow({
        id: "3",
        livemode: false,
        kind: "subscription",
        status: "paid",
        provider_payment_ref: "txn_sbx_sub",
      }),
    ];

    expect(
      filterPurchases(rows, { environment: "live", kind: "all", status: "all", search: "" }).map(
        (r) => r.id
      )
    ).toEqual(["1", "2"]);

    expect(
      filterPurchases(rows, { environment: "sandbox", kind: "all", status: "all", search: "" }).map(
        (r) => r.id
      )
    ).toEqual(["3"]);

    expect(
      filterPurchases(rows, {
        environment: "all",
        kind: "subscription",
        status: "partially_refunded",
        search: "",
      }).map((r) => r.id)
    ).toEqual(["2"]);

    expect(
      filterPurchases(rows, {
        environment: "all",
        kind: "all",
        status: "all",
        search: "TXN_SBX_SUB",
      }).map((r) => r.id)
    ).toEqual(["3"]);
  });

  it("computes refund window accurately at day 0, 29, 30, and 31", () => {
    const paidAt = "2026-11-01T12:00:00Z";
    const baseMs = Date.parse(paidAt);
    const dayMs = 86_400_000;

    expect(getRefundWindowStatus(paidAt, baseMs)).toEqual({ kind: "within", day: 0 });
    expect(getRefundWindowStatus(paidAt, baseMs + 29 * dayMs)).toEqual({ kind: "within", day: 29 });
    expect(getRefundWindowStatus(paidAt, baseMs + 30 * dayMs)).toEqual({ kind: "within", day: 30 });
    expect(getRefundWindowStatus(paidAt, baseMs + 31 * dayMs)).toEqual({ kind: "past" });
    expect(getRefundWindowStatus(null, baseMs)).toEqual({ kind: "none" });
  });

  it("formats partial and full refund labels with formatMoney", () => {
    expect(formatRefundSummary(250, 499, "USD", "en", adminEn.refundedOf)).toBe(
      "Refunded $2.50 of $4.99"
    );
    expect(formatRefundSummary(499, 499, "USD", "en", adminEn.refundedOf)).toBe(
      "Refunded $4.99 of $4.99"
    );
    expect(formatRefundSummary(0, 499, "USD", "en", adminEn.refundedOf)).toBeNull();
  });

  it("builds live and sandbox Paddle transaction URLs", () => {
    expect(buildPaddleTransactionUrl("paddle", "txn_01live", true)).toBe(
      "https://vendors.paddle.com/transactions-v2/txn_01live"
    );
    expect(buildPaddleTransactionUrl("paddle", "txn_01sbx", false)).toBe(
      "https://sandbox-vendors.paddle.com/transactions-v2/txn_01sbx"
    );
    expect(buildPaddleTransactionUrl("stripe", "ch_123", true)).toBeNull();
  });
});

describe("PurchasesToolkit UI (Task AD)", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    rpcMock.mockReset();
    fromMock.mockReset();
  });

  afterEach(() => {
    container.remove();
  });

  function mockLedgerRows(rows: PurchaseRow[]) {
    fromMock.mockReturnValue({
      select: vi.fn().mockReturnValue({
        order: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue({ data: rows, error: null }),
        }),
      }),
    });
  }

  it("shows environment-aware empty state for Live when only Sandbox rows exist", async () => {
    mockLedgerRows([makeRow({ id: "sbx-1", livemode: false })]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <PurchasesToolkit />
          </MemoryRouter>
        </QueryClientProvider>
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(container.textContent).toContain("No matching purchases in Live.");

    await act(async () => {
      root.unmount();
    });
  });

  it("shows empty ledger message with active Live environment when no rows exist", async () => {
    mockLedgerRows([]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <PurchasesToolkit />
          </MemoryRouter>
        </QueryClientProvider>
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(container.textContent).toContain("No purchases recorded for Live yet.");

    await act(async () => {
      root.unmount();
    });
  });

  it("calls admin_refund_eligibility RPC with expected payload, renders only sanitized fields, and handles 42501", async () => {
    mockLedgerRows([]);
    rpcMock.mockResolvedValueOnce({
      data: {
        accountDeleted: false,
        email: "customer@example.test",
        userId: "u-secret-id",
        subscription: {
          eligible: true,
          reason: "eligible",
          daysSinceStart: 5,
          exportsCounted: 0,
        },
        menuPasses: [
          {
            eligible: false,
            reason: "exported_since_purchase",
            daysSincePurchase: 12,
            exportedSincePurchase: true,
          },
        ],
      },
      error: null,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <PurchasesToolkit />
          </MemoryRouter>
        </QueryClientProvider>
      );
    });

    const emailInput = container.querySelector<HTMLInputElement>('input[type="email"]');
    expect(emailInput).toBeTruthy();

    await act(async () => {
      const nativeValueSetter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )?.set;
      nativeValueSetter?.call(emailInput, "customer@example.test");
      emailInput!.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const form = emailInput!.closest("form")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    expect(rpcMock).toHaveBeenCalledTimes(1);
    const [fnName, params] = rpcMock.mock.calls[0] as [string, Record<string, string>];
    expect(fnName).toBe("admin_refund_eligibility");
    expect(params.p_email).toBe("customer@example.test");
    expect(Number.isNaN(Date.parse(params.p_as_of))).toBe(false);

    // Renders eligibility, days since purchase, clean PDF exports counted, exported since purchase
    expect(container.textContent).toContain("Eligible");
    expect(container.textContent).toContain("Days since purchase: 5");
    expect(container.textContent).toContain("Clean PDF exports counted: 0");
    expect(container.textContent).toContain("Days since purchase: 12");
    expect(container.textContent).toContain("Exported since purchase: Yes");
    // Does not render raw email or userId in the result display
    expect(container.textContent).not.toContain("u-secret-id");
    expect(container.textContent).not.toContain("customer@example.test");

    // 42501 error renders admin-required notification
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "admin_required" },
    });

    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    expect(container.textContent).toContain("Admin access required (42501).");

    await act(async () => {
      root.unmount();
    });
  });
});
