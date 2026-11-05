"""
ONE-TIME GENERATOR TOOL. DO NOT RE-RUN OVER EDITED FILES.
The generated Markdown files under docs/work-packages/payment-architecture/
are the source of truth for work package execution.
"""
import json, os, glob
D = "docs/work-packages/payment-architecture"
PLAN = "docs/plans/payment-architecture.md"
TS = "2026-11-04T10:10:00Z"

ACTORS = """- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs."""

CONTRACT = "Contract names are fixed: `PaymentAdapter` and `NormalizedPaymentEvent`, exported with `PAYMENT_CONTRACT_VERSION` (see P1-WP06 and docs/contracts/payment-adapter.md)."

TRAIN = """**Phase 2 release train.** P2-WP04, P2-WP05 and P2-WP06 may merge as separate pull requests but are applied in ONE maintenance window, in this order: (1) Lovable applies the cutover migration (P2-WP05); (2) Lovable deploys the functions (P2-WP03, P2-WP04, P2-WP07); (3) Lovable publishes the frontend (P2-WP06). Old function names stay deployed until P2-WP06 is published, so the live app never calls a deleted function. `rollback.sql` (P2-WP05) reverses step 1 with one apply."""

P1BATCH = "**Phase 1 batch rule.** This WP authors migration files only. They stay as separate ordered files and are applied together in one Lovable run in P1-WP05. Do not ask Lovable to apply them individually."

WPS = []
def wp(id, slug, title, phase, deps, est, gate, actors, goal, tasks, exit, manual, notes=None, skeleton=False):
    WPS.append(dict(id=id, slug=slug, title=title, phase=phase, deps=deps, est=est, gate=gate,
                    actors=actors, goal=goal, tasks=tasks, exit=exit, manual=manual, notes=notes or [], skeleton=skeleton))

wp("p0-wp01","decision-log","Confirm decision log",0,[],"0.5","manual","Owner (decisions), Antigravity (recording)",
 "Record the owner's decisions DL1–DL13 in the plan's decision log (section 9.3) and in this WP, so later WPs can rely on them without other context.",
 ["Record the decisions below in the plan's section 9.3 table (status column).",
  "Owner signs off the table; record date and name in the execution report.",
  "Keep DL10 open (decide at entity formation). DL5 closes when P0-WP03 reports."],
 ["DL1, DL2, DL4, DL9 recorded as closed with the details below",
  "Stripe test-mode guardrails (DL13) recorded",
  "Owner sign-off recorded with date"],
 ["None."],
 notes=["""### Decisions (owner, 4 Nov 2026)

| #    | Decision | Outcome | Status |
| ---- | -------- | ------- | ------ |
| DL1  | Launch provider | Paddle. Owner registered as an individual seller and reports any Paddle review feedback (documents, website or legal-page comments) into P0-WP02. Phase 1 does not wait for approval; Phase 3 go-live (P3-WP05) does. | Closed |
| DL2  | Menu Pass price | 4.99 USD. Price lives only in `catalog_prices` and `offers.menu_pass.price_cents`; no code may hardcode it. Later price or per-provider changes need zero code changes. Paddle sub-10-dollar rate negotiation deferred until after the build. | Closed |
| DL3  | Currencies | USD only first | Closed |
| DL4  | Retiring legacy tables | Additive clean-slate. `subscriptions`, `subscription_starts`, `subscription_refunds`, `menu_purchases` stay dormant with deprecation comments. Schema reset is not a dependency; Spike D (P0-WP06) asks the platform in parallel, time-boxed and read-only; a safe reset may be used later as cleanup. A CI guard fails on new references to legacy tables (excluding `supabase/migrations/`, `drizzle/` and the isolation SQL test). The cutover migration disables the legacy expiry cron job and replaces functions that still read legacy tables (quota/limits functions, `refund_eligibility_for`). A SQL test proves legacy triggers on dormant tables cannot affect new tables. | Closed |
| DL5  | Webhook path form | Path segment if Spike A (P0-WP03) passes, else `?provider=` | Pending P0-WP03 |
| DL6  | Raw payload retention | 90 days | Closed |
| DL7  | Alert channel | Email | Closed |
| DL8  | Refund handling | Manual by email; admin button later | Closed |
| DL9  | China | Menu Pass only through WeChat Pay/Alipay (Phase 6, optional). `CN` route uses a separate CNY catalog row (no dynamic conversion of 4.99 USD); subscription UI hidden for that route. Adapter capabilities: checkout, webhook, optional refund. | Closed |
| DL10 | Stripe Managed Payments | Decide at entity formation | Open |
| DL11 | Disputes | Revoke at once, restore by admin | Closed |
| DL12 | Past-due grace | Until period end | Closed |
| DL13 | Stripe test mode | Keep sandbox credentials; Stripe route `disabled` for live but adapter fully tested. Default CI uses recorded fixtures only (no network, no secrets). Separate nightly/manual job uses Stripe test-mode keys from GitHub Actions secrets (P2-WP10); never live keys in CI. Before Paddle go-live the Stripe test webhook may be registered on the hosted endpoint for the Phase 2 parity gate; after go-live it must not be (preview and production share one database) — use local forwarding or fixture replay. The `livemode` mismatch guard (scenario 23) stays on permanently. | Closed |
"""])

