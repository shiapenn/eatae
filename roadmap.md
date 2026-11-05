# Eatae Roadmap

## Payment Architecture (docs/plans/payment-architecture.md)

Active roadmap: provider-neutral payment architecture in 7 phases (42 work packages).

### Payment architecture work packages (2026-11-04)

- [x] Log owner decisions DL1–DL13 in the plan and P0-WP01.
- [x] Write 42 self-contained WPs (Phases 0, 1, 2, 4 full; 3, 5, 6 staged) with actor, exit gate and manual actions; contract doc; registry and index.
- [ ] Expand Phase 3 and Phase 5 specs after their preceding gates pass (blocked on Phase 2 gate / Paddle go-live).

### Phase 0: Decisions, accounts and spikes

- [ ] [P0-WP01](docs/work-packages/payment-architecture/p0-wp01-decision-log.md): Confirm decision log
- [ ] [P0-WP02](docs/work-packages/payment-architecture/p0-wp02-paddle-application.md): Paddle sandbox and live application
- [ ] [P0-WP03](docs/work-packages/payment-architecture/p0-wp03-webhook-path-spike.md): Spike A: webhook path form
- [x] [P0-WP04](docs/work-packages/payment-architecture/p0-wp04-hmac-verification-spike.md): Spike B: Web Crypto HMAC verification
- [ ] [P0-WP05](docs/work-packages/payment-architecture/p0-wp05-paddle-fixtures.md): Spike C: Paddle sandbox fixtures
- [ ] [P0-WP06](docs/work-packages/payment-architecture/p0-wp06-table-retirement-question.md): Spike D: schema reset question
- [ ] [P0-WP07](docs/work-packages/payment-architecture/p0-wp07-local-toolchain.md): Spike E: local toolchain

### Phase 1: Neutral data model

- [ ] [P1-WP01](docs/work-packages/payment-architecture/p1-wp01-neutral-tables.md): Neutral payment tables and RLS
- [ ] [P1-WP02](docs/work-packages/payment-architecture/p1-wp02-ported-triggers.md): Port safety triggers
- [ ] [P1-WP03a](docs/work-packages/payment-architecture/p1-wp03a-core-functions.md): Core transactional functions
- [ ] [P1-WP03b](docs/work-packages/payment-architecture/p1-wp03b-operational-functions.md): Operational database functions
- [ ] [P1-WP04](docs/work-packages/payment-architecture/p1-wp04-seed-catalog.md): Seed providers, routes, catalog and Menu Pass price
- [ ] [P1-WP05](docs/work-packages/payment-architecture/p1-wp05-sql-safeguards.md): Batch apply Phase 1, safeguards and types
- [ ] [P1-WP06](docs/work-packages/payment-architecture/p1-wp06-frozen-contract.md): Frozen contract: PaymentAdapter and NormalizedPaymentEvent

### Phase 2: Adapter layer, unified webhook and Stripe parity (cutover)

- [ ] [P2-WP01](docs/work-packages/payment-architecture/p2-wp01-adapter-core.md): Adapter core and contract test harness
- [ ] [P2-WP02](docs/work-packages/payment-architecture/p2-wp02-stripe-adapter.md): Stripe adapter with parity
- [ ] [P2-WP03](docs/work-packages/payment-architecture/p2-wp03-unified-webhook.md): Unified payment-webhook
- [ ] [P2-WP04](docs/work-packages/payment-architecture/p2-wp04-edge-functions.md): Port remaining payment edge functions
- [ ] [P2-WP05](docs/work-packages/payment-architecture/p2-wp05-cutover-migration.md): Cutover migration and rollback
- [ ] [P2-WP06](docs/work-packages/payment-architecture/p2-wp06-frontend-cutover.md): Frontend cutover
- [ ] [P2-WP07](docs/work-packages/payment-architecture/p2-wp07-payment-reconcile.md): Reconcile and retry crons
- [ ] [P2-WP08](docs/work-packages/payment-architecture/p2-wp08-stripe-parity-matrix.md): Stripe test parity matrix
- [ ] [P2-WP09](docs/work-packages/payment-architecture/p2-wp09-replay-test.md): Replay verification test
- [ ] [P2-WP10](docs/work-packages/payment-architecture/p2-wp10-stripe-sandbox-workflow.md): Stripe test workflow in CI

### Phase 3: Paddle live

- [ ] [P3-WP01](docs/work-packages/payment-architecture/p3-wp01-paddle-adapter.md): Paddle adapter
- [ ] [P3-WP02](docs/work-packages/payment-architecture/p3-wp02-paddle-sync-catalog.md): sync-catalog for Paddle
- [ ] [P3-WP03](docs/work-packages/payment-architecture/p3-wp03-paddle-overlay.md): Paddle.js overlay and management links
- [ ] [P3-WP04](docs/work-packages/payment-architecture/p3-wp04-paddle-sandbox-matrix.md): Paddle sandbox scenario matrix
- [ ] [P3-WP05](docs/work-packages/payment-architecture/p3-wp05-paddle-go-live.md): Paddle go-live and rollback check

### Phase 4: Legal copy and billing profile

- [ ] [P4-WP00](docs/work-packages/payment-architecture/p4-wp00-billing-profile-and-templates.md): Billing profile settings and legal templates
- [ ] [P4-WP01](docs/work-packages/payment-architecture/p4-wp01-merchant-disclosure.md): Merchant disclosure and processor list
- [ ] [P4-WP02](docs/work-packages/payment-architecture/p4-wp02-terms-and-refund.md): Terms of sale and refund policy
- [ ] [P4-WP03](docs/work-packages/payment-architecture/p4-wp03-checkout-branding-and-cookies.md): Checkout branding and cookie notice
- [ ] [P4-WP04](docs/work-packages/payment-architecture/p4-wp04-lawyer-review.md): Lawyer review and decision-log sign-off

### Phase 5: Hardening and operations

