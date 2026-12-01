/**
 * ## Modification Guide: shared engine for paddleSandboxRefund.ts and paddleSandboxCredit.ts.
 *
 * Creates a Paddle adjustment (POST /adjustments) for a SANDBOX transaction.
 * - Full adjustment (no --amount): { action, type: "full", transaction_id, reason }.
 * - Partial adjustment (--amount in minor units): needs one transaction line item. The item id is
 *   read with a read-only GET /transactions/{id} (or given with --item); more than one line item
 *   without --item is refused.
 * Requires --yes to send anything. Without it, a dry run prints the request body only.
 *
 * [UNVERIFIED] Paddle documentation facts (from public docs search summary, not from a live sandbox run):
 * - POST /adjustments exists in sandbox with the same shape as live.
 * - action "refund" needs a completed transaction; on live it usually starts as pending_approval, and
 *   the sandbox is documented to auto-approve refunds on a schedule (about every 10 minutes). Run the
 *   snapshot script afterwards to see the real status.
 * - action "credit" is documented as approved immediately; whether a credit on a completed automatically
 *   collected transaction becomes customer balance that covers the next renewal MUST be confirmed with
 *   the snapshot script (credit and credit_to_balance totals) before relying on it.
 */
import {
  PADDLE_SANDBOX_API_BASE_URL,
  TXN_ID_RE,
  TXN_ITEM_ID_RE,
  asRecord,
  asString,
  buildPasteBlock,
  formatError,
  formatUtc,
  idSuffix,
  parseFlags,
  resolveSandboxEnv,
  sandboxRequest,
  sanitizeShortDetail,
  summarizeError,
  type Env,
  type RunDeps,
} from "./paddleSandboxCommon";

export type AdjustmentAction = "refund" | "credit";

export interface AdjustmentArgs {
  help: boolean;
  transactionId: string;
  amount: string | null;
  itemId: string | null;
  reason: string;
  baseUrl: string;
  confirmYes: boolean;
}

export interface AdjustmentRequestBody {
  action: AdjustmentAction;
  type: "full" | "partial";
  transaction_id: string;
  reason: string;
  items?: Array<{ item_id: string; type: "partial"; amount: string }>;
}

export interface AdjustmentSummary {
  idSuffix: string;
  action: string | null;
  type: string | null;
  status: string | null;
  currency: string | null;
  total: string | null;
  createdAt: string;
}

export function usageText(scriptName: string, action: AdjustmentAction): string {
  return `Usage:
  read -rs PADDLE_API_KEY_SANDBOX && export PADDLE_API_KEY_SANDBOX
  bun run scripts/monetization/${scriptName} --txn <txn_id> --reason <text> [--amount <minor units>] [--item <txnitm_id>] [--yes]

Creates a ${action.toUpperCase()} adjustment on a Paddle SANDBOX transaction.
  --txn <txn_id>        Required. Sandbox transaction ID (txn_...).
  --reason <text>       Required. Free-text reason stored on the adjustment (max 160 chars).
  --amount <minor>      Optional. Partial amount in minor units (e.g. 500 = 5.00). Omit for a full ${action}.
  --item <txnitm_id>    Optional. Line item for a partial amount; otherwise read from the transaction.
  --base-url <url>      Must be https://sandbox-api.paddle.com.
  --yes                 REQUIRED to send. Without it, dry run prints the request body and sends nothing.
  --help, -h            Print this help and exit.`;
}

export function parseAdjustmentArgs(argv: readonly string[]): AdjustmentArgs {
  if (argv.includes("--help") || argv.includes("-h")) {
    return {
      help: true,
      transactionId: "",
      amount: null,
      itemId: null,
      reason: "",
      baseUrl: PADDLE_SANDBOX_API_BASE_URL,
      confirmYes: false,
    };
  }
  const { values, bools } = parseFlags(
    argv,
    ["--txn", "--reason", "--amount", "--item", "--base-url"],
    ["--yes"]
  );
  const transactionId = values["--txn"] ?? "";
  if (!TXN_ID_RE.test(transactionId)) {
    throw new Error("Required --txn must be a valid Paddle transaction ID (txn_...).");
  }
  const reason = sanitizeShortDetail(values["--reason"]);
  if (!reason) {
    throw new Error("Required --reason must be a non-empty text.");
  }
  const amount = values["--amount"] ?? null;
  if (amount !== null && !/^[1-9][0-9]{0,9}$/.test(amount)) {
    throw new Error("--amount must be a positive integer in minor units (e.g. 500).");
  }
  const itemId = values["--item"] ?? null;
  if (itemId !== null && !TXN_ITEM_ID_RE.test(itemId)) {
    throw new Error("--item must be a valid Paddle transaction item ID (txnitm_...).");
  }
  if (itemId !== null && amount === null) {
    throw new Error("--item is only valid together with --amount.");
  }
  return {
    help: false,
    transactionId,
    amount,
    itemId,
    reason,
    baseUrl: values["--base-url"] ?? PADDLE_SANDBOX_API_BASE_URL,
    confirmYes: bools["--yes"] === true,
  };
}