wp("p0-wp02","paddle-application","Paddle sandbox and live application",0,[],"0.5 (+ external wait)","manual","Owner",
 "Have a working Paddle sandbox and a submitted live application, timed so Paddle's reviewers see the final public pages.",
 ["Owner confirms the Paddle sandbox account works and records the seller type (individual).",
  "Submit the live application once P4-WP00 to P4-WP03 drafts are published (pricing, terms, refund, privacy and cookie pages name the correct seller).",
  "Record every Paddle review request (documents, website comments, legal-page comments) with date in the execution report; open follow-up items where changes are needed.",
  "Record the approval date (gates P3-WP05)."],
 ["Paddle sandbox account working",
  "Live application submitted after Phase 4 drafts were published",
  "All Paddle review feedback logged; approval date recorded when received"],
 ["None in Lovable. Owner works in the Paddle dashboard."],
 notes=["Phase 1 does not wait for this WP. Phase 3 go-live depends on approval."])

wp("p0-wp03","webhook-path-spike","Spike A: path-style webhook URL and raw body",0,[],"0.5","both","Antigravity (function and test), Lovable (deploy)",
 "Prove that `/functions/v1/payment-webhook/<provider>` reaches one function on the hosted backend and that the handler can read the exact raw request body. This also provides the public endpoint that P0-WP05 needs.",
 ["Write a minimal `payment-webhook` spike function that logs provider segment, body length and SHA-256 of the raw body (never the body).",
  "Ask Lovable to deploy it; call it with path and query forms; compare body hash to the sent bytes.",
  "If path routing fails, record `?provider=` as the form and update DL5.",
  "Leave the function deployed (no database writes) for P0-WP05 capture."],
 ["Path form (or fallback query form) confirmed and DL5 updated",
  "Raw body hash matches the sent payload byte-for-byte",
  "No payload content written to logs"],
 ["Lovable: deploy the spike function. Pushing code does not deploy it."])

wp("p0-wp04","hmac-verification-spike","Spike B: Web Crypto HMAC verification",0,["p0-wp03"],"0.5","automated","Antigravity",
 "Implement Paddle-format HMAC-SHA256 signature verification with the Web Crypto API in Deno, using a constant-time comparison.",
 ["Parse the `Paddle-Signature` header (`ts=…;h1=…`).",
  "Compute HMAC-SHA256 over `ts:rawBody`; compare in constant time.",
  "Reject timestamps outside a configurable tolerance.",
  "Deno tests: valid, tampered body, wrong secret, stale timestamp, malformed header."],
 ["Deno test suite passes for all five cases",
  "No dependency outside Web Crypto"],
 ["None."])

wp("p0-wp05","paddle-fixtures","Spike C: Paddle sandbox fixtures",0,["p0-wp02","p0-wp03"],"1","both","Owner (Paddle dashboard), Lovable (deploy, secret), Antigravity (scrub and commit)",
 "Capture at least 10 real Paddle sandbox webhook payloads covering purchase, subscription, cancel and refund, and store them scrubbed as contract fixtures.",
 ["Lovable deploys a capture build of the P0-WP03 function (writes the raw body to a temporary, service-only location for the capture window).",
  "Lovable adds the Paddle sandbox webhook secret.",
  "Owner registers the sandbox notification destination in Paddle pointing at the P0-WP03 URL.",
  "Owner runs: one-off purchase, subscription start, renewal (simulated), plan change, cancel, resume, refund, and chargeback where the sandbox allows.",
  "Antigravity removes personal data and secrets (emails, names, addresses, IPs, tokens), keeps IDs consistent, and commits to `docs/contracts/fixtures/paddle/<event-type>-NN.json` with a README listing the source scenario.",
  "Verify each fixture still passes P0-WP04 verification with a re-signed test secret.",
  "Delete the temporary capture data and redeploy the non-capturing build."],
 ["At least 10 scrubbed fixtures committed under docs/contracts/fixtures/paddle/",
  "Scrub check (no emails, names, addresses, IPs or secrets) passes",
  "Temporary capture storage removed"],
 ["Lovable: deploy capture build; add sandbox webhook secret; redeploy non-capturing build after capture.",
  "Owner: register the sandbox destination in the Paddle dashboard."])

wp("p0-wp06","table-retirement-question","Spike D: schema reset question (non-blocking)",0,[],"0.5 (time-boxed)","manual","Antigravity (question), Lovable (answer)",
 "Ask the platform, read-only, whether deprecated tables may be dropped or the schema reset with explicit approval. Time-boxed to half a day. Nothing depends on the answer; DL4 is already additive clean-slate.",
 ["Ask the read-only question; record the answer verbatim.",
  "Also ask whether `cron.unschedule` may run inside a migration (needed by P2-WP05); record the answer.",
  "If a safe reset exists, record it as an optional post-Phase-5 cleanup task; otherwise record 'not available'."],
 ["Answers recorded in the execution report and DL4 notes",
  "Stopped at half a day regardless of outcome"],
 ["None (read-only questions)."])

