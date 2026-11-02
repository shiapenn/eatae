/**
 * ## Modification Guide
 * Policy: a client-supplied checkout session ID is only looked up at Stripe after the
 *   server finds a purchase row for that exact session owned by the verified caller, and a
 *   session only unlocks when it is the caller's paid, unrefunded Menu Pass for the menu the
 *   session was created for. Refunded/disputed rows are never flipped back to paid.
 * Logic: pure decisions; callers inject the local row, Stripe session and menu owner facts.
 * Data: runtime-independent (no Deno/Stripe imports) so vitest covers every refusal code.
 */

/** Stripe Checkout session IDs: `cs_test_…` / `cs_live_…`, bounded length. */
const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{8,240}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isCheckoutSessionId = (value: unknown): value is string =>
  typeof value === "string" && SESSION_ID.test(value);
export const isMenuId = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

export type SessionRefusal =
  | "invalid_request"
  | "session_not_found"
  | "session_not_owned"
  | "wrong_mode"
  | "wrong_product"
  | "menu_mismatch"
  | "menu_not_owned"
  | "session_expired"
  | "session_unpaid"
  | "purchase_refunded";

/** HTTP status per refusal; unpaid is a normal polling answer, not an error. */
export const REFUSAL_STATUS: Record<SessionRefusal, number> = {
  invalid_request: 400,
  session_not_found: 404,
  session_not_owned: 404,
  wrong_mode: 403,
  wrong_product: 403,
  menu_mismatch: 403,
  menu_not_owned: 403,
  session_expired: 410,
  session_unpaid: 200,
  purchase_refunded: 409,
};

export interface LocalPurchaseRow {
  id: string;
  user_id: string | null;
  menu_id: string | null;
  status: string;
}

/**
 * Bound check BEFORE any provider call: the session must belong to a purchase row the
 * server created for this caller (create-checkout records every Menu Pass session).
 */
export function boundLocalSession(
  row: LocalPurchaseRow | null,
  callerId: string
): { ok: true } | { ok: false; code: SessionRefusal } {
  if (!row || row.user_id !== callerId) return { ok: false, code: "session_not_found" };
  if (row.status === "refunded" || row.status === "disputed")
    return { ok: false, code: "purchase_refunded" };
  return { ok: true };
}

/** The subset of a Stripe Checkout session these decisions read. */
export interface SessionFacts {
  id: string;
  mode: string | null;
  status: string | null;
  payment_status: string | null;
  client_reference_id?: string | null;
  metadata?: Record<string, string> | null;
  /** Expanded payment intent → latest charge refund facts, when available. */
  payment_intent?:
    | string
    | null
    | {
        id: string;
        status?: string | null;
        latest_charge?:
          | string
          | null
          | {
              refunded?: boolean | null;
              amount_refunded?: number | null;
              disputed?: boolean | null;
            };
      };
}

export const paymentIntentId = (session: Pick<SessionFacts, "payment_intent">): string | null =>
  typeof session.payment_intent === "string"
    ? session.payment_intent
    : (session.payment_intent?.id ?? null);

function chargeRefunded(session: SessionFacts): boolean {
  const pi = session.payment_intent;
  if (!pi || typeof pi === "string") return false;
  const charge = pi.latest_charge;
  if (!charge || typeof charge === "string") return false;
  return Boolean(charge.refunded) || (charge.amount_refunded ?? 0) > 0 || Boolean(charge.disputed);
}

export interface MenuPassDecisionInput {
  session: SessionFacts;
  callerId: string;
  /** Menu ID from the request, if any (only ever used to refuse a mismatch). */
  requestedMenuId?: string | null;
  /** Menu ID of the local purchase row the session was bound to. */
  localMenuId?: string | null;
  /** Owner of the session's menu; `null` when the menu row no longer exists (purged). */
  menuOwnerId: string | null | undefined;
}

export type MenuPassDecision =
  { ok: true; targetMenuId: string } | { ok: false; code: SessionRefusal };

/** Full Menu Pass authorization: owner, mode, product, menu binding, paid, not refunded. */
export function authorizeMenuPassSession(input: MenuPassDecisionInput): MenuPassDecision {
  const { session, callerId } = input;
  const meta = session.metadata ?? {};
  const sessionUser = meta.userId || meta.user_id || session.client_reference_id || null;
  if (!sessionUser || sessionUser !== callerId) return { ok: false, code: "session_not_owned" };
  if (session.mode !== "payment") return { ok: false, code: "wrong_mode" };
  if (meta.type !== "menu_unlock") return { ok: false, code: "wrong_product" };
  const target = meta.menuId || meta.menu_id || null;
  if (!target || !isMenuId(target)) return { ok: false, code: "wrong_product" };
  if (input.requestedMenuId && input.requestedMenuId !== target)
    return { ok: false, code: "menu_mismatch" };
  if (input.localMenuId && input.localMenuId !== target)
    return { ok: false, code: "menu_mismatch" };
  // A purged menu (null owner) still records the payment; an existing foreign menu never does.
  if (input.menuOwnerId && input.menuOwnerId !== callerId)
    return { ok: false, code: "menu_not_owned" };
  if (session.status === "expired") return { ok: false, code: "session_expired" };
  if (session.payment_status !== "paid") return { ok: false, code: "session_unpaid" };
  if (chargeRefunded(session)) return { ok: false, code: "purchase_refunded" };
  return { ok: true, targetMenuId: target };
}

/** Stripe expansion needed for the refund check. */
export const SESSION_EXPAND = ["payment_intent.latest_charge"];