- [ ] [P5-WP01](docs/work-packages/payment-architecture/p5-wp01-admin-tools.md): Admin payment tools
- [ ] [P5-WP02](docs/work-packages/payment-architecture/p5-wp02-alerts.md): Operational alerts
- [ ] [P5-WP03](docs/work-packages/payment-architecture/p5-wp03-runbooks.md): Write the ten runbooks
- [ ] [P5-WP04](docs/work-packages/payment-architecture/p5-wp04-drills.md): Operational drills
- [ ] [P5-WP05](docs/work-packages/payment-architecture/p5-wp05-security-review-and-dd-pack.md): Security review and due-diligence pack

### Phase 6 (optional): China payments

- [ ] [P6-WP01](docs/work-packages/payment-architecture/p6-wp01-cn-catalog-route.md): CNY catalog and CN route
- [ ] [P6-WP02](docs/work-packages/payment-architecture/p6-wp02-wechat-alipay-adapters.md): WeChat Pay and Alipay adapters
- [ ] [P6-WP03](docs/work-packages/payment-architecture/p6-wp03-cn-sandbox-suite.md): China sandbox scenarios

---

## Earlier work

### Monetization Modernization (doc/eatae-monetization-modernization-plan.md)

## Preview CSS build repair (2026-11-02)

- [x] Gold SVG overrides moved outside the Tailwind utility layer, preventing malformed group/data-state variant selectors. Actual preview CSS minification passed; 91 targeted tests, formatting and test lint exit 0; automatic build OK at 06:26:13 UTC. No publication or data changes; broader UI acceptance remains open.

## Consolidated UI repair (2026-11-02)

- [ ] Phase 0: exact baseline tests, DB checks and styling inventory.
- [ ] Phase 1: measured light/dark contrast, tokens, sizing and regression guards.
- [ ] Phase 2: Receipt, black dialog primaries, touch/focus controls and one toast system.
- [ ] Phase 3: complete bilingual parity and equipment review document.
- [ ] Phase 4: additive Menu Pass refund date, idempotent webhook and DB tests; deploy migration before function.
- [ ] Phase 5: fixture-render all account/admin states at 1440/375 and fix mechanical failures.
- [ ] Phase 6: re-audit F-01–F-09 (only F-08 deferred), acceptance gates, publish once, published EN/ZH browser checks.

## Empty states and purchased refund details (2026-11-02)

- [x] Inventory all empty states; eight existing presentations migrated, unused CommandEmpty aligned and three silent admin branches filled; 27 genuine notices retained plus one admin read-error notice.
- [x] Read-only Frost and Hearth has NULL refund amount; its refund predates amount-column migration. No purchase refund-date column exists. Valid/missing/malformed/disputed amount/date cases tested EN/ZH, no data/schema changes.
- [x] Inventory/notice distinction documented; formatting and repo ESLint exit 0, 884 unit passed/7 skipped, DB exit 0/228 checks. Public browser 1440/375 EN/ZH passed neutral single-action states using controlled menu not-found responses; genuine service failures remain alerts.
- [x] Publication requested exactly once; Build Stamp retained; handover updated last, no CI claim.
- [ ] Signed-in live Purchased Menus unavailable (self has no app account); menu live not-found empty response unavailable (service failure), verified with controlled response instead. Publication completion unverified; no backend/date-persistence work authorized.

## Billing recovery, notifications and card heights (2026-11-02)

- [x] Read-only incident records support the three-second timeout race; original HTTP/code/reference unavailable in incident logs. Recovery concurrency/fallback reproduced and tested; service-only token-fenced lease added.
- [x] Shared localized notifications, source inventory/guard/standard, sign-in spacing/focus and quiet retry across five pages.
- [x] Shared page failures, titled card-local errors, silent notice omission and failed-query-only retry tested EN/ZH.
- [x] Loaded-card minimum heights removed; formatting/lint 0, 870 unit passed/7 skipped, DB 228 checks, automatic build OK. Browser public auth notices/focus/layout at 1440/375 EN/ZH passed.
- [x] check-subscription phase10-v10 and shared webhook handler deployed; probes/log marker verified. One publication requested with account-pages-v2; first live check still saw account-pages-v1 (propagation unverified, no republish). Handover updated last.
- [ ] Exact incident status/reference and signed-in live recovery remain unavailable: incident logs empty; no authorized owner session. Full verify command not run because manual builds/typechecks are harness-managed. No shared populated public menu exists.

## Account/menu loading and Billing polish (2026-11-02)

- [x] Fix shared alert dismissal alignment and mandatory shared heading icons.
- [ ] Saved usage title: `copy.billing.usageThisWeek` EN remains uppercase/version 1; blocked on admin preview sign-in (self has no account; explicit mint denied). No bypass/direct settings write.
- [x] One shared cached page gate, parallel requests, final-layout skeletons, bounded secondary failures/retry and account-menu prefetch across five pages.
- [x] Per-page loading/state/language tests; public browser checks at 1440/375 EN/ZH; formatting, lint, unit and isolated DB checks.
- [x] Shared standard documented; one publication requested; four signed-out live browser checks pass without overflow/errors. New loading stamp `account-pages-v1` confirmed live in all four width/language checks; publication verified. Handover updated last.
- [ ] Authenticated browser/data checks and saved title wait on authorized admin preview sign-in; no shared saved menu exists for a public populated-view test. Full `bun run verify` not executed because manual builds/typechecks are harness-managed; separate format/lint/tests/DB and automatic build pass.

## Email step account status (2026-11-02)

- [x] Service-only `auth_email_status` (migration 0030) + 4 DB checks; hosted grants verified
- [x] check-email-status phase10-v9 deployed (hashed-email/global/advisory-IP limits, padding, allowlist); deploy probe passes
- [x] Email step: flow switch, unconfirmed resend, Google/other provider, fail-safe notices (EN/ZH); browser 1440/375
- [x] Tests, docs/auth-account-status-disclosure.md, publish once

## Missed subscription refund recovery (2026-11-02)