export function buildAdjustmentBody(
  action: AdjustmentAction,
  args: Pick<AdjustmentArgs, "transactionId" | "amount" | "reason">,
  itemId: string | null
): AdjustmentRequestBody {
  if (args.amount === null) {
    return { action, type: "full", transaction_id: args.transactionId, reason: args.reason };
  }
  if (!itemId) {
    throw new Error("Partial adjustment needs a transaction item id.");
  }
  return {
    action,
    type: "partial",
    transaction_id: args.transactionId,
    reason: args.reason,
    items: [{ item_id: itemId, type: "partial", amount: args.amount }],
  };
}

/** Extracts the single line item id from a transaction response; refuses ambiguity. */
export function extractSingleItemId(payload: unknown): string {
  const data = asRecord(asRecord(payload)?.data);
  const lineItems = asRecord(data?.details)?.line_items;
  const ids = Array.isArray(lineItems)
    ? lineItems.map((li) => asString(asRecord(li)?.id)).filter((id): id is string => id !== null)
    : [];
  if (ids.length !== 1) {
    throw new Error(
      `Cannot choose a line item automatically (found ${ids.length}); pass --item <txnitm_id>.`
    );
  }
  return ids[0];
}

export function summarizeAdjustment(payload: unknown): AdjustmentSummary {
  const data = asRecord(asRecord(payload)?.data);
  const totals = asRecord(data?.totals);
  return {
    idSuffix: idSuffix(asString(data?.id)),
    action: asString(data?.action),
    type: asString(data?.type),
    status: asString(data?.status),
    currency: asString(data?.currency_code),
    total: asString(totals?.total),
    createdAt: formatUtc(data?.created_at),
  };
}

export async function runAdjustmentCli(
  action: AdjustmentAction,
  scriptName: string,
  argv: readonly string[],
  env: Env,
  deps: RunDeps = {}
): Promise<{ executed: boolean; paste: string[] }> {
  const log = deps.log ?? ((line: string) => console.log(line));
  const args = parseAdjustmentArgs(argv);
  if (args.help) {
    log(usageText(scriptName, action));
    return { executed: false, paste: [] };
  }
  const { apiKey, normalizedBaseUrl } = resolveSandboxEnv(env, args.baseUrl);
  const adjustUrl = `${normalizedBaseUrl}/adjustments`;
  const txnUrl = `${normalizedBaseUrl}/transactions/${encodeURIComponent(args.transactionId)}`;

  if (!args.confirmYes) {
    const body = buildAdjustmentBody(action, args, args.itemId ?? "<ITEM_ID_FROM_GET>");
    log(`=== Paddle Sandbox ${action} adjustment (DRY RUN) ===`);
    if (args.amount !== null && args.itemId === null) log(`Preflight: GET ${txnUrl}`);
    log(`POST ${adjustUrl}`);
    log("Authorization: Bearer <REDACTED:PADDLE_API_KEY_SANDBOX>");
    log(`Body: ${JSON.stringify(body)}`);
    log("Dry run complete: pass --yes to create the adjustment in the Paddle sandbox.");
    const paste = buildPasteBlock(`${action} dry run`, [
      `txn suffix=${idSuffix(args.transactionId)}`,
      `body: ${JSON.stringify(body)}`,
      "dry run only: no request sent",
    ]);
    paste.forEach((l) => log(l));
    return { executed: false, paste };
  }

  const fetchFn = deps.fetchFn ?? fetch;
  let itemId = args.itemId;
  if (args.amount !== null && itemId === null) {
    const txnRes = await sandboxRequest(fetchFn, apiKey, "GET", txnUrl);
    if (!txnRes.ok) {
      throw new Error(
        `Paddle sandbox GET /transactions/{id} failed: ${formatError(summarizeError(txnRes.httpStatus, txnRes.payload))}`
      );
    }
    itemId = extractSingleItemId(txnRes.payload);
  }
  const body = buildAdjustmentBody(action, args, itemId);
  const res = await sandboxRequest(fetchFn, apiKey, "POST", adjustUrl, body);
  if (!res.ok) {
    throw new Error(
      `Paddle sandbox POST /adjustments failed: ${formatError(summarizeError(res.httpStatus, res.payload))}`
    );
  }
  const summary = summarizeAdjustment(res.payload);
  const lines = [
    `txn suffix=${idSuffix(args.transactionId)}`,
    `adjustment suffix=${summary.idSuffix} action=${summary.action ?? "null"} type=${summary.type ?? "null"} status=${summary.status ?? "null"}`,
    `total=${summary.total ?? "null"} ${summary.currency ?? ""}`.trim(),
    `created=${summary.createdAt}`,
    action === "refund"
      ? "[UNVERIFIED] sandbox auto-approval timing: run paddleSandboxSnapshot.ts later to confirm status."
      : "[UNVERIFIED] credit effect on next renewal: run paddleSandboxSnapshot.ts and check credit_to_balance.",
  ];
  log(`=== Paddle Sandbox ${action} adjustment created ===`);
  lines.forEach((l) => log(l));
  const paste = buildPasteBlock(`${action} result`, lines);
  paste.forEach((l) => log(l));
  return { executed: true, paste };
}
