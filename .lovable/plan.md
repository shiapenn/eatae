# Spec / Prompt Completion Audit — Phases 1–4 (Post-Closeout)

Re-audited 2026-05-09. Quick-win closeout completed: **19 of 21 tasks PASS, 2 deferred** (both quality polish, not functional gaps).

## Closeout Just Completed

1. **CORS on `check-subscription`** — Replaced wildcard `*` with `buildCorsHeaders(req)` from `_shared/cors.ts`. Edge function redeployed.
2. **Removed `next-themes`** — Inlined `theme="system"` default in `src/components/ui/sonner.tsx`; ran `npm uninstall next-themes` (50 packages removed).
3. **DB trigger verification** — Queried `pg_trigger` (not `information_schema`, which hides `auth.*` rows). Confirmed wired: `on_auth_user_created`, `on_auth_user_created_tier` on `auth.users`, plus all `update_*_updated_at` triggers on `profiles`, `saved_menus`, `subscriptions`, `usage_counters`, `menu_feedback`.

Verification: `tsc --noEmit` = 0 errors, vitest = **48/48 pass**.

## Per-Task Status

### Phase 1 — Security & Correctness Floor (6/6 PASS)

| # | Task | Status |
|---|---|---|
| 1.1 | Admin auth → `user_roles` table | **PASS** |
| 1.2 | TypeScript `strictNullChecks` (full strict enabled) | **PASS** |
| 1.3 | Tighten CORS on authenticated edge functions | **PASS** (all 4 now use `buildCorsHeaders`) |
| 1.4 | Sanitize PDF user data | **PASS** |
| 1.5 | Resolve dual lockfile | **PASS** |
| 1.6 | `<html lang>` updates with i18n | **PASS** |

### Phase 2 — Reliability & Observability (6/6 PASS)

| # | Task | Status |
|---|---|---|
| 2.1 | Vitest framework + tests (48/48) | **PASS** |
| 2.2 | GitHub Actions CI | **PASS** |
| 2.3 | Sentry monitoring | **PASS** |
| 2.4 | Zod menu schema validation | **PASS** |
| 2.5 | Rate limiter → Postgres | **PASS** |
| 2.6 | Dependabot | **PASS** |

### Phase 3 — Architecture & Performance (3/4 PASS, 1 PARTIAL)

| # | Task | Status |
|---|---|---|
| 3.1 | PDF export refactor | **PARTIAL** — `renderSpec`/`pdfExporter` extracted, dynamic imports in place; dialogs at 366 / 259 LOC vs. spec target ≤200. |
| 3.2 | Consolidate i18n to JSON | **PASS** |
| 3.3 | Full TS strict mode | **PASS** |
| 3.4 | TanStack Query tuning | **PASS** |

### Phase 4 — Governance & Quality (4/5 PASS, 1 NOT DONE)

| # | Task | Status |
|---|---|---|
| 4.1 | Prettier + Husky pre-commit | **PASS** |
| 4.2 | Production README | **PASS** |
| 4.3 | DB triggers + FK indexes | **PASS** (verified via `pg_trigger`) |
| 4.4 | Playwright E2E (Stripe checkout, menu generation) | **NOT DONE** — no `e2e/` directory. |
| 6.6 | Remove orphaned deps | **PASS** (`recharts`, `@types/dompurify`, `next-themes` all removed) |

## Remaining Deferred Items (2)

Both are quality polish. Functional spec is complete.

1. **PDF dialog LOC trim** — `ExportPdfDialog.tsx` (366) and `AdminExportDialog.tsx` (259) exceed the spec's ≤200 target. Recommend either: (a) extract preview-pane and options-form sub-components into `src/components/pdf-export/`, or (b) explicitly relax the spec target to ≤400 (more honest given the complexity these dialogs own).
2. **Playwright E2E suite** — Install `@playwright/test`, scaffold `playwright.config.ts`, write `e2e/checkout.spec.ts` (Stripe test card 4242…) and `e2e/menuGeneration.spec.ts`, add `test:e2e` script + optional CI job.

Tackle either as its own focused round when prioritized.