- [x] Read-only sandbox: named subscription active/not canceling; charge USD 799/799 refunded; account Home Chef/zero refund records. Live EN/ZH new billing-error locale assets and safe decoder confirm previous publication without the fixed stamp.
- [x] Shared webhook/reconcile handler; active latest-paid-invoice old/new payment shapes; one extra read at most; failed reads return stored access without upgrade/sync. Atomic insertion/no-regrant/monotonic safeguards applied in sole migration 0029.
- [x] 759 unit passed/7 opt-in skipped; format and repository ESLint exit 0; isolated DB exit 0/219 checks. Automatic build/type-check OK; full verify command not run because manual builds/type-checks are harness-managed.
- [x] Migration applied before functions phase10-v8; anonymous probes and live version logs verified. Named account not invoked; next authenticated load heals it, unless Stripe is unavailable (stored plan + logged reference, retry next load).
- [x] Handover updated last; no frontend, publication, checkout, payment or manual account reconciliation.

## Pre-launch audit closure (2026-11-02)

- [x] Mask failures in three billing functions and display localized, reference-linked errors.
- [x] Apply existing atomic user/hashed advisory-IP rate limits before Stripe; production-handler normal/burst/outage tests and five real database boundary/grant checks pass.
- [x] Document the public option-policy view exception and admin-only sidebar cookie; leave Sentry untouched.
- [x] Deploy three functions phase10-v7; live anonymous probes and all three version logs verified; format/repository lint exit 0, 739 unit passed/7 skipped, 214 isolated DB checks pass, automatic preview build/type-check OK.
- [x] Signed-in EN/ZH 500/429 notices browser-verified with intercepted checkout calls. Initial un-intercepted click accidentally created one unpaid sandbox session; disclosed, no payment or further live checkout.
- [ ] Trusted cross-account IP enforcement awaits a documented ingress header contract; verified-user limits remain authoritative.
- [x] One frontend publication requested; public Pricing has no placeholders/page errors. November 2 follow-up confirms exact new EN/ZH billing messages in live locale assets; no second publication.
- [x] Handover updated last. Full verify command not run because manual builds/type-checks are harness-managed; format, lint, unit, DB suites and latest automatic build/type-check pass independently.

## Pricing/upgrade hard-coded limits and prices (2026-11-01)

- [x] Pricing, plan cards, change-plan tips and upgrade pop-ups read limits/prices from plan data (EN/ZH)
- [x] Guard test extended; verify, ESLint, DB suite pass; Pricing browser-checked 1440/375 EN/ZH
- [ ] Hosted copy settings that still hold old typed numbers (not changed; needs owner decision)

## Billing UI consistency + hardcoding audit (2026-11-01)

- [x] Scheduled state: Resume only (black `hero` primary), hint once; renewing unchanged.
- [x] Audit plan card, cancellation dialog, success page, Purchased Menus; move text to EN/ZH locales, limits/prices from plan data, locale dates/currency.
- [x] Guard test (colors, inline text, limit numbers) + component tests; seed snapshot regenerated.
- [x] Prettier, verify, repo lint, DB suite; browser check signed-out states 1440/375 EN/ZH; publish once.

## Subscription cancel flow + Purchased Menus cleanup (2026-11-01)

- [x] Remove generic refund sentence from Purchased Menus (EN/ZH) + test.
- [x] Diagnose cancel flow (Stripe sub, webhook, check-subscription, portal error).
- [x] Shared state mapper; cancel_at column; webhook/check-subscription persist cancel fields.
- [x] resume-subscription function; coded portal errors; no portal session when already scheduled.
- [x] Billing card states, portal-return sync, EN/ZH copy; tests (unit, component, handler, DB boundary).
- [x] Deploy migration, functions phase10-v4; verify, repo lint, DB suite; publish once.

## Stage 6 completion (2026-11-01)

- [x] CI formatting fix (menuLifecycle test).
- [x] One-time-code migration, cleanup function phase10-v4 (dry_run, code-only auth), deploy, verify script.
- [x] Dry run, weekly schedule (cron count 3), one real run (0 removed); unused Vault secret deleted.
- [x] Unit + DB tests; full verify, repo lint, DB suite.
- [x] Remove refund-request sentence from Purchased Menus card (done in the cancel-flow task).

## Walkthrough fixes (2026-11-01)

- [x] 1. Success-page second button by purchase type (Menu Pass -> Purchased Menus; subscription -> Billing); EN/ZH; tests.
- [x] 2. Remove "Menu Pass refunds" card; keep per-menu refund line, one /legal/refund link and email instruction.
- [x] 3. "Refunded purchases" section (own rows only, title snapshot, dates, receipt, View Menu, Disputed); EN/ZH; tests.
- [x] 4. Export PDF regression (Menu Pass recipes missing): find render path/root cause, fix all paths, per-path tests, read Menu B data.
- [x] 5. Atomic PDF credit + export log (or compensation); forced-failure test.
- [x] Verify, repo lint, DB suite; deploy (migration, functions phase10-v3, frontend); browser checks; publish once.

## Legal Oct 31 overwrite + refund eligibility (2026-11-01)

- [x] Refund EN/ZH = Legal's file (header stripped); Privacy = live text + "PDF export records" bullet + Legal's "Purchase records" wording (owner choice). Summary of Changes saved under docs/legal (no site slot). Section/bullet/contact tests added.
- [x] Migration 0023: export log, set-once subscription starts, Menu Pass purchase context, shared eligibility + owner/admin wrappers; 43 DB checks.
- [x] Export logging (export-menu, authorize-menu-export), webhook/check-subscription start recording, delete-account log removal; phase10-v2 deployed and probed.
- [x] Cancellation dialog and Purchased Menus show backend results; EN/ZH copy; unit tests; verify, repo lint and DB suite pass.
- [x] Publish once; live legal check EN/ZH desktop/375.

## Refund-link frontend fix (2026-11-01)

- [x] Diagnose and correct the shared pricing/checkout refund route without changing billing behavior.
- [x] Audit other refund links; add EN/ZH pricing navigation regressions for both paid cards. Checkout shares the fixed link; cancellation/footer routes already correct; upgrade notes are not links.
- [x] Verify desktop and 375px EN/ZH navigation, keyboard/new-tab behavior and language/reload persistence; zero page errors/overflow.
- [x] Format, source lint, full unit suite (523 passed/7 opt-in skipped) and repository-wide zero-warning lint; automatic build/type-check pass. Full verify command not executed: build/type-check are harness-managed.
- [x] Ready for the single publication request at turn end with Build Stamp retained.

