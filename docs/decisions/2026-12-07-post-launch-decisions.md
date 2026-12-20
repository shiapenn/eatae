# Post-Launch Decisions — 2026-12-07

## Accepted Audit Backlog & Priorities

- Audit report accepted as the post-launch backlog with priority adjustments:
  - **P1 (not P0)**: `payment-reconcile` 5 s `pg_cron` HTTP timeout (accepted for now; changing the scheduled command via Lovable is out of scope because the command embeds a secret unreadable by Lovable).
  - **P1 (not P0)**: `P3-WP02h` missed recurring-renewal payment row repair.
- Shipped on 2026-12-07:
  - `#198` (Task AC): admin SELECT policy on `public.payments` and `public.admin_list_pdf_exports` RPC.
  - `#197` (Task AB): Paddle.js SDK retry cleanup and 20 s load timeout.
  - `#201` (Task AF): billing UI reliability fixes (F-04, F-05, F-06, F-09).
  - `#202` (Task AG): "Most Popular" badge WCAG AA contrast fix (F-02).
  - `#199` (Task AD): enhanced Admin Purchases Ledger UI and Refund check box.
  - `#200` (Task AE): read-only `payment-health-check` Edge Function and `.github/workflows/ops-check.yml`.
  - `#203` (Task AJ): read-only structure-only `GET /transactions` shape verifier (`scripts/monetization/checkPaddleTransactionsShape.ts`).

## Deferred Until After 2026-12-14 (Post 7-Day Watch)

Do not start before 2026-12-14:

- Route code-splitting
- Admin i18n and aria clean-up
- Token and guard extensions
- Payment-ops admin tab
- Runbooks
- Staging environment
- Credit-covered `$0` renewal row handling
- Invoice bucket allow-list

## Launch Sequence & Schedule

1. **Alerts first**: deploy `payment-health-check`, set `PAYMENT_HEALTH_SECRET` in Supabase and GitHub Actions, and verify failure email delivery via `workflow_dispatch` (`simulate_failure=true`).
2. **Ops-check cadence**: payment health runs daily at `01:42 UTC` (`42 1 * * *`), Paddle key expiry runs weekly on Mondays at `08:23 UTC` (`23 8 * * 1`; first alert Mon `2027-01-25`, key expires `2027-02-24`), failed-events window `26 h`, stuck-pending lookback `29 h` (`24 h` cadence + `3 h` min age + `2 h` schedule-delay margin). Rationale: lower cost, with accepted detection delay up to `24 h`.
3. **Live subscription test**: NOT PERFORMED, DROPPED BY OWNER DECISION 2026-12-07 (including live `GET /transactions` shape check via Task AJ — not performed).
4. **Public announcement**: only after alerts are verified.
5. **P3-WP02h (renewal-row repair + 5th health check)**: begin implementation after **2026-12-14**, with target merge by **2026-12-28** (ahead of the first possible monthly renewal around ~2027-01-07). `paid_at = now()` on backfilled rows is accepted.

On 2026-12-07 the Owner dropped the live subscription test and gated the public announcement on verified alerts only.

## Hosted Database State (2026-12-07)

- Migration `0058_admin_read_access.sql` applied on the hosted database, recorded with placeholder `0059_apply_pending_0058.sql` and Drizzle journal `"when": 1796616606468`.
- Generated Supabase TypeScript types updated on `main` to include `public.admin_list_pdf_exports`.
