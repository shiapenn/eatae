/**
 * ## Modification Guide: owner-run Paddle SANDBOX-ONLY, READ-ONLY subscription snapshot.
 *
 * Sends only GET /subscriptions/{id} and GET /transactions?subscription_id=...&per_page=5.
 * Prints allowlisted fields: subscription status, items, billing period, next_billed_at,
 * scheduled_change, and the last 5 transactions (id suffix, origin, status, totals including
 * credit and grand_total, tax, created_at in UTC). Never prints raw JSON or personal data.
 * Dry run by default (zero HTTP requests); --yes sends the two GET requests.
 */
import { resolve } from "node:path";
import {
  PADDLE_SANDBOX_API_BASE_URL,
  SUB_ID_RE,
  asRecord,
  asString,
  buildPasteBlock,
  formatError,
  formatUtc,
  idSuffix,
  parseFlags,
  resolveSandboxEnv,
  sandboxRequest,
  summarizeError,
  type Env,
  type RunDeps,
} from "./paddleSandboxCommon";

export const SNAPSHOT_USAGE_TEXT = `Usage:
  read -rs PADDLE_API_KEY_SANDBOX && export PADDLE_API_KEY_SANDBOX
  bun run scripts/monetization/paddleSandboxSnapshot.ts --sub <sub_id> [--yes]

Options:
  --sub <sub_id>   Required. Paddle sandbox subscription ID (sub_...).
  --base-url <url> Must be https://sandbox-api.paddle.com (any other host is refused).
  --yes            Send the two read-only GET requests. Without it, dry run sends nothing.
  --help, -h       Print this help and exit.`;

export interface SnapshotArgs {
  help: boolean;
  subscriptionId: string;
  baseUrl: string;
  confirmYes: boolean;
}

export interface SnapshotItem {
  priceId: string | null;
  quantity: number | null;
  status: string | null;
}

export interface SubscriptionSnapshot {
  status: string | null;
  items: SnapshotItem[];
  periodStartsAt: string;
  periodEndsAt: string;
  nextBilledAt: string;
  scheduledChange: { action: string | null; effectiveAt: string } | null;
}

export interface TransactionSnapshot {
  idSuffix: string;
  origin: string | null;
  status: string | null;
  currency: string | null;
  subtotal: string | null;
  tax: string | null;
  credit: string | null;
  creditToBalance: string | null;
  grandTotal: string | null;
  createdAt: string;
}

export function parseSnapshotArgs(argv: readonly string[]): SnapshotArgs {
  if (argv.includes("--help") || argv.includes("-h")) {
    return {
      help: true,
      subscriptionId: "",
      baseUrl: PADDLE_SANDBOX_API_BASE_URL,
      confirmYes: false,
    };
  }
  const { values, bools } = parseFlags(argv, ["--sub", "--base-url"], ["--yes"]);
  const subscriptionId = values["--sub"] ?? "";
  if (!SUB_ID_RE.test(subscriptionId)) {
    throw new Error("Required --sub must be a valid Paddle subscription ID (sub_...).");
  }
  return {
    help: false,
    subscriptionId,
    baseUrl: values["--base-url"] ?? PADDLE_SANDBOX_API_BASE_URL,
    confirmYes: bools["--yes"] === true,
  };
}

export function summarizeSubscription(payload: unknown): SubscriptionSnapshot {
  const data = asRecord(asRecord(payload)?.data);
  const period = asRecord(data?.current_billing_period);
  const scheduled = asRecord(data?.scheduled_change);
  const rawItems = Array.isArray(data?.items) ? data.items : [];
  return {
    status: asString(data?.status),
    items: rawItems.map((raw) => {
      const item = asRecord(raw);
      const price = asRecord(item?.price);
      return {
        priceId: asString(price?.id) ?? asString(item?.price_id),
        quantity: typeof item?.quantity === "number" ? item.quantity : null,
        status: asString(item?.status),
      };
    }),
    periodStartsAt: formatUtc(period?.starts_at),
    periodEndsAt: formatUtc(period?.ends_at),
    nextBilledAt: formatUtc(data?.next_billed_at),
    scheduledChange: scheduled
      ? { action: asString(scheduled.action), effectiveAt: formatUtc(scheduled.effective_at) }
      : null,
  };
}