## Legal header cleanup and versioning policy (2026-10-31)

- [x] Strip title/date/owner lines from bodies; dates from registry filename; header-free tests per document/language.
- [x] Single-version policy comment; fixture tests for one/two versions, ?version and language switch.
- [x] Fix format and 3 script lint errors; full verify; publish once; check five pages both languages at 1440x900.

## Current-only legal and product correction (2026-10-31)

- [x] Product first: menu DELETE failure blocks account cleanup; export failures non-blocking; quota copy/config/tests corrected. 505 unit/7 opt-in skipped,2 browser tests, guards/lint/format/audit/automatic preview pass.
- [x] Current-only EN/ZH texts, owner-authorized sentences, bilingual parity/shared contacts; archive/hash/selector/scaffold tools and obsolete legal screenshot evidence removed. Uploaded sources retained unchanged.
- [x] One-page changed-sentence diff shown before publication; delete-account deployed, anonymous401 and phase10-v1 log verified. Local20 language checks/5 reloads at1440x900 pass, stamp retained.
- [x] Published once; eatae.xyz passed20 language cases/5 reloads across all five legal pages at1440x900, correct dates/contact links/no selector/editor notes/errors/overflow and retained stamp. No live data writes/jobs/wipe/external users/evidence bundles.
- [ ] Main push/three fresh Actions unverified: CLI returns accepted6631ef5 with empty checks; no push interface or GitHub credential. Platform-managed source synchronization only; handover last.
- [ ] Repository-wide lint fails on3 unrelated existing script errors (generateTexturePng unused type; safeguards two any types). Required source-only lint passes; no unrelated script edits authorized. Seven opt-in database/settings tests remain skipped.

## Final Legal revision (received 2026-10-31)

- [x] Preserve twelve uploaded Markdown originals with dated, no-overwrite filenames; validate dates, bilingual section/list parity and editor notes.
- [x] Append approved changed bilingual versions; retain all historical hashes/Privacy r1/r2; resolve differing Chinese AI draft labeled unchanged/February12.
- [x] Read-only legal/product/live-settings/cookie checklist and grouped Legal feedback; no product changes, data writes, jobs or wipe.
- [x] 508 unit/7 skipped,2 browser tests, integrity/format/lint/audit/automatic preview pass; one publication,32 published real EN/ZH desktop/mobile records plus76 all-version/contact cases pass; no console errors/overflow. Temporary database setup unavailable (missing dict_snowball), no hosted test writes.
- [x] One publication confirmed, evidence saved; no migrations/data/function/jobs/product changes, stamp retained; local hash reported separately and handover updated last.
- [ ] Main push / three hosted CI results: BLOCKED by unavailable private GitHub access (API404/no credential); platform-managed sync cannot be independently confirmed.

## Local fonts and age-based export cleanup (2026-10-31)

- [x] Record before/after third-party requests on Home, Pricing and existing shared Hearth of London Autumn; private Straits unavailable to current browser account, no data changed.
- [x] Remove feedback IP lookup, bundle113 site font faces and preserve embedded PDF fonts; CI source guard and14 multilingual PDF samples.
- [x] Settings-driven created_at retention, default dry-run report and independent deletion failures; boundary/actual-handler tests pass. No cleanup invoked.
- [x]494 unit/7 skipped,2 browser tests and automatic build pass; purge/feedback/export-menu deployed. One publication confirmed on eatae.xyz; Home no third-party domains, Pricing/shared menu Lovable Cloud only. Stamp retained, no live data changes or scheduling.
- [x] Main/three hosted Actions unavailable (API404/no credential); report local source separately.494 unit/7 skipped,2 browser, standard guards/audit/automatic build pass. No migrations or live data changes.

## Corrected bilingual October revisions and legal prework (2026-10-31)

- [x] Supplied drafts copied byte-identically; historical Privacy r1 preserved. Earlier full Chinese upload unrecoverable; explicitly labeled r1 snapshot saved as superseded draft, not original facsimile. Structure-only normalization/editor-note exclusion complete.
- [x] Terms/Refund October r1 and Privacy r2 added; all22 historical hashes unchanged,28 total; revision/latest/superseded selector and strict bilingual section/subsection lists pass.
- [x] legal:new draft scaffold/refuse-overwrite tests and complete a–q legal/product checklist with live values/recipient/cookie evidence; Cookie/AI unchanged, all15 Chinese differing sections listed.
- [x] Four-account Stage7 reviewed-only plan with account sandbox identifier clearing/configuration preserved and per-account counts; no execution.
- [x] 472 unit/7 skipped, browser1, format/lint/seed/naming/billing/legal guards/high audit and automatic build pass. One publication; eatae.xyz32 result records at1440x900/375x667 verify all5 legal pages both languages, archives, latest/r1 superseded, Terms5.6/Privacy6/Refund5, contacts/reloads, no errors/overflow. First propagation probe stale, subsequent same-publication check passes.
- [ ] Main push/three hosted Actions blocked by unavailable private GitHub access (HTTP404/no token); platform source hash reported separately, never inferred as main.

## Superseded October formatting request

- [x] Owner accepted green main 1c38e27; saved four-account keep requirement without changing live data.
- [x] Read-only October bilingual list check: sections 1/2/4/6 have EN counts 9/7/4/10 versus ZH 6/5/3/8, even after formatting-only normalization.
- [x] Prior blocker superseded by corrected complete owner-supplied Chinese file and replacement scope; preserve old entries unchanged.
- [x] Remaining work folded into replacement task above.

## Legal versioning / language switching / launch prework (2026-10-30)

- [x] Investigate and report original legal storage, dates, contacts and failing language-switch reproduction before product edits.
- [x] Restore historical legal bodies, immutable dated version registry/hash guards, Privacy-only October 30 EN/source-derived pending ZH, shared contact rendering, owner discrepancy report.
- [x] Fix real LanguageProvider both-direction switching/persistence/races; page matrix and i18n coverage tests.
- [x] Read-only Stage 6/7 inventories; default export dry-run attempted/rejected without service credential/CRON_SECRET; SQL/Storage wipe and Vault/cron plans only.
- [x] 467 tests/7 skipped, browser1, automatic build; one publication and eatae.xyz 18 page/viewport checks pass, 50 screenshots; no live menu/purchase mutation/scheduling/wipe.
- [x] Checklist/architecture/handover updated last; source 109ee77 verified locally, resulting main/three Actions UNVERIFIED (GitHub API404/token unavailable).