wp("p0-wp07","local-toolchain","Spike E: local toolchain",0,[],"0.25","automated","Antigravity",
 "Prove the local test stack runs on a clean checkout on the engineer's machine.",
 ["Clean clone; `bun install`; `bun run verify`; `bun run test:db` against a disposable Postgres; `deno test supabase/functions/`.",
  "Record versions and any missing system component with its fix."],
 ["All four commands green on a clean checkout",
  "Versions and fixes recorded"],
 ["None."])

wp("p1-wp01","neutral-tables","Neutral payment tables and RLS",1,["p0-wp01"],"1.5","automated","Antigravity",
 "Author the additive migration creating the neutral payment schema beside the legacy tables, unused by the app.",
 ["Create `payment_providers` (`id`, `mode` sandbox|live, `enabled boolean default false`, `retired boolean default false`, capabilities), `payment_routes`, `catalog_prices`, `payment_customers`, `billing_subscriptions`, `payments`, `entitlements`, `payment_events`.",
  "`payment_events` includes `livemode boolean not null`, `followups jsonb not null default '[]'`, status (`received|processed|ignored|failed|dead`), dedupe key unique per provider, raw payload with retention timestamp.",
  "Foreign keys, partial unique indexes (one live subscription per user; one paid pass per menu), check constraints (integer cents, ISO currency).",
  "For each table in the same file: CREATE, GRANT (service_role all; authenticated SELECT only where an owner-read policy exists; no anon), ENABLE RLS, policies.",
  "Add deprecation comments to `subscriptions`, `subscription_starts`, `subscription_refunds`, `menu_purchases`.",
  "Timestamp the file so it orders first in the Phase 1 set."],
 ["Migration replays cleanly on a disposable Postgres after all existing migrations",
  "RLS read-isolation tests written (run in P1-WP05)",
  "No drops, renames, type changes or NOT NULL without default on existing tables"],
 [P1BATCH])

wp("p1-wp02","ported-triggers","Port safety triggers and legacy isolation test",1,["p1-wp01"],"1","automated","Antigravity",
 "Port the existing safety triggers to the neutral tables and prove legacy triggers cannot affect them.",
 ["Port: refunded-subscription regrant guard, refund-facts preservation, payment retention (no hard delete of paid/refunded rows), set-once subscription start, revoked-entitlement guard.",
  "SQL test: writes to each dormant legacy table fire legacy triggers without changing any neutral-table row.",
  "One SQL suite per trigger in `scripts/db-tests/`."],
 ["Each trigger has a passing SQL suite on the disposable Postgres",
  "Legacy isolation test passes"],
 [P1BATCH])

wp("p1-wp03a","core-functions","Core transactional functions",1,["p1-wp01"],"1.5","automated","Antigravity",
 "Author `apply_payment_event` and `resolve_checkout_route` under new names, leaving existing resolvers untouched.",
 ["`apply_payment_event(event_id)`: SECURITY DEFINER, fixed search_path, service-only grant; per-subject advisory lock (`pg_advisory_xact_lock`) so concurrent applications serialize; applies the event matrix to payments, subscriptions and entitlements; marks the event processed; records follow-ups.",
  "`resolve_checkout_route(user, offer, region)`: returns provider and catalog price from enabled providers and routes only.",
  "Do not replace `get_effective_limits`, `consume_usage_quota_for` or `refund_eligibility_for` (P2-WP05 does)."],
 ["Event-matrix, duplicate, out-of-order (refund before checkout) and concurrency (two sessions, same event) suites pass",
  "Execute revoked from public, anon and authenticated"],
 [P1BATCH])

wp("p1-wp03b","operational-functions","Operational and admin functions",1,["p1-wp01"],"1","automated","Antigravity",
 "Author the remaining database functions the adapters and operations need.",
 ["`ingest_payment_event` (dedupe insert, returns existing row on duplicate; concurrency test with advisory lock).",
  "`get_public_catalog` (public prices from `catalog_prices` for enabled routes; anon-readable, no internal IDs).",
  "`expire_stale_pending_payments`, `retry_failed_payment_events`, `purge_payment_event_payloads` (90-day retention, DL6).",
  "`admin_grant_entitlement`, `admin_revoke_entitlement` (admin-role checked, audited).",
  "`delete_payment_records_for` (anonymize, keep ledger; blocked while paid time is live).",
  "All SECURITY DEFINER with fixed search_path and least-privilege grants."],
 ["One SQL suite per function including grant checks",
  "Admin functions refuse non-admin callers",
  "Concurrent ingest of the same event yields one row"],
 [P1BATCH])

