# Phase 10 — Stage 1 code-only report

Date: 2026-10-30 UTC. Source before final handover: `e8ec644a559f07cc73bea0b9434fe7d8e8a86de9` (Lovable-managed edit revision, **not** verified GitHub main).

## Implemented

- Pricing: only `src/pages/Pricing.tsx:192` changes `showCreateButton` to false; AppHeader unchanged.
- Billing: removes the entire purchase section/query and receipt-only imports; removes `manage`, `receiptsTitle`, `receiptsEmpty` and obsolete `purchaseDate` keys in both locales. Shared purchase helpers/hooks remain for Purchased Menus.
- Purchased Menus: active rows show localized date and actual row currency/amount; no Purchased badge. `src/lib/purchasedMenus.ts` enforces EN MM/DD/YYYY and ZH YYYY/MM/DD. Receipt URLs remain ephemeral, use HTTPS Stripe URL validation, and open with noreferrer/noopener. No receipt means no link; service failure reports a toast with retry.
- Library/Purchased Menus use `src/components/menu/DeleteMenuDialog.tsx`; the identical Trash2 button is visible through group hover/focus-within, its own focus-visible, or media `(hover:none)`. Paid/unpaid confirmation wording stays shared. New owner-scoped `useMenuLibrary` query is invalidated after confirmed delete/restore/permanent-delete. Soft deletion reads trigger-returned lifecycle values rather than inventing a deadline.
- Recently deleted uses a separate permanent-delete confirmation. Success detaches the cached purchase/menu join but preserves the receipt/title; failure keeps the row unchanged.
- `get-purchase-receipt` and `delete-menu-permanently` exist in source, **NOT DEPLOYED**. Both explicitly configure verify_jwt=true and additionally validate JWT claims. Both have phase10-v1 markers. Shared runtime verifies paid purchase ownership before Stripe `payment_intent.latest_charge` expansion; permanent delete verifies menu owner/deleted status, removes mapped owner/menu exports best-effort, then conditional service-deletes only that menu. Purchases are never written by either handler. Existing FK SET NULL behavior remains authoritative.
- Visible preview stamp: `Eatae · 20261030-phase10-v1`; no publication. Existing deployed edge markers unchanged.

## Verification

- Full default test suite: **417 passed, 7 opt-in skipped**, 38 passing files/one skipped. Includes 15 actual HTTP-handler authority/storage/idempotency tests plus real React page/dialog/cache flows against mocked transports.
- Isolated `test:browser`: **1/1 pass** (existing recipe scroll regression).
- Format check, zero-warning src ESLint, seed parity and high-severity dependency audit: **PASS**. Audit inspected 557 packages; four findings are below the requested high threshold.
- Automatic preview: **build OK 2026-10-30T04:14:10Z**. Manual `bun run verify` was **NOT RUN**: project build/typecheck execution is harness-managed. This is not a claim of full verify success.
- Real localhost Pricing at 1440×900 and 375×667: requested stamp, no standalone Create, Log in retained, zero page exceptions. Screenshots: `/tmp/browser/stage1/pricing-1440.png`, `/tmp/browser/stage1/pricing-375.png`. Signed-in Pricing is covered by the real-header React test, not a real owner browser session.
- Authenticated account visual comparison, real Stripe receipts and destructive throwaway flows are **NOT VERIFIED**; Stage 1 is code-only and no new functions are deployed. Stage 5 retains the owner-approved throwaway requirement.
- Disposable PostgreSQL suite **NOT RUN this turn**: no disposable DATABASE_URL/container configured. Stage 1 changes no schema.
- GitHub Actions API read returns **HTTP 404 / Not Found** for the private repository. No authenticated GitHub connection/token is available. All three new hosted jobs are **UNVERIFIED**: Lint, Type-check, Test & Build; Launch-path database safeguards; Browser regressions & dependency audit. No failing hosted test can be named without results.
- No manual commit/push; platform source sync is automatic. New GitHub main hash/push confirmation and resulting handover commit remain **UNVERIFIED**.

## Stop point / safety

Stage 1 implementation is complete, but its full hosted verify/main/three-job gate is unverified. Stage 2 has not started. No migration, secret/setting/data write, storage removal, deployment, publication, checkout session, menu restore/delete/permanent-delete or schedule was performed. Build Stamp remains visible.

Future Stage 4's requested UI checkout conflicts with the master no-checkout-session restriction; no session will be created without explicit clarification. Stages 6–9 remain gated by the exact owner messages.

Migration mapping unchanged: logical 0022 → journal row 19 `0018_phase8_menu_title_snapshot`; logical 0023 → journal row 20 `0019_phase9_saved_menu_lifecycle`.