## Master launch task (phase10-v1)

- [x] Stage 1 code: Pricing-only Create removal, Billing purchases removal, localized date/amount/ephemeral receipt, shared soft-delete dialog/cache invalidation and owner-only permanent-delete function. No deployment or live-record writes.
- [x] Stage 1 exit gate: owner accepted main 4223a51 and all three GitHub jobs green on 2026-10-30.
- [x] Step 0: deployed receipt/permanent-delete functions with verify_jwt=true; live phase10-v1 startup logs 04:25:11/12 UTC; unauthenticated POSTs rejected HTTP 401. No live record changes.
- [x] Stage 2: applied 0020_phase10_pending_expiry_and_refund_retention; future-only refund/dispute shortening and service-only stale pending RPC, unscheduled/uninvoked. 106 disposable assertions, 417 unit + 1 browser pass; webhook phase10-v1 deployed/logged. GitHub main/three new job results unavailable.
- [x] Stage 3: unapplied 0018–0021 archived, duplicate source 0022 moved out of replay, 21 active names/hashes match live journal; absent-ledger calls removed, convergence tests and CI naming check added. 423 unit, 1 browser, 103 database assertions pass; stripe-webhook/export-menu deployed with phase10-v1. GitHub/main/three Actions results unavailable.
- [x] Stage 4 implementation: owner PASSED checkout gate ($7.99/$169/$2.99); removed runtime IDs, settings-only portal, CI guard/fail-closed tests, environment scan and docs/stripe-go-live.md; deployed functions. 443 unit tests/7 skipped, browser 1/1, 107 rollback DB assertions; lint/format/audit/seed/naming/ID guard pass. No new migrations. Main/three new CI jobs unavailable.
- [x] Stage 5 cleanup/tests: removed temporary menu-content timings, retained phase10-v1/reference logging and historical evidence; preserved referenced guest/diner keys and PDF/usage/context code/columns, removed only unreferenced Stripe config. Phase 8/9 completion and Phase 10 checklist updated; menu-content/customer-portal deployed. Final 443 unit/7 skipped + browser 1 + 107 DB checks pass.
- [x] Stage 5 one publication requested; eatae.xyz EN/ZH at 1440x900/375x667 renders phase10-v1, no overflow/errors; library hover/focus/touch trash visible, no receipt request on load.
- [x] Stage 5 paid-row/receipt/deleted/permanent-delete live acceptance: owner completed all checks and accepted green main dca8c07.
- [x] Receipt implementation/tests/deployment: no load requests, synchronous tab, on-click single expanded retrieve, mounted-memory cache/spinner/failure close+toast. Real injected account has no purchases; no load request verified, actual paid receipt click remains unverified without changing account/data.
- [x] Read-only prework: doc/evidence/phase10-dry-runs.md records zero expired menus/stale pending/events/cron; 31 export objects; keep admin/personal accounts. Genuine privileged Storage dry-run skipped. Stage 9 unapplied patch dry-check passes; no branch created/merge/stamp removal.
- [x] Owner test-purchase cleanup inventory: no pending menu_purchases in the last hour (nor any purchase in two hours) at 05:36 UTC; no rows to mark failed.
- [ ] Stages 6–9: BLOCKED until exact owner gates; never schedule purge, wipe data, switch live or remove visible stamp early.

Stage exit: tests, format/lint and automatic preview build; hosted full verify/main/three-job results must be evidenced or reported unavailable. No stateful Git commands. Finish Stages 4–5 without acceptance pauses, stopping on a failed step. No publication before Stage 5 passes. No sessions/checkouts; only explicitly scoped pending test rows may change, never existing menus/purchases. Preserve the visible Build Stamp.

## Purchased Menus UI (phase9-restore-v2)

- [x] Add Purchased Menus page/navigation, joined paid menu read, states and restore with usage refresh.
- [x] Add paid/unpaid library confirmations and receipt-only Billing management link; restored library mounts fresh query.
- [x] Add EN/ZH draft legal retention statements and regression tests; account-export immediate removal qualified for known cleanup failures.
- [x] Publish phase9-restore-v2 and confirm live stamp at both sizes; public Terms/Privacy/Refund retention checked, no overflow/errors.
- [ ] Authenticated account screenshots/parity and Frost restore/delete: blocked by signed-out preview; user mint denied and --self has no account. Frost live read confirms deleted/unshared, original November 28 deadline unchanged.
- [x] Update handover last; record owner-reported green dcc60a2 CI and new results as unverified without GitHub access.

No purge schedule/execution, checkout sessions, other menu/purchase changes or migrations.

## Lifecycle CI resumption (2026-10-30)

- [x] Isolate recipe-modal browser test into test:browser and a Chromium-installed CI job; dependency audit retained there, leaving three jobs. Browser-free unit run 373 passed/7 skipped; browser 1/1.
- [x] Add rollback lifecycle SQL cases (i)–(ix): 69 migrations before/after (logical 0023 present), 47 existing + 43 lifecycle checks pass on isolated PostgreSQL 17.9, zero fixtures after rollback.
- [x] Add check-subscription 23503 detached-purchase recovery and non-blocking delete-account export cleanup; five actual-handler tests pass.
- [x] Deploy check-subscription/delete-account/export-menu; safe live logs confirm phase9-restore-v1 for all six accepted functions plus check-subscription. No cleanup execution.
- [x] Update handover last with migration mapping, local gates and source revision; no manual build/typecheck.
- [ ] GitHub main sync / all three hosted jobs / full CI verify: blocked by unavailable GitHub access and declined one-off connection. Automatic preview build OK is not GitHub evidence.

Never widen hosted permissions, write live menus/purchases, invoke/schedule purge, create checkout sessions, or apply legacy migrations.