wp("p1-wp04","seed-catalog","Seed providers, routes, catalog and Menu Pass price",1,["p1-wp01"],"0.5","both","Antigravity (authoring), Lovable (data operation), Owner (confirm amounts)",
 "Seed providers (disabled), routes and the Stripe catalog at the current price list, and set `offers.menu_pass.price_cents` to 499.",
 ["Seeds are **data operations, not schema migrations**: the platform migration tool accepts DDL only. Author `scripts/payments/seed-phase1.sql` (idempotent `INSERT … ON CONFLICT DO NOTHING`), executed by Lovable as a data operation in the P1-WP05 run, after the schema files.",
  "Providers `stripe` and `paddle` inserted with `enabled = false`, `retired = false`. Only the Owner flips `enabled`, in P3-WP05, through the admin setting.",
  "Catalog: Menu Pass 499; Home Chef 999 monthly / 9900 annual; Pro Host 1999 monthly / 19900 annual (USD cents), using the existing Stripe test price IDs read from settings at seed time (no IDs in code).",
  "`offers.menu_pass.price_cents`: first verify on the disposable Postgres whether `update_setting` can run without an authenticated admin JWT. Expected: it cannot (it checks the caller's admin role and its optimistic version). Then use a plain `UPDATE app_settings SET value = '499', version = version + 1, updated_at = now() WHERE key = 'offers.menu_pass.price_cents'` plus a matching history row, mirroring how earlier seeds wrote settings. If the history table rejects non-RPC writes, the fallback is an explicit Owner action in Admin → Settings. Record which path was used.",
  "Confirm each Stripe test price amount matches its catalog row."],
 ["Seed script idempotent (runs twice with no change)",
  "Providers disabled; amounts match the price list",
  "`offers.menu_pass.price_cents` = 499 with version incremented and history recorded; path used recorded"],
 ["Lovable: run the seed as a data operation in the P1-WP05 run (not as a migration)."])

wp("p1-wp05","sql-safeguards","Batch apply Phase 1, safeguards and types",1,["p1-wp02","p1-wp03a","p1-wp03b","p1-wp04"],"1","both","Antigravity (local proof), Lovable (apply, types)",
 "Apply the Phase 1 migration files in one platform run with a proven local result, a forward-fix plan and an exact object inventory.",
 ["Local proof: replay ALL repository migrations plus the Phase 1 files on a disposable Postgres; run every SQL suite; record command, counts and result here.",
  "Write the object inventory: every table, index, constraint, trigger, function, policy and grant created, per file.",
  "Write the forward-fix plan: the platform cannot run destructive downgrades, so for a partial apply list the follow-up forward migration and the manual cleanup statements per file that Lovable would run with owner approval.",
  "Lovable applies the files in timestamp order in one run (separate files, so a failure points to one file), then runs the P1-WP04 seed as a data operation.",
  "Pull the regenerated `types.ts`; commit.",
  "Run the existing app test suite to confirm nothing changed for users."],
 ["Local replay and all SQL suites green (result recorded)",
  "Object inventory and forward-fix plan committed in the execution report",
  "Hosted apply succeeded for every file; seed applied",
  "Generated types committed; existing tests pass"],
 ["Lovable: apply the Phase 1 migration files in one run, in order; run the seed data operation; regenerate types."])

wp("p1-wp06","frozen-contract","Frozen contract: PaymentAdapter and NormalizedPaymentEvent",1,["p0-wp04","p0-wp05","p1-wp03a"],"0.5","automated","Antigravity",
 "Freeze the adapter interface and normalized event types after validating them against real Paddle payloads, so Phase 2 specs can rely on them.",
 ["Write `supabase/functions/_shared/payments/core/contract.ts` with `PAYMENT_CONTRACT_VERSION = 1`, `PaymentAdapter` (capabilities: checkout, webhook, refund, manage, reconcile; optional `ack()` reserved for Phase 6) and `NormalizedPaymentEvent` (type union incl. `unknown`, dedupe key, integer cents, currency, `livemode`, `user_id`, provider IDs, occurred_at).",
  "Update `docs/contracts/payment-adapter.md` to match and mark it frozen.",
  "Unit test: every P0-WP05 fixture maps to a valid `NormalizedPaymentEvent` shape."],
 ["Contract file and doc committed with version 1",
  "All Paddle fixtures validate against the shape",
  "Change rule documented: additive-only after Phase 1; new event types and optional methods allowed; removals or type changes require a version bump and owner approval"],
 ["None."])

wp("p2-wp01","adapter-core","Adapter core, contract suite and CI guards",2,["p1-wp05","p1-wp06"],"2","automated","Antigravity",
 "Build the provider-neutral core and author the shared adapter contract suite and CI guards.",
 ["`_shared/payments/core/`: registry, router (reads providers, routes, catalog), typed errors, correlation IDs.",
  "Adapter contract suite (run once per adapter): stable dedupe key, integer cents, currency present, `user_id` from custom data, unknown events map to `unknown`, tampered body rejected, stale timestamp rejected, unsupported capability throws typed error, `livemode` set.",
  "CI guards: no provider SDK import outside its adapter folder; no provider names in the core folder or in migration function bodies; migrations additive-only; types file current; no price literals in `src/` and `supabase/functions/` (excluding tests and fixtures); no references to legacy tables outside `supabase/migrations/`, `drizzle/` and the isolation SQL test."],
 ["Core unit tests pass",
  "Contract suite exists and is wired to run per registered adapter",
  "All six CI guards run in default CI and fail on a seeded violation"],
 ["None."], notes=[CONTRACT])