export function summarizeTransactions(payload: unknown, limit = 5): TransactionSnapshot[] {
  const list = asRecord(payload)?.data;
  if (!Array.isArray(list)) return [];
  return list.slice(0, limit).map((raw) => {
    const txn = asRecord(raw);
    const totals = asRecord(asRecord(txn?.details)?.totals);
    return {
      idSuffix: idSuffix(asString(txn?.id)),
      origin: asString(txn?.origin),
      status: asString(txn?.status),
      currency: asString(totals?.currency_code) ?? asString(txn?.currency_code),
      subtotal: asString(totals?.subtotal),
      tax: asString(totals?.tax),
      credit: asString(totals?.credit),
      creditToBalance: asString(totals?.credit_to_balance),
      grandTotal: asString(totals?.grand_total),
      createdAt: formatUtc(txn?.created_at),
    };
  });
}

export function formatSnapshotLines(
  subscriptionId: string,
  sub: SubscriptionSnapshot,
  txns: readonly TransactionSnapshot[]
): string[] {
  const lines = [
    `subscription: ${subscriptionId}`,
    `status: ${sub.status ?? "null"}`,
    ...sub.items.map(
      (i, idx) =>
        `item[${idx}]: price=${i.priceId ?? "null"} qty=${i.quantity ?? "null"} status=${i.status ?? "null"}`
    ),
    `billing_period: ${sub.periodStartsAt} -> ${sub.periodEndsAt}`,
    `next_billed_at: ${sub.nextBilledAt}`,
    `scheduled_change: ${sub.scheduledChange ? `${sub.scheduledChange.action ?? "null"} @ ${sub.scheduledChange.effectiveAt}` : "none"}`,
    `last_transactions: ${txns.length}`,
    ...txns.map(
      (t) =>
        `txn suffix=${t.idSuffix} origin=${t.origin ?? "null"} status=${t.status ?? "null"} ${t.currency ?? ""} subtotal=${t.subtotal ?? "null"} tax=${t.tax ?? "null"} credit=${t.credit ?? "null"} credit_to_balance=${t.creditToBalance ?? "null"} grand_total=${t.grandTotal ?? "null"} created=${t.createdAt}`
    ),
  ];
  return lines;
}

export async function runSnapshotCli(
  argv: readonly string[],
  env: Env,
  deps: RunDeps = {}
): Promise<{ executed: boolean; paste: string[] }> {
  const log = deps.log ?? ((line: string) => console.log(line));
  const args = parseSnapshotArgs(argv);
  if (args.help) {
    log(SNAPSHOT_USAGE_TEXT);
    return { executed: false, paste: [] };
  }
  const { apiKey, normalizedBaseUrl } = resolveSandboxEnv(env, args.baseUrl);
  const subUrl = `${normalizedBaseUrl}/subscriptions/${encodeURIComponent(args.subscriptionId)}`;
  const txnUrl = `${normalizedBaseUrl}/transactions?subscription_id=${encodeURIComponent(args.subscriptionId)}&order_by=created_at%5BDESC%5D&per_page=5`;

  if (!args.confirmYes) {
    log("=== Paddle Sandbox Snapshot (DRY RUN) ===");
    log(`GET ${subUrl}`);
    log(`GET ${txnUrl}`);
    log("Authorization: Bearer <REDACTED:PADDLE_API_KEY_SANDBOX>");
    log("Dry run complete: pass --yes to send these read-only GET requests.");
    const paste = buildPasteBlock("snapshot dry run", ["dry run only: no request sent"]);
    paste.forEach((l) => log(l));
    return { executed: false, paste };
  }

  const fetchFn = deps.fetchFn ?? fetch;
  const subRes = await sandboxRequest(fetchFn, apiKey, "GET", subUrl);
  if (!subRes.ok) {
    throw new Error(
      `Paddle sandbox GET /subscriptions/{id} failed: ${formatError(summarizeError(subRes.httpStatus, subRes.payload))}`
    );
  }
  const txnRes = await sandboxRequest(fetchFn, apiKey, "GET", txnUrl);
  // [UNVERIFIED] order_by=created_at[DESC] on GET /transactions; on failure the error is reported, not hidden.
  const txnError = txnRes.ok ? null : summarizeError(txnRes.httpStatus, txnRes.payload);

  const sub = summarizeSubscription(subRes.payload);
  const txns = txnRes.ok ? summarizeTransactions(txnRes.payload) : [];
  const lines = formatSnapshotLines(args.subscriptionId, sub, txns);
  if (txnError) lines.push(`transactions_error: ${formatError(txnError)}`);

  log("=== Paddle Sandbox Snapshot ===");
  lines.forEach((l) => log(l));
  const paste = buildPasteBlock("sandbox snapshot", lines);
  paste.forEach((l) => log(l));
  return { executed: true, paste };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/paddleSandboxSnapshot.ts")
) {
  try {
    await runSnapshotCli(process.argv.slice(2), process.env);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