## Backend soft-delete lifecycle (phase9-restore-v1)

- [x] Inspect client/edge DELETE dependencies; only service-role delete-account hard-deletes menus.
- [x] Apply logical 0023 as tool 0019_phase9_saved_menu_lifecycle, journal row 20/index 19; constraint validated, trigger order/grants/backfill verified.
- [x] Deploy create-checkout, stripe-webhook, verify-menu-purchase, export-menu, purge-menu-exports and delete-account; safe runtime markers now verified, no cleanup execution or scheduling. Destructive live end-to-end checks intentionally prohibited.
- [x] Step 4 resumed at owner's request: 43 transactional lifecycle checks added and passed alongside 47 launch-path checks on isolated PostgreSQL 17.9; all synthetic users/menus/purchases rolled back. CI image remains official postgres:17.9; hosted run still unverified.
- [x] Record already-collected Frost timestamps/19-row grouping and handover stopping point; final handover commit remains UNVERIFIED until sync.

The original setup failure was superseded by the authorized CI resumption above; no hosted permissions were widened. Current local unit count is 373 passed/7 skipped, plus one isolated browser test. Automatic preview build OK; full hosted verify remains unverified.

No menu restores/purges, purchase changes, checkout sessions, UI changes, payment_events/export_jobs creation or application of legacy migrations 0018–0021 are authorized.

## Ordered polish-v2 deployment and verification (2026-10-29)

- [x] Apply exact repository migration 0022 and verify column/backfill/indexes: six of six title snapshots populated, two indexes present. Cloud tool recorded byte-identical SQL as 0018_phase8_menu_title_snapshot.sql; original 0022 retained.
- [x] Deploy five requested functions and verify `v=phase8-polish-v2` in each live log at 07:27:52–07:27:57 UTC; zero checkout sessions.
- [x] Publish frontend and confirm live `Eatae · 20261029-phase8-polish-v2` stamp at eatae.xyz in a real browser. Latest automatic typecheck reports errors; do not imply CI/build green from successful publication.
- [x] Resume step 4 with Straits Spice and Tide (cd61573e-2ac3-48d5-a43f-7dc298ca15cd): cold after 600 seconds idle plus four warm, all menu-content HTTP 200. Actual request durations 910.8/1160.5/535.0/659.1/548.6ms; server lines correlated. Network timings captured after completion through Chromium/Playwright, not a visible DevTools panel.
- [x] Steps 5–6: longest existing recipe PROVENANCE fully visible above footer at 1440x900, 1024x700, 375x667; Billing View Menu/Change Plan default/hover computed styles match, with intentional width/icon differences.
- [x] Database read-only checks: all 19 tool-applied names matched by timestamp/hash, separate 33-row legacy registry listed; deleted enum/button/status grant/triggers verified; three exact EXPLAIN ANALYZE BUFFERS VERBOSE plans reported (0.110/0.087/0.142ms execution); six RLS policies listed.
- [x] Preserve all menus and purchases: owner still has 20 menus and 6 purchases, zero menu/purchase updates during verification; no deletes/restores/share updates/checkouts. Update handover last with report and safety limitations.
- [ ] Copy menu link timing and unrestricted Billing reconciliation NOT RUN: sharing RPC always writes the menu; check-subscription can reconcile pending purchases. Blocked by explicit no-menu/purchase-modification instruction. Literal DevTools panel screenshot remains unavailable; actual completed-request timings supplied instead.
- [ ] Missing live payment_events/export_jobs and unrecorded source migrations 0018 phase4/0019/0020/0021 require separately authorized remediation; no schema or journal repair in this read-only task.
- [x] Record deployment results, existing deleted menu and typecheck failures in handover; no protected menu changes, restoration, purchase status/session changes, or checkout sessions.

## Documentation handover (no product changes)