wp("p2-wp02","stripe-adapter","Stripe adapter with parity",2,["p2-wp01"],"2","automated","Antigravity",
 "Re-express existing Stripe behavior as a `PaymentAdapter` and pass the contract suite before any cutover.",
 ["Webhook mapping (plus subscription dispute), checkout, upgrade/downgrade with existing proration rules, cancel, resume, portal links, receipts, reconcile.",
  "Replace email-based customer lookup with `payment_customers`.",
  "Convert the Stripe-shaped suites into recorded-fixture adapter tests (no network, no secrets)."],
 ["Contract suite passes for Stripe",
  "Fixture tests pass with no network access"],
 ["None."], notes=[CONTRACT])

wp("p2-wp03","unified-webhook","Unified payment-webhook",2,["p2-wp01"],"1.5","both","Antigravity (code), Lovable (deploy), Owner (Stripe dashboard)",
 "Ship the unified webhook: raw body, verify, ingest, apply, fast acknowledge, follow-ups after the response, and the livemode mismatch guard.",
 ["Read raw body; route by provider (path or query per DL5); verify signature; `ingest_payment_event`; `apply_payment_event`; return 2xx; run provider follow-up calls after the response and store them in `payment_events.followups`.",
  "Livemode guard: if the event's livemode differs from the provider's `mode`, store status `ignored`, send an email alert, never fulfil. Scenario 23 is the acceptance test.",
  "Webhook re-pointing (no double delivery): in the release window, after functions deploy, the Owner edits the existing Stripe test-mode endpoint's URL to the new `payment-webhook` URL (same endpoint, so only one is ever live) and Lovable updates the signing secret if Stripe rotates it. Never add a second endpoint alongside the old one.",
  "After Paddle go-live the Stripe test endpoint is removed from the hosted URL (DL13)."],
 ["Scenario 23 test passes (ignored, alerted, not fulfilled)",
  "Duplicate and bad-signature tests pass",
  "Response returned before follow-ups run (timing test)",
  "Exactly one Stripe test endpoint exists after re-pointing"],
 ["Lovable: deploy `payment-webhook` in release-train step 2.",
  "Owner: re-point the existing Stripe test endpoint URL after step 2.", TRAIN])

wp("p2-wp04","edge-functions","Rewrite billing edge functions",2,["p2-wp02","p2-wp03"],"2.5","both","Antigravity (code), Lovable (deploy)",
 "Rewrite user-facing billing functions on the neutral router.",
 ["`create-checkout`, `manage-subscription`, `get-billing-status` (replaces `check-subscription`), `get-payment-status`, `get-purchase-receipt`, `sync-catalog` (Stripe), `delete-account` update.",
  "Keep old function names deployed until P2-WP06 is published; delete them in a follow-up after the window.",
  "Preserve existing rate limits, opaque error references and the origin allowlist."],
 ["Deno tests for validation, authorization and error shapes pass",
  "Old function names still respond during the window"],
 ["Lovable: deploy all listed functions in release-train step 2.", TRAIN])

wp("p2-wp05","cutover-migration","Cutover migration and rollback",2,["p2-wp04"],"1.5","both","Antigravity (code), Lovable (apply)",
 "Switch the database readers to the neutral tables in one migration, with a one-apply rollback.",
 ["Replace `get_effective_limits`, `consume_usage_quota_for`, `refund_eligibility_for` and the expiry function to read neutral tables.",
  "Disable the legacy expiry cron job with `cron.unschedule('<job name>')` if P0-WP06 confirms the migration runner allows it; otherwise the recorded workaround: Lovable runs `select cron.unschedule(...)` as a separate data operation in the same window.",
  "Schedule retry and purge jobs (same rule).",
  "Ship `rollback.sql` in the pull request with the exact previous bodies of every replaced function (copied from the deployed definitions) and the re-schedule statement.",
  "Post-window smoke checklist in Stripe test mode: one Menu Pass purchase, one subscription purchase, one refund — each verified in `payments` and `entitlements`."],
 ["Migration replays on disposable Postgres; all SQL suites green",
  "rollback.sql replays cleanly after the migration and restores previous behavior (tested)",
  "Legacy cron disabled; legacy-table CI guard green",
  "Smoke checklist passed after the window"],
 ["Lovable: apply the cutover migration in release-train step 1 (and the cron data operation if needed).", TRAIN])

wp("p2-wp06","frontend-cutover","Frontend cutover",2,["p2-wp05"],"2","both","Antigravity (code), Lovable (publish)",
 "Move the app's reads and checkout flow to the neutral layer.",
 ["Access resolver repository and frontend reads use `entitlements`.",
  "Add `useCheckout` with all presentation types; prices from `get_public_catalog()`; remove code fallback price constants and the `299` default.",
  "`CheckoutReturn` uses the internal payment ID.",
  "Rename the `stripe_portal_active` session marker to a provider-neutral name (for example `billing_portal_active`) and update its readers and tests. Phase 4 must not edit these files in parallel.",
  "New EN/ZH strings in locale files only."],
 ["Unit and browser tests pass",
  "Price-literal guard green; no `299` or other price fallback remains",
  "Marker renamed everywhere (guard test)"],
 ["Lovable: publish in release-train step 3.", TRAIN])

wp("p2-wp07","payment-reconcile","payment-reconcile function and schedule",2,["p2-wp04"],"1","both","Antigravity (code), Lovable (deploy, schedule)",
 "Add the reconcile job: daily sweep, per-user refresh under a token-fenced lease, and follow-up retries.",
 ["Daily schedule; on-demand user refresh reuses the existing lease pattern; retries failed follow-ups; reports drift count.",
  "Provider unreachable: event stays processed and the follow-up is retried (scenario 18)."],
 ["Deno tests for lease contention, retry and drift reporting",
  "Schedule registered"],
 ["Lovable: deploy in release-train step 2; register the daily schedule.", TRAIN])

wp("p2-wp08","stripe-parity-matrix","Stripe parity scenario matrix",2,["p2-wp06"],"1","both","Antigravity, Owner (Stripe test dashboard)",
 "Run the 23-scenario matrix against Stripe test mode. The contract suite already passed in P2-WP02.",
 ["Run every scenario; record outcome per row.",
  "The hosted Stripe test webhook is allowed for this gate (before Paddle go-live only, DL13)."],
 ["All 23 scenarios pass and are recorded",
  "`bun run verify`, DB suites and Deno tests green in CI"],
 ["None beyond the release train already applied."])

wp("p2-wp09","replay-test","Event replay test",2,["p2-wp08"],"0.5","automated","Antigravity",
 "Prove that re-applying every stored event on an empty schema reproduces the same state.",
 ["Script exports events (scrubbed), replays them on a disposable Postgres and compares payments, subscriptions and entitlements.",
  "Run in CI nightly and before releases."],
 ["Replay produces identical state",
  "Nightly job configured"],
 ["None."])

wp("p2-wp10","stripe-sandbox-workflow","Stripe nightly sandbox workflow",2,["p2-wp08"],"0.5","automated","Antigravity (workflow), Owner (GitHub secrets)",
 "Add a nightly/manual GitHub workflow that exercises the Stripe adapter against Stripe test mode, separate from default CI.",
 ["Workflow uses test-mode keys from GitHub Actions secrets; refuses to run if a key is not a test key.",
  "Default CI never reads these secrets.",
  "Uses local forwarding or fixture replay, never the hosted webhook after Paddle go-live."],
 ["Workflow runs on manual dispatch and schedule",
  "Live-key refusal tested"],
 ["Owner: add Stripe test-mode secrets in GitHub (not in Lovable)."])

SK = "Staged: the full spec is written after the Phase 2 gate passes, using the final `apply_payment_event` signature and Phase 0 fixtures."
wp("p3-wp01","paddle-adapter","Paddle adapter",3,["p2-wp08","p0-wp05"],"2","automated","Antigravity",
 "Paddle `PaymentAdapter` built from the Phase 0 fixtures. Must pass the same contract suite as Stripe.", [SK],
 ["Contract suite (the same shared contract suite passed by Stripe) passes for Paddle BEFORE any sandbox testing", "All Paddle fixtures map correctly"], ["None."], skeleton=True)
wp("p3-wp02","paddle-sync-catalog","sync-catalog for Paddle",3,["p3-wp01"],"1","both","Antigravity, Lovable",
 "Validate Paddle product and price IDs and fill `catalog_prices`.", [SK],
 ["IDs validated against the Paddle API; catalog rows filled"], ["Lovable: add Paddle sandbox API secret; deploy."], skeleton=True)
wp("p3-wp03","paddle-overlay","Paddle.js overlay and management links",3,["p3-wp01"],"1","both","Antigravity, Lovable",
 "Overlay checkout in `useCheckout` and Paddle management links on the billing page.", [SK],
 ["Browser tests for overlay states pass"], ["Lovable: add client token; publish."], skeleton=True)
wp("p3-wp04","paddle-sandbox-matrix","Paddle sandbox scenario matrix",3,["p3-wp02","p3-wp03"],"1","both","Antigravity, Owner",
 "Run the 23-scenario matrix in Paddle sandbox.", [SK], ["All simulable scenarios pass and are recorded"], ["None."], skeleton=True)
wp("p3-wp05","paddle-go-live","Paddle go-live and rollback check",3,["p3-wp04","p4-wp00","p4-wp01","p4-wp02","p4-wp03","p4-wp04"],"1","both","Owner, Lovable, Antigravity",
 "Go live on Paddle. External dependency: Paddle live application approved (DL1).", [SK,
  "Owner sets the Paddle provider `mode` to live and flips `payment_providers.enabled` for Paddle through the admin setting; enables the Paddle route and disables the Stripe route.",
  "Remove the Stripe test endpoint from the hosted URL (DL13)."],
 ["Paddle live approval recorded (P0-WP02)",
  "One real purchase and one real refund observed end to end",
  "Legal pages name the correct seller; lawyer review recorded (P4-WP04)",
  "Rollback verified: Paddle route and offer toggles off stop new sales without touching entitlements"],
 ["Lovable: add live secrets (API key, webhook secret, client token); publish.", "Owner: register the live webhook in Paddle; flip provider enabled."], skeleton=True)