- [x] Audit repository, migrations, live settings/seeds, auth redirects and CI configuration; reconcile local revision `1ec26c5` against historical run `83cb701`.
- [x] Keep the plan and two-file handover in `doc/`, fix references and add same-commit maintenance/checklist rules.
- [x] Correct the documentation location: move both modernization documents into `doc/`, remove the empty superseded directory and update affected references; no product changes.
- [x] Documentation/package formatting, zero-warning ESLint, source/seed parity and tests pass: 284 passed, 1 expected failure, 7 skipped (292 total); plan byte-identical, no product code changed.
- [x] Verify hosted GitHub main and all three CI jobs: verified on commit `ef8fe2c` (run [40172795191](https://github.com/shiapenn/eatae/actions/runs/40172795191) passed all three jobs).

## Blocking preview regressions (before further Phase 3 evidence)

## Phase 3 fixed finish (one batch; no publishing)

- [x] Format AGENTS.md; real GitHub run 21 passes format, ESLint, type-check, 284 tests, build and seed parity; all three jobs succeed.
- [x] Current-origin signup redirect; hosted Site URL and redirect allowlist recorded in the verification delta.
- [x] One public sharing base setting across Share, menu-og and refreshed Worker; all 14 edge entrypoints share one origin policy. Worker deployment remains owner-managed.
- [x] Restore stacked Export/Share and horizontal ratings from history; two stamped layout screenshots only.
- [x] Add a short verification delta and report old-live compatibility; no archive rebuild, Phase 4 or checkout.
- [x] Await owner's publishing decision and one real published-site email confirmation test: PASSED (verified on published site 2026-10-28, stamp `Eatae · 20261025-phase3-finish-v4`).

- [x] Visible v1/v2 build stamps verified on the unmodified preview; no browser module substitution in this regression evidence set.
- [x] Location detect/typing EN/ZH passes with editable bilingual fallback after Google ApiNotActivatedMapError; repeated SDK loading fixed and failing-before/passing-after regression retained. Reported Home redirect/React exception did not reproduce.
- [x] All three listed original/generated menus open with owner menu-content HTTP 200; added retry for service failures previously mislabeled Not Found. Full universal 404 did not reproduce on current source.
- [x] Logged-out Generate → auth session return → animation → actual saved menu verified; fourth preference prompts upgrade with zero generate requests. Actual signup/email delivery still awaits owner.
- [x] Forced 503 leaves enabled form and explicit Retry; locale change no longer replays failed requests. Regression tests fail before and pass after.
- [x] Raw anonymous 401, row counts/NOT NULL, replay captures, guest reference output, owner/shared/clone/disclosure screenshots, configurable 10-minute pending expiry live 503/202 checks, v1 archive and email steps recorded.
- [ ] Live charged-failure and twenty-per-day boundary probes: managed sandbox role lacks service-only RPC execution; repeatable opt-in rollback runner retained, do not widen production grants.
- [x] Phase 3 acceptance: PASSED & ACCEPTED (2026-10-28). Owner verified real-inbox confirmation, session return, and auto-generation on published site.

## Phase 0: Preparation (in progress)

- [x] Plan saved to `doc/eatae-monetization-modernization-plan.md` with the three confirmations applied (clone cap 20/day, 24-month event retention, vendor selected in Phase 0).
- [x] Failing-test characterization of the downgrade flaw (`src/__tests__/subscriptionWebhook.flaw.test.ts`, `it.fails` — flips when Phase 4 lands the webhook).
- [x] Reference fixture set + benchmark harness (`scripts/pdf-benchmark/`): 3/5/6/8/12 dishes, en/zh/mixed, card + recipe pack + fidelity probe per fixture.
- [x] Local Chromium baseline captured: all 11 renders pass A4/page/font/text assertions; ~0.8–1.0 s per render; 152–488 KB per PDF.
- [x] Renderer benchmark completed and owner reviewed: Cloudflare Browser Run primary, Browserless fallback; hosted outputs and observations retained, Phase 5 fixes recorded below.
- [ ] Funnel baseline snapshot (test data).
- [ ] Stripe test env: keys, test webhook endpoint + secret, dynamic payment methods (needs owner action in Stripe Dashboard).
- [x] Seed-extraction script (from current code constants); idempotent, preserves operator values, CI seed diff and premium-ID parity tests.
- [ ] Confirm edge plan tier (CPU/memory) for the export function.

### Findings to carry into Phase 5

- Recipe pages overflow one A4 page today (pack page counts exceed dish counts, e.g. 12 dishes → 16 pages). The recipe-page redesign and measured fit logic must fix this.
- Headless-shell Chromium embeds fonts as Type3 (vector glyph procedures); full Chrome uses subsetted FontFile streams. `analyze.py` handles both.

## Later phases (per plan section 8)

- [x] P1 Settings implementation: 141 typed settings, public subset, admin-only RPCs, validation, append-only history/rollback, source-derived seeds and consistency tests. Public access, denied ordinary-user writes and real admin update/history/UI rollback verified.
- [x] P1 Options: 97 catalog IDs, versioned resolved policy, premium-ID consistency and immutable history; incompatible snapshot rollback rejects atomically.
- [x] P1 Events foundation: service-only validated emitter and immutable additive persistence stamp. Actual generation-boundary model/latency/versions remain null until P3 orchestration (not fabricated).
- [x] P1 Console implementation: read-only configured launch state/surface map, settings table and History/rollback; lazy admin EN/ZH.
- [x] P1 admin flow verification: injected admin session confirmed; all 141 settings readable, temporary export-link TTL changed 1800→1799, audit actor/old/new values verified, History rollback restored 1800 and retained linked audit entries. Current six-state/seven-surface map renders; no uncaught errors in the successful rollback flow. No roles changed.
- [x] P1 exit safeguards: all seven PASS. Two independent browser contexts verified HTTP 409/no overwrite/clear conflict/reload; deployed RPC tests covered both-off, active tagged subscriber/override, validation, audit-only toggles and four rollbacks; isolated current-body database tests covered non-admin writes. Seed gate passes and regression deliberately proves drift rejection. Values restored; temporary subscriber removed.
- [x] P2 resolver-first implementation and complete access test matrix before modifying generate-menu: shared server resolver and 93 tests pass; no generation changes made yet.
- [x] P1 follow-up: four deployed RPC body hashes match latest repo migrations; security-definer/search path/execute grants verified. Real selected ordinary-user session now exercised all four deployed RPCs: HTTP 403/admin_required, no writes. Repeatable scripts retained; standard CI seed drift passes.
- [x] P2.1 Server repository and menu_recipes with no client reads; no client grants/policies. Minimal purchase ledger supports resolver facts; payment fulfillment remains Phase 4.
- [x] P2.2 Resolver-backed menu-content with server-built, labeled teaser; free-owner UI and raw response verified.
- [x] P2.3 Overview-only generate-menu/owner reads and matching client update; real generation captured HTTP 200, four protected recipes stored. Admin review uses separate authorized server reader.
- [x] P2.4 Whitelisted shared-menu, explicit is_shared/Share and shared-only menu-og; shared/private preview captures return 200/404. Clone privacy correction applied in 0013 and verified through deployed RPC; only public inputs inherited, no purchase transfer.
- [x] P2.5 Premium-option enforcement using option_policy_current before quota consumption; canonical/legacy aliases covered.
- [x] P2.6 Settings-driven quota consolidation and effective-limits RPC; free weekly PDFs activated to 0 with one audit entry, no static runtime quota fallback.
- [x] Approved test-data purge: inventory 112 menus/4 ratings/3 counters/0 contexts/0 events; all affected tables verified empty. Menu deletion recreated zeroed counters, removed separately. Settings/history/catalog/roles/subscriptions were not deleted. Verification subsequently generated one menu plus one unshared test clone (8 protected recipe rows); no synthetic purchases remain.
- [x] P2 export safeguard: current access and atomic tier quota before supported download; Menu Pass skips weekly quota. Browser paid download completed after HTTP 200 unlimited authorization; free export HTTP 403; eight outage/order/quota tests pass. Raster renderer remains Phase 5 work.
- [x] P2 current verification: 219 passing tests, one expected-failure Phase 4 characterization, six opt-in live tests skipped; formatting, lint, standard seed check and preview build pass. Free-owner teaser, anonymous page and admin reader/export dialog visually verified; no runtime errors in paid-download/admin flows.
- [x] P2 exit other-user capture: injected real selected ordinary-user identity verified non-admin and different from owner. Shared-menu/content HTTP 200, mode none/empty recipes; admin reader and direct recipe REST HTTP 403. Browser shared page renders all overview dishes without recipe/export controls and no runtime errors. Raw captures added to version 2 evidence.
- [x] P2 implementation and exit verification complete: all required raw captures supplied, 219 tests pass, seed/format/lint and automatic preview build green. Submitted for product-owner acceptance; no role, subscription or purchase changes in ordinary-user verification.
- [x] P2 acceptance follow-ups: phase2OtherUser.ts + nonAdminRpc.ts re-run with signed-in ordinary user (all pass); raw captures refreshed in evidence v3; no non-owner path returns input_data (all captures scanned clean); clone verified built from public whitelist only (source budget 100 + private fields vs clone budget 0, none carried); verification file + plan status updated; Eatae-Phase-2-Evidence_v3.zip delivered.
- [x] Worker menu-og 404 handling: old bundle served a branded 404 "Menu Not Found" preview; changed index.ts to passthrough on null data, removed registry fallback, added smoke test. 21/21 pass. Live: shared menu 200 with OG tags; unshared menu still shows old 404 preview until owner redeploys eatae-social-preview-worker_v2.js via Quick Edit.
- [x] Hosted PDF benchmark reviewed: Cloudflare Browser Run primary, Browserless interface-compatible fallback. Cloudflare about 3.5× faster, one unpaced 429/Retry-After 10; owner will move to Workers Paid before launch. Phase 5 adapter must queue/pace, honor Retry-After and fall back on 429/timeout.
- [x] Record Phase 5 acceptance: no WenQuanYiZenHei/system fallback glyphs, self-hosted intended fonts/static TrueType weights, production contrast comparison and explicit exact A4. No renderer/font changes in Phase 3.
- [x] Benchmark questions: English recipe pages intentionally select English names while cards include Chinese subtitles; 4/7/8/11/16 page packs are old layout overflow, identical across vendors.
- [x] Corrected verification stale benchmark/version wording; updated archive README and verification file in place at v3, all original raw captures byte-identical.
- [x] Current-source browser verification: location/date visible above the menu, Share explicitly discloses public-preview fields; owner Export primary/Share secondary with no Save, shared Save signs in then clones. Auth-close timing fixed and rechecked, no runtime errors.
- [x] Pre-P4 Stripe check: STRIPE_SECRET_KEY is a TEST key; STRIPE_WEBHOOK_SECRET is absent. No checkout sessions until owner confirms test webhook secret in place.
- [x] P3 implementation: service-only atomic generation_requests claim/quota, user_id NOT NULL and retired-draft constraint, automatic save, durable replay/tombstones, form/request resume, cancel link, owner Export/Share/Purchased and shared login-clone; guest components/usage/keys/translations retired. Live double submission/replay produced one saved menu and weekly usage 1; guest endpoint HTTP 401.
- [x] P3 server exit captures: concurrent duplicate submission 200/202 then same 200 result; second tab and double-return replay same menu/usage 1; fresh two-tab localStorage resume creates one menu and usage 1→2. Anonymous HTTP 401. Clone attempts 1–10 succeed; 11th rejects clone_rate_limit. No retired guest components/limits/storage/translation references remain.
- [x] P3 confirmation-return session handling: actual selected session established in another browser tab resumes original and return tab to the same newly saved menu; no runtime errors. This tests session broadcast, not delivery/clicking of a real confirmation email.
- [x] P3 regression gates: 226 tests pass, one expected Phase 4 failure, six opt-in skips; format/lint/standard seed parity and automatic preview build OK. Sanitized captures and screenshots retained in doc/evidence/phase3; verification limits documented.
- [ ] P3 exit closure: stamped unmodified preview checks now pass; actual signup/email-link delivery awaits owner's test, and live charged-failure/daily-boundary verification awaits privileged execution. Keep Phase 3 open; no Phase 4 or checkout.
- [x] Pre-P4 key report: existing key is test, webhook secret absent. No checkout sessions created; owner will add test endpoint/secret after Phase 4 stripe-webhook deployment.
- [ ] P4 Payments: ledger, webhooks, fulfill, subscription sync.
- [ ] P5 Export platform: export-menu, renderer adapter, private bucket, templates, visual regression.
- [ ] P6 Paywall & surfaces.
- [ ] P7 Operations Console completion.
- [ ] P8 Cleanup & launch.

## Phase 8 function deploy and signed-out fix (2026-10-29)

- [x] Deploy `stripe-webhook`, `verify-menu-purchase`, `create-checkout` and `check-subscription` from the current repo; confirm each live by direct probe.
- [x] Fix `check-subscription` returning HTTP 500 to every signed-out visitor (early returns read `menuUnlocked`/`reconciledMenuId` declared later with `let`); both signed-out request shapes now return 200 free tier, signed-in path unchanged.
- [x] Add `src/__tests__/checkSubscriptionGuestPath.test.ts` (3 tests, includes a broken fixture so the guard provably fails before the fix).
- [x] Fix `CheckoutReturn.tsx` passing no `user` prop to `AppHeader` (`TS2741`), which had been blocking type-check and build.
- [x] Full `verify` PASS: format, zero-warning ESLint, type-check, 319 passed / 7 skipped (326), build; handover changelog updated at `0a8b38c`.

## Published guest-fix and requested purchase check (2026-10-29)

- [x] Publish stamp `20261029-phase8-guestfix-v1`; confirm it in a real browser at `https://eatae.xyz`.
- [x] Redeploy current async-signature `stripe-webhook` and corrected verifier event calls; retain deployment SHA and version-tagged log evidence.
- [x] Browser-check the existing paid session's return page → menu → Billing; verifier HTTP 200 paid/unlocked, menu Purchased badge, Billing purchased-menu entry, no runtime errors.
- [ ] One new sandbox card checkout for `693be929-0598-463d-a263-1870ebf9ddc9`: blocked by its already-paid Menu Pass. Zero sessions created; requires an unpurchased menu or explicit approved handling of the existing sandbox purchase.