wp("p4-wp00","billing-profile-and-templates","Billing profile settings and legal templates",4,["p0-wp01"],"1.5","both","Antigravity (code), Lovable (apply, publish), Owner (values)",
 "Make seller identity and processor names come from settings, so the legal and marketing pages change without a code deploy.",
 ["Additive migration (timestamp after every Phase 1 file, so the batches never interleave) for anything schema-level; `app_settings` keys seeded as a data operation: `billing.seller_mode` (`merchant_of_record`|`direct`), `billing.seller_name`, `billing.support_email`, `billing.entity_status` (`individual`|`company`), `billing.entity_legal_name`, `billing.entity_jurisdiction`, `billing.processors` (list).",
  "`get_public_billing_profile()` returning only public keys; anon-readable.",
  "Convert EN/ZH legal JSON (terms, privacy, refund, cookies) into templates with placeholders (`{sellerName}`, `{processors}`, `{supportEmail}`, …) rendered from the profile. Ship as a new dated version under the existing legal versioning convention; keep old versions.",
  "Fallback: if the profile cannot load, show a neutral notice, never a stale provider name."],
 ["Changing a profile setting changes the rendered pages in both languages with no code deploy (tested with a fixture and once on preview)",
  "Templates render with no unresolved placeholder (test)",
  "Migration ordered after Phase 1 files"],
 ["Lovable: apply the migration; run the settings seed as a data operation; publish. Publish before the Paddle live application is submitted (P0-WP02)."])

wp("p4-wp01","merchant-disclosure","Seller disclosure and governing law",4,["p4-wp00"],"1","both","Antigravity, Lovable",
 "Show the correct seller and Merchant of Record disclosure in EN/ZH, and move the interim governing-law clause behind `billing.entity_status`.",
 ["Footer, pricing and checkout disclosure read from the profile.",
  "Governing-law clause renders only for the matching `entity_status` and changes when the status becomes `company`.",
  "Guard: no provider name appears as literal text in legal or marketing content."],
 ["Provider-name literal guard green",
  "Clause switches with `entity_status` (test both values, EN/ZH)"],
 ["Lovable: publish (before the Paddle live submission)."])

wp("p4-wp02","terms-and-refund","Terms of sale and refund guarantee alongside Paddle",4,["p4-wp00"],"1","both","Antigravity (draft), Owner (approval)",
 "Rewrite the refund and terms copy so Eatae's 30-day guarantee coexists with Paddle's own buyer terms, without restating them.",
 ["Refund text: state Eatae's guarantee and eligibility; refer to the seller's buyer terms through the `{sellerName}` placeholder; do not copy Paddle's terms.",
  "Keep the email-only refund request route.",
  "Mark all copy as engineering output pending lawyer review (P4-WP04); it is not legal advice."],
 ["EN/ZH parity tests pass",
  "No restatement of provider terms; no provider literal",
  "Owner approves the draft for publication"],
 ["Lovable: publish (before the Paddle live submission)."])

wp("p4-wp03","checkout-branding-and-cookies","Checkout branding, receipts and cookie notice",4,["p4-wp01","p4-wp02","p2-wp06"],"0.5","both","Antigravity, Owner, Lovable",
 "Align checkout branding, receipt display and the cookie notice with the renamed portal marker, ready for Paddle review.",
 ["Cookie notice EN/ZH names the marker renamed in P2-WP06 (no `stripe_portal_active`).",
  "Owner sets Paddle checkout branding (logo, name) in the Paddle dashboard.",
  "Receipt display localized from provider-neutral fields."],
 ["Cookie notice matches the actual marker name (test)",
  "Pages ready for Paddle review"],
 ["Lovable: publish (before the Paddle live submission).", "Owner: Paddle checkout branding."])

wp("p4-wp04","lawyer-review","Lawyer review and decision-log sign-off",4,["p4-wp01","p4-wp02","p4-wp03"],"external","manual","Owner",
 "A qualified lawyer reviews the published legal content and the result is recorded in the decision log. May follow the Paddle live submission but gates P3-WP05.",
 ["Owner engages the reviewer; records date, scope and outcome in the plan's decision log.",
  "Required changes become a new dated legal version via the P4-WP00 templates."],
 ["Review recorded in the decision log", "Required changes published"],
 ["Lovable: publish any revised version."])

SK5 = "Staged: the full spec is written after Paddle go-live."
wp("p5-wp01","admin-tools","Admin payment tools",5,["p3-wp05"],"1.5","both","Antigravity, Lovable",
 "Event list and filter, replay, mark dead; stuck pending payments; audited grant and revoke; payments CSV export.", [SK5],
 ["Admin-only access tested", "Replay and grant/revoke audited"], ["Lovable: publish."], skeleton=True)
wp("p5-wp02","alerts","Operational alerts",5,["p5-wp01"],"1","both","Antigravity, Lovable",
 "Email alerts: dead events, signature-failure spike, reconcile drift, webhook silence.", [SK5],
 ["Alert test events received by the operator"], ["Lovable: deploy; add alert secrets."], skeleton=True)
wp("p5-wp03","runbooks","Write the ten runbooks",5,["p3-wp05"],"1","manual","Antigravity (draft), Owner (review)",
 "Runbooks: go-live and provider switch; secret rotation; replay; dead event; provider outage; refund and chargeback; manual grant and revoke; backup and restore; account deletion with an active subscription; entity transition.", [SK5],
 ["All ten runbooks committed under docs/guides/"], ["None."], skeleton=True)
wp("p5-wp04","drills","Operational drills",5,["p5-wp02","p5-wp03"],"1","manual","Owner, Antigravity",
 "Rotate a webhook secret; replay a day into a scratch database; recover a bad deploy; revoke a fraudulent entitlement; delete an account with an active Paddle customer.", [SK5],
 ["Every drill completed once with notes"], ["Lovable: as each runbook requires."], skeleton=True)
wp("p5-wp05","security-review-and-dd-pack","Security review and due-diligence pack",5,["p5-wp04"],"1","both","Antigravity, Owner",
 "Security review (RLS, webhook fuzzing, replay attack) and the due-diligence pack including the data inventory.", [SK5],
 ["Security findings closed or accepted", "Due-diligence pack assembled, including the data inventory"], ["None."], skeleton=True)

SK6 = "Optional, skeleton only (DL9). Build only after Phase 3 is live and a China-capable merchant account exists."
wp("p6-wp01","cn-catalog-route","CNY catalog and CN route",6,["p3-wp05"],"1","both","Antigravity, Lovable, Owner",
 "Separate CNY Menu Pass catalog row (no dynamic conversion); `CN` route; subscription UI hidden for that route.", [SK6],
 ["CN route offers Menu Pass only"], ["Lovable: apply migration; publish."], skeleton=True)
wp("p6-wp02","wechat-alipay-adapters","WeChat Pay and Alipay adapters",6,["p6-wp01"],"6","automated","Antigravity, Lovable",
 "Adapters with checkout, webhook, optional refund and the optional `ack()` hook; QR modal; certificate rotation.", [SK6],
 ["Contract suite passes for both"], ["Lovable: deploy; add secrets."], skeleton=True)
wp("p6-wp03","cn-sandbox-suite","China sandbox scenarios",6,["p6-wp02"],"2","both","Antigravity, Owner",
 "Sandbox purchase, notification, refund and replay for both wallets.", [SK6],
 ["All four pass for both wallets"], ["None."], skeleton=True)

IDS = {w["id"] for w in WPS}
os.makedirs(D, exist_ok=True)
for f in glob.glob(f"{D}/*.md"):
    os.remove(f)
for w in WPS:
    for d in w["deps"]:
        assert d in IDS, d
    deps = ", ".join(d.upper() for d in w["deps"]) or "none"
    if w["id"] == "p3-wp05":
        deps += "; external: Paddle live application approved (DL1)"
    L = [f"# {w['id'].upper()} — {w['title']}", "",
         f"- **Plan:** {PLAN} (section 7, Phase {w['phase']})",
         f"- **Phase:** {w['phase']} · **Depends on:** {deps} · **Estimate:** {w['est']} days",
         f"- **Status:** {'staged (outline only)' if w['skeleton'] else 'todo'}",
         f"- **Gate type:** {w['gate']}",
         f"- **Actor:** {w['actors']}", "",
         "## Goal", "", w["goal"], ""]
    for n in w["notes"]:
        L += [n, ""]
    L += ["## Tasks", ""] + [f"- [ ] {t}" for t in w["tasks"]] + [""]
    L += ["## Exit gate", ""] + [f"- [ ] {e}" for e in w["exit"]] + [""]
    L += ["## Manual Lovable actions", ""] + [f"- {m}" for m in w["manual"]] + [""]
    L += ["## Actors", "", ACTORS, ""]
    L += ["## Completion", "", f"Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-{w['id']}.md", ""]
    open(f"{D}/{w['id']}-{w['slug']}.md", "w").write("\n".join(L))

r = json.load(open("docs-data/registry.json"))
r["entries"] = [e for e in r["entries"] if "work-packages/payment-architecture/" not in e["path"]]
for w in WPS:
    r["entries"].append(dict(path=f"{D}/{w['id']}-{w['slug']}.md",
        title=f"Payment architecture {w['id'].upper()}: {w['title']}", type="work-package", origin="ai",
        status="draft", created_at=TS, updated_at=TS, summary=w["goal"][:200]))
for e in r["entries"]:
    if e["path"] == PLAN:
        e["origin"] = "mixed"; e["updated_at"] = TS
if not any(e["path"] == "docs/contracts/payment-adapter.md" for e in r["entries"]):
    r["entries"].append(dict(path="docs/contracts/payment-adapter.md", title="Payment adapter contract",
        type="contract", origin="ai", status="draft", created_at=TS, updated_at=TS,
        summary="PaymentAdapter and NormalizedPaymentEvent contract, version constant and additive-only change rules."))
with open("docs-data/registry.json", "w") as fh:
    json.dump(r, fh, indent=2, ensure_ascii=False); fh.write("\n")
print(len(WPS), "WPs")
