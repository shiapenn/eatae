# Eatae monetization modernization — handover

**Verified:** 2026-10-25 UTC. **Verified source baseline:** `1ec26c538ff7e293079bef034c83daf6f6c999af` (`1ec26c5`).

**Scope:** repository source, both migration histories, checked-in seeds, live public-schema/settings metadata, secret-name inventory, hosted auth redirects, CI configuration and Lovable preview build status. No secret values were read for this handover. **Resulting documentation commit / its GitHub CI: UNVERIFIED** until Lovable sync exposes the commit and an authorized GitHub read confirms its run. This header identifies the audited source, not a self-referential hash of this document.

## 1. Read-me-first

Read [the plan](eatae-monetization-modernization-plan.md) first for the product intent and requirements; then this handover for implementation state and next actions. These two files are sufficient to understand what to do next. Linked code and verification files are evidence and execution entrypoints, not additional prerequisite reading. Numbering P0–P8 means the plan's Phase 0–Phase 8.

Eatae generates seasonal menus for signed-in cooks and hosts. The implemented foundation separates the publicly shareable menu overview from protected recipes, saves successful generations automatically, and resolves access from current server facts. The remaining modernization adds reliable one-menu purchases alongside subscriptions, production-quality server-rendered PDFs, unified paywalls and operator controls. A published older website exists, but this modernization is not cleared for commercial launch. See [plan §§3–4](eatae-monetization-modernization-plan.md#3-objectives).

### Working rules

- Follow [plan §3.3 Not-dos](eatae-monetization-modernization-plan.md#33-not-dos-guardrails); do not infer payment, quota, ownership or recipe authority from browser state. The no-raster-export rule is a **target**, not a claim that the retained interim exporter already satisfies it.
- Phase 3 stays **open** until §7's three finish checks pass. Do not start Phase 4, create checkout sessions or publish without the owner's decision. Do not introduce Phase 5 font/layout changes early.
- Evidence must identify a current build: verify hosted build SHA against the tip and confirm the visible source stamp before collecting a screenshot or request capture. Never substitute browser modules to manufacture freshness.
- Report briefly in English; batch related changes. Do not re-run accepted work, broad browser sweeps or rebuild evidence archives without a new failure or explicit request. Preserve Phase 2 archive v3 and Phase 3 archive v1; add deltas to verification documents.
- Keep secrets, tokens, confirmation links, private session files and request credentials out of reports and captures. Use named configuration entries, not values.
- Do not widen hosted permissions to run tests. Use the disposable database replay for privileged safeguards.
- Update this handover **last** in the same change/commit whenever status, architecture, configuration, tests, risks or open items change. A phase report ends with **“handover updated at commit X”** only when X is verified; otherwise state `UNVERIFIED` and the blocker. See root `AGENTS.md` and `.github/pull_request_template.md`.

## 2. Status by phase

“Acceptance recorded at” means the first repository record located, **not** a fabricated commit corresponding to the owner's chat message. Exact owner-acceptance commits are unavailable where marked. No implementation commit automatically proves acceptance.

| Phase | Status | Acceptance commit / record | Verification file or evidence entrypoint |
| --- | --- | --- | --- |
| P0 Preparation | **open** | No full acceptance commit; **UNVERIFIED**. Benchmark choice is approved, but funnel baseline, export edge-tier confirmation and Stripe prerequisites remain incomplete. | `scripts/pdf-benchmark/README.md`, `scripts/pdf-benchmark/before-baseline.json`; plan [§8 / Appendix A](eatae-monetization-modernization-plan.md#8-execution-sequence) |
| P1 Foundations | **accepted** | Acceptance/safeguard record exists by `3cd4629` (2026-10-24); exact owner-acceptance commit **UNVERIFIED**. | No standalone P1 verification file; plan [Appendix A](eatae-monetization-modernization-plan.md#appendix-a-decision-log), `doc/eatae-phase2-verification.md` §Phase 1 follow-ups |
| P2 Entitlement/content protection | **accepted** | First explicit owner-acceptance record `8f318d4` (2026-10-25); exact owner-message commit **UNVERIFIED**. | `doc/eatae-phase2-verification.md`, evidence archive v3 (archive availability in this checkout **UNVERIFIED**) |
| P3 Lifecycle/guest retirement | **open** | Not accepted; baseline `1ec26c5` includes final finish edits. Close only after §7.1. | `doc/eatae-phase3-verification.md`, `doc/evidence/phase3/` |
| P4 Payments | **not started** | — | No phase verification file yet; [plan §8](eatae-monetization-modernization-plan.md#8-execution-sequence) |
| P5 Export platform | **not started** | —; benchmark and interim export authorization are prerequisites, not the completed platform. | `scripts/pdf-benchmark/before-baseline.json`; no P5 verification file yet |
| P6 Paywall/surfaces | **not started** | —; lifecycle action/badge groundwork does not close this phase. | No phase verification file yet |
| P7 Console completion | **not started** | —; P1 console/history groundwork exists. | No phase verification file yet |
| P8 Cleanup/launch | **not started** | — | No launch verification file yet |

Historical plan/roadmap statements saying “230 tests,” “failure keeps its quota,” or that only email remains are superseded by the current code and this handover. These are not new outstanding re-tests of accepted privileged safeguards.

## 3. Architecture map

### 3.1 Persistence and migrations

The replay order is **all sorted `supabase/migrations/*.sql`, then all sorted `drizzle/migrations/*.sql`**; `scripts/db-tests/replay.sh` implements it. There are **62 SQL migrations**: 44 timestamped plus 18 numbered (`0000`–`0017`). Do not use `drizzle/schema.ts` alone as a complete representation of the live schema.

Live metadata verified **18 public tables**, all with RLS enabled, and one view:

| Table/view | Current responsibility and boundary |
| --- | --- |
| `profiles`, `user_roles` | Account profile and protected administrator role. Server/SQL role checks, not editable user metadata, authorize admin operations. |
| `subscriptions`, `usage_counters` | Current tier/status and Monday-UTC weekly menu/PDF usage; missing account rows default to free and are provisioned idempotently. Legacy saved-count column still exists. |
| `saved_menus` | Required owner, saved/soft-deleted lifecycle, overview-only `menu_data`, private `input_data`, `is_shared`, `source_menu_id`, immutable provenance and generation request link. No client recipe/ownership writes. |
| `menu_recipes` | `(menu_id,dish_index)` recipe store; service-only access, no anonymous/authenticated direct SELECT, including administrators. |
| `generation_requests` | Per-user/request-ID claims, input hash, replay states, quota charge/refund timestamp, result/tombstone and provenance. Owner SELECT; service-only mutations. |
| `menu_purchases` | Minimal P2 resolver ledger; owner SELECT, service writes, one paid purchase per non-null menu; menu deletion sets its menu link null. P4 fulfillment/event ledger is not implemented. |
| `app_settings`, `app_settings_history` | Typed per-key settings, public subset/admin reads, version locking, append-only old/new values with reason/actor and linked rollback. |
| `option_catalog`, `option_policy_versions`, **view** `option_policy_current` | Admin catalog and immutable snapshots; consumers see only the latest resolved policy, not catalog snapshots. |
| `menu_events`, `menu_feedback`, `feedback` | Validated server events, menu ratings and general feedback. Full client ingest/derived analytics/retention execution are not implemented. |
| `payment_contexts`, `rate_limit_windows` | Legacy checkout-return contexts; atomic short-window counters. Contexts remain until P4 replacement is proven. |
| `waitlist_signups` | Existing waitlist, outside modernization core. |

`payment_events`, `export_jobs` and private bucket `menu-exports` are **planned, absent from the verified table inventory**. The only bucket reported in project configuration is public `avatars`; fresh bucket inventory **UNVERIFIED**.

### 3.2 Database functions/RPCs

Current live catalog verifies 40 public functions. No public function in this inventory grants anonymous EXECUTE. Authenticated callers can execute these **nine** functions, whose internal checks still apply:

| Authenticated RPC | Rule |
| --- | --- |
| `has_role` | Role lookup; no entitlement override. |
| `ensure_account_rows` | Provision caller's profile/free subscription/usage only. |
| `get_effective_limits` | Current subscription/offer-aware limits; absent subscription becomes free. |
| `set_menu_shared` | Owner-only consent to public sharing. |
| `clone_shared_menu` | Requires saved shared source; new owner, neutral private inputs, protected recipe copy, no purchase transfer; caps apply. Returns new ID, not source private context. |
| `update_setting`, `rollback_setting` | Admin-only inside RPC; expected version, reason, validation and audit. Offer toggles refuse rollback. |
| `update_option`, `rollback_option_policy` | Admin-only inside RPC; serialized expected policy version, validated catalog change or compatible snapshot rollback. |

Other current functions (not client RPC entrypoints):

- Generation/account/quota: `begin_generation_request`, `finish_generation_request`, `fail_generation_request`, `refund_generation_quota`, `cleanup_generation_requests`, `generation_pending_expiry_minutes`, `ensure_account_rows_for`, `consume_usage_quota_for`, `consume_usage_quota`, `get_tier_limits`, `check_rate_limit`.
- Readers/legacy compatibility: `get_shared_menu_for`, `get_shared_menu`, `persist_generated_menu`, `ensure_usage_counters_exist`, `reset_weekly_counters_if_needed`, `enforce_saved_menu_limit`, `sync_saved_menu_counter`.
- Settings/options/guards: `validate_setting_value`, `validate_setting_mutation`, `audit_setting_change`, `publish_option_policy`, `reject_audit_mutation`, `protect_menu_overview`, `protect_menu_provenance`, `stamp_menu_foundation`.
- Events/lifecycle: `emit_menu_event`, `validate_menu_event_metadata`, `reject_menu_event_update`, `cleanup_expired_payment_contexts`, `cleanup_expired_rate_limit_windows`, `handle_new_user`, `handle_new_user_tier`, `update_updated_at_column`.

Trigger functions are not APIs to expose. Current body parity for all 40 functions **was not re-run** for this documentation change; historical replay/hosted parity is recorded in Phase 3 verification. The four admin RPCs have repeatable real-user denial and body-parity scripts under `scripts/monetization/`.

### 3.3 All 14 edge entrypoints

Each lives at `supabase/functions/<name>/index.ts`. All **14 import the one `_shared/cors.ts` policy** in current source; current deployed-source hash parity for each is **UNVERIFIED** (do not infer deployment from Git sync).

| Function | Current role |
| --- | --- |
| `generate-menu` | Verify caller/options, claim request/quota transaction, generate, atomically save overview and recipes, return overview + menu ID/replay. |
| `menu-content` | Verify viewer; fresh resolver; owner overview/private input plus permitted teaser/full content, non-owner shared overview without private input. |
| `shared-menu` | Public saved/shared-only whitelisted overview and configured `publicBaseUrl`; no recipe, owner identifiers or private input. |
| `menu-og` | Public shared-only crawler HTML/metadata; same configured public base. Private/missing menu is 404. |
| `admin-menu-content` | Separate verified JWT + admin-role reader for review/export; does not alter ordinary resolver privileges. |
| `authorize-menu-export` | Current per-menu access and atomic tier quota before the retained client exporter; Menu Pass bypasses quota. Interim, not P5 rendering. |
| `consume-quota` | Authenticated adapter to service quota consumption; not a recipe grant. |
| `create-checkout` | Existing subscription checkout with legacy IDs/context flow; no Menu Pass payment-mode implementation yet. |
| `check-subscription` | Browser-triggered Stripe reconciliation; no webhook primary sync yet. |
| `customer-portal` | Authenticated Stripe billing portal. |
| `delete-account` | Existing account deletion/subscription eligibility flow; ledger/event anonymization needs P4/P8 completion. |
| `submit-feedback` | Authenticated feedback persistence/notification path. |
| `reset-weekly-counters` | CRON-secret protected maintenance. |
| `cleanup-draft-menus` | Legacy schedule-compatible name; expired generation claims/context cleanup, not guest drafts; keeps request tombstones. |

`stripe-webhook`, return-verification, `export-menu`, event-ingest and guided price-sync endpoints are **not present**. Do not describe plan endpoints as deployed.

### 3.4 Shared helpers and control flow

| Helper in `supabase/functions/_shared/` | Responsibility |
| --- | --- |
| `cors.ts` | Sole origin/header/method policy; known production hosts, Lovable preview/editor patterns, localhost. |
| `public-site.ts` | `sharing.public_base_url` normalization, shared URL building, own-origin signup redirect. Runtime-independent. |
| `menu-runtime.ts`, `menu-repository.ts` | Server environment, verified JWT subject, UUID validation, service-only fresh facts/persistence. |
| `resolver.ts` | One per-menu decision: owner paid purchase first, then active/trialing unexpired subscription if offer enabled, otherwise free teaser; non-owner recipes denied. Errors unavailable, not grants. |
| `menu-contract.ts`, `menu-content-service.ts` | Overview whitelist, protected recipe boundaries, server-built labeled/bounded teaser and endpoint response construction. |
| `generation-service.ts` | Canonical input/request ID contract, atomic begin/finish/fail orchestration and safe replay. |
| `option-policy.ts`, `taxonomy.ts` | Latest policy validation, canonical option IDs/aliases, effective tier, premium/custom/retired option and preference-cap rules. |
| `settings.ts` | Runtime-independent typed Map reader; 45-second cache helper and explicit fresh read; failures clear cache and fail closed. Not every consumer necessarily retains a cross-request cache. |
| `events.ts` | Allowlisted scalar server metadata; no recipes/raw form inputs. |
| `export-authorization.ts` | Fresh access + tier consumption before interim export; Menu Pass unlimited. |
| `failure.ts` | Short response reference and matching structured sanitized log; no credential-bearing URLs. |

Flow: form/request state may survive login locally, but never conveys authority. Generation validates Premium Options **before** claiming quota. `begin_generation_request` locks `(verified user,requestId)`, provisions missing rows, checks input hash, rate limit and weekly setting-driven quota atomically. Succeeded/pending/rejected requests replay (200/202/rejection); conflicting input is 409. `finish_generation_request` commits saved overview and protected recipes together. Service/model failure calls `fail_generation_request` and refunds the charge's own week; the **same ID** can retry. If refund transport fails, the pending claim remains until cleanup/lazy replay refunds/reclaims it. Only a successful saved result keeps its unit.

Cancellation stops browser polling/navigation, not server work; a started success may still appear in My Menus. It is not a promised server abort/refund. A rejected ID remains rejected; changing input requires a new ID. Legacy clients omitting request ID receive a server UUID; malformed supplied IDs are rejected, so old clients lack the new cross-tab guarantees.

Recipes never reside in the overview. `menu-content` resolves fresh facts per request. Admin review uses its own endpoint. Sharing explicitly discloses public location/date, then sets `is_shared`; public data omits source private `input_data` and ownership. Clone constructs inputs from public location/date/diners/currency/language with budget 0, empty devices/special ingredient, copies recipes server-side, and grants no source purchase. Tier benefits require active/trialing and enabled subscriptions; canceled/past_due become free immediately. Existing paid Menu Pass access survives disabled **new sales**. Premium Options consumes `option_policy_current`; missing/malformed policy is service unavailable, not permissive fallback. See [plan §§5.3–5.8](eatae-monetization-modernization-plan.md#53-premium-options-module).

### 3.5 Settings inventory and rules

Live and seed inventory verified **143 keys**, **97 options**; all setting values/types/constraints match `src/data/monetization/phase1-seeds.json` at the audited baseline. This is point-in-time parity, not permission to overwrite later operator edits. `launch-defaults.json`, `sourceSeeds.ts`, `extract.ts`, `checkSeeds.ts` supply defaults, extraction and standard CI drift checks.

| Key family (exact tier/type IDs below) | Type / current value / rule |
| --- | --- |
| `sharing.public_base_url` | Public `ref`, `https://eatae.xyz`; audited/rollbackable. SQL only requires nonempty text; runtime helper additionally accepts root-only HTTPS, no credentials/query/hash, otherwise caller-origin fallback. |
| `offers.menu_pass.enabled`, `offers.subscription.enabled` | `bool`, both true; audit-only/no rollback; at least one must remain on; subscription-off requires override if active subscribers exist. |
| `offers.menu_pass.price_cents`, `.currency`, `.display_name` | `money_cents` 299 (1–100000); `enum` USD only; `text_i18n` (both en/zh, ≤100 chars, no placeholders). |
| `limits.<tier>.weekly_menus`, `.weekly_pdfs` | `int`, 0–10000. Tiers `free/home_chef/pro_host`: menus 5/20/50, PDFs 0/10/20. Runtime settings, not legacy display constants. |
| `subscription.<tier>.<cycle>_price_cents` | `money_cents` 1–100000, read-only until guided sync. `home_chef`: monthly 799, annual 7900; `pro_host`: monthly 1699, annual 16900. |
| `subscription.<tier>.<cycle>_price_id`, `_product_id` | Nonempty `ref`, non-public/read-only; same two tiers × monthly/annual. IDs intentionally omitted here; retrieve settings when authorized. |
| `teaser.ingredient_count`, `.step_count` | Non-public `int`, 0–20; current 2 ingredients / 1 step. |
| `generation.request_pending_expiry_minutes` | Non-public `int`, 1–60; current 10; used by cleanup and same-ID replay. |
| `share.clone_rate_limit`, `.clone_daily_cap` | Non-public `int`, 1–100 / 1–1000; current 10 per fixed 600-second window and 20 per UTC day. Window length is SQL, not a separate setting. |
| `options.free_max_preferences`, `catalog.policy_ref` | Public `int`, 0–100, current 3; changing it publishes policy. `ref` fixed/read-only `option_policy_current`. |
| `exports.<type>.enabled`, `.audience` | Public `bool` all true; `enum`: `menu_pdf/menu_card/dish_pack` permit user/admin (current user/admin/admin); `menu_data` permits admin only. Types are flags for future registry, not implemented P5 export jobs. |
| `exports.signed_url_ttl_seconds`, `.retention_days` | Non-public `int`, 60–3600 / 1–90; current 1800 / 14. Signed export delivery/retention jobs still P5. |
| `events.retention_months` | Non-public `int`, 1–120; current 24. Retention execution and consent still pending. |
| `triggers.<id>.enabled`, `.offers` | `bool` all true; `enum_set` values only menu_pass/subscription. IDs `premium_equipment`, `complex_preferences`, `menu_generation_limit` currently subscription-only; `recipe_access`, `pdf_export`, `pdf_limit` both offers. Unified P6 consumers pending. |
| `copy.trigger.<id>.title/description/cta` | `text_i18n`, both en/zh required, ≤4000 chars, placeholders only `price/limit/tier/count/date`. Same six IDs. |
| `copy.pricing.*`, `copy.billing.*`, `copy.export.*` | `text_i18n`, both en/zh, ≤4000 chars; field constraints declare allowed placeholders. Full exact key enumeration is in checked-in seed; remaining P6/P8 cleanup removes stale saved-limit/free-PDF copy. No `copy.paywall.*` family is seeded yet. |

Generic validation rejects wrong JSON type, non-integer numbers, out-of-range numbers, missing language, disallowed or malformed `{placeholder}`, unknown enum values and empty refs. Writes require admin role, reason ≥3 trimmed characters, expected version and a new append-only history entry. Conflict is `PT409` / HTTP 409; explicit reload is required. Rollback creates a new version/history entry; it cannot edit history or roll back audit-only/guided-read-only settings. See [plan §5.2 and §7](eatae-monetization-modernization-plan.md#52-settings-store-and-operations-console-backend).

### 3.6 Social-preview Worker and `menu-og`

`worker/social-preview/src/{index,crawlers,registry,html,dashboard-entry}.ts` is an independently deployed Cloudflare Worker, not app hosting. The registry has one `/menu/:id` UUID route. Recognized crawler GET/HEAD requests fetch **`shared-menu`**, not a legacy RPC or `menu-og`; shared results become OG HTML. Null/404/unshared/missing/invalid IDs, bare `/menu`, unregistered paths and ordinary browsers pass through without URL/query mutation. `x-eatae-spa` is internal loop protection. Do not replace missing menus with a branded crawler 404.

Share dialog and `menu-og` read `sharing.public_base_url`; `shared-menu` returns the same value as `publicBaseUrl`, which the refreshed Worker normalizes with the same helper. Worker `SITE_URL` is fallback only. Source/bundle freshness does **not** prove dashboard deployment. Worker v2 replacement is still owner action; latest live route/version/DNS/account-plan inspection **UNVERIFIED** in this workspace.

## 4. Environments and configuration

### 4.1 Origins and auth

One Lovable Cloud instance currently serves preview and published websites; this is not an isolated Test/Live database. Keep Stripe use test-only until the P8 launch decision.

| Surface | Address / status |
| --- | --- |
| In-editor frame | UUID-shaped `https://<project-uuid>.lovableproject.com`; actual active thread's frame URL **UNVERIFIED** in this audit. |
| Shareable preview | `https://id-preview--4c6bf681-94bf-4916-bd15-f78823fee882.lovable.app`; newer prefix variants may be supplied by Lovable. Preview may require Lovable access; do not copy it as a public Share link. |
| Published app | `https://ibuildeatae.lovable.app` |
| Public domain | `https://eatae.xyz` |
| www | `https://www.eatae.xyz` |
| Local test origin | `http://localhost:8080`; supported CORS, not a production auth-link destination. |

Hosted auth settings were read on 2026-10-25: **Site URL `https://ibuildeatae.lovable.app`**. Allowed redirects include apex/www `/**`, the published app `/**`, `https://preview--ibuildeatae.lovable.app/**`, project-specific `id-preview*--<project-uuid>.lovable.app/**` and nested preview variants, and editor root/thread/`*-s.`/`*-l.` variants. Full exact list is visible at **More → Users → Auth settings → Advanced → Site URL / Redirect URLs**; agents cannot edit this allowlist. Signup requests `signupRedirect(window.location.origin)` → its own origin plus `/`; configured public sharing must not redirect signup away from that origin.

**Known mismatch risk:** auth's allowed editor/nested preview patterns are broader than the current CORS regex: CORS covers root UUID editor frames and single-label Lovable preview hosts, not every thread-suffixed/dotted editor variant. The verified successful root editor origin is covered; those extra variants' request behavior is **UNVERIFIED**. Do not claim complete pattern parity or silently broaden it during documentation work.

### 4.2 Secret names and ownership

“Set” below means present in the live **name-only secret inventory**, not credentials tested. Configuration: user-supplied server secrets live in **Lovable Cloud backend → Secrets**; local benchmark scripts read the same names from a private ignored environment. Never commit `.env`. A Cloudflare account ID is configuration, not a credential, but is stored with secrets here.

| Name | Set? | Configuration owner / purpose |
| --- | --- | --- |
| `BROWSERLESS_API_KEY` | Set | Owner's Browserless account; backend Secrets / private local benchmark environment. |
| `CF_ACCOUNT_ID` | Set | Owner's Cloudflare account identifier; backend Secrets / local benchmark environment. Value omitted. |
| `CF_API_TOKEN` | Set | Owner's dedicated Browser Rendering/Browser Run token; backend Secrets / local benchmark environment. Actual scopes/validity **UNVERIFIED** now; intended Browser Rendering permission only. |
| `CRON_SECRET` | Set | Project operator; backend Secrets and matching scheduler configuration. Scheduler wiring **UNVERIFIED**. |
| `GOOGLE_PLACES_API_KEY` | Set | Owner's Google Cloud project; backend Secrets. Google API activation was previously failing; current activation **UNVERIFIED**. |
| `VITE_GOOGLE_PLACES_API_KEY` | Set | Owner's restricted browser Places key; browser-exposed by design, not a private server key. Actual current client build injection **UNVERIFIED**. |
| `LOVABLE_API_KEY` | Set, managed | Lovable platform; server-only AI gateway. Rotation through platform tool, never document its value. |
| `STRIPE_SECRET_KEY` | Set | Project owner's Stripe account/platform payment integration; previously verified test key. **Current key mode/account validity UNVERIFIED** in this audit; never create sessions to test it before approval. |
| `STRIPE_WEBHOOK_SECRET` | **Not set** | Owner adds test endpoint signing secret after `stripe-webhook` is deployed in P4. Separate live secret only at launch. |
| `RESEND_API_KEY` | **Not set** | Optional owner email provider; referenced by feedback notification code. Delivery without it **UNVERIFIED**. |
| `API2PDF_API_KEY` | **Not set** | Owner only if both preferred renderers fail; not needed now. |
| `GITHUB_API_KEY`, `CLOUDFLARE_API_KEY` | **Not set** in named inventory | App connector-managed names only after linking; no current usable linked connector is verified here. Do not substitute benchmark token for connector access. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Platform-provided; not listed as user secrets | Lovable Cloud runtime injection. Do not ask the owner to obtain a service key. Current runtime injection **UNVERIFIED** by a name-only user-secret read; existing code depends on these names. |
| `SUPABASE_DB_URL`, `SUPABASE_JWKS`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS` | Managed names in platform context; fresh presence **UNVERIFIED** | Lovable Cloud, not user-managed handover credentials. |
| `VITE_SENTRY_DSN` | **UNVERIFIED** | Optional client environment, owner Sentry project; not in backend secret-name list. |

Client managed names `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID` are generated by Lovable; don't edit generated client/environment files. Worker bindings `SITE_URL`, `SUPABASE_FUNCTIONS_URL`, `SUPABASE_ANON_KEY` are provided by `dashboard-entry.ts`/Worker variables; only public configuration belongs in the bundle. Values/keys are deliberately not reproduced here. Optional `BROWSERLESS_BASE_URL` is local non-secret region configuration.

Workspace move: current connection listing shows one **unlinked/inaccessible Cloudflare connection** because the project owner lacks access; no Search Console or GitHub connection is available. Earlier workspace-specific IDs/claims do not apply. GitHub one-off authorization was declined during this audit. Current Cloudflare zone/routes/DNS/Workers plan and Search Console access are **UNVERIFIED**. Do not reopen dismissed connection cards without the owner's request.

### 4.3 User-operated Worker deployment (Quick Edit)

This is an instruction, not work performed in this documentation batch. See also `worker/social-preview/DEPLOY-DASHBOARD.md`.

1. Maintainer generates the **current** import-free bundle with `bun run --cwd worker/social-preview check` and records test output plus source revision. `dist/worker.bundled.js` is ignored/generated, not guaranteed present in a fresh checkout. The previously delivered “v2” asset predates the final shared-base propagation; deploy the latest source-generated bundle, not a stale attachment.
2. Owner opens Cloudflare → Workers & Pages/Compute → `eatae-social-preview` → **Edit code / Quick Edit**. Replace all code with that bundle; **Deploy / Save and deploy**.
3. Check zone `eatae.xyz` and fail-open routes **`eatae.xyz/menu/*`** and **`www.eatae.xyz/menu/*`**. Do not delete/change DNS as a speculative fix. The historical deployment guide requires proxied apex/www CNAMEs to `ibuildeatae.lovable.app` and Lovable's proxy-domain option; **current DNS configuration UNVERIFIED**. Any DNS mutation requires explicit owner confirmation.
4. Ordinary browser requests must remain unchanged; recognized crawler requests for a shared ID return its OG metadata, unshared/missing IDs pass through the origin response, and bare `/menu` remains the normal library. Capture actual headers/status/body on apex and www, and compare unmatched URL/query behavior. Facebook/X debugger completion **UNVERIFIED**; login or cached output is not live Worker proof.
5. Owner moves the rendering account to **Workers Paid before launch** (billable owner action). Do not buy/provision anything from this handover task.

## 5. CI and testing

### 5.1 Three GitHub jobs

Verified config: `.github/workflows/ci.yml`, push main/develop and PR main, `contents: read`, SHA-pinned checkout/setup-bun, frozen Bun lockfile, latest Bun runner. Local docs formatting is additionally necessary: the package format script does **not** include nested `docs/` or `.github/` markdown.

| Job | Actual commands / coverage | Local equivalent |
| --- | --- | --- |
| `quality` — Lint, Type-check, Test & Build | `bun install --frozen-lockfile`; `bun run verify`; `bun run scripts/monetization/checkSeeds.ts`. `verify` = `bun run format:check && bunx eslint src --ext .ts,.tsx --max-warnings 0 && bunx tsc --noEmit && bun run test && bun run build`. Seed parity is a **standard separate step**, not opt-in. | Same commands in an external checkout. Format docs explicitly with `bunx prettier --check docs/*.md .github/pull_request_template.md`. In Lovable agent sandbox do not manually run builds/typechecks; use its automatic build signal and hosted CI. |
| `database-safeguards` — Launch-path database safeguards | Postgres **17.9** disposable service; frozen install; `bun run test:db` with disposable `DATABASE_URL`; migration replay, seed, **44** SQL assertions. | Supply `DATABASE_URL` through a secure local environment pointing to a fresh disposable Postgres, then `bun run test:db`. It destroys/recreates schemas. **Never point at hosted or other valuable data**; hostname guard is not a general safety guarantee. |
| `dependency-audit` — Dependency Audit | Frozen install; `bun audit --audit-level=high`. | Same. Registry failure is unavailable, not a clean audit. |

The 44 database assertions cover signup/lazy missing rows, free/active/canceled/admin limits, service-only denial, no client recipe reads, claim/fail/refund/same-ID retry, input conflicts, duplicate replay, expiry and cross-week refund, explicit weekly rejection, subscriber/free PDF quota, sharing denial/whitelist, cloned private-input isolation and daily cap 20. They replay actual repository SQL over a hosted-role/default-privilege shim and roll back test transactions; **no production grant is widened**. P1's seven validation/conflict/rollback checks and real non-admin deployed-RPC denial remain separately evidenced, not all duplicated in these 44 assertions.

Browser launch-path matrix: `src/__tests__/launchPathMatrix.test.ts` plus related resolver, generation, public-site, origin, auth/location/recovery and export-authorization tests. The matrix is runtime-independent logic coverage, **not** a claim every persona has a current real-browser pass. Opt-in live scripts are `scripts/monetization/{nonAdminRpc,phase2OtherUser,phase3Replay,phase3Safeguards,deployedDefinitions}.ts`; use explicitly selected safe session files/inputs, never secrets in arguments or reports. `phase3Safeguards.ts` is historical/blocked against hosted service-only permissions; disposable replay supersedes it for non-widening proof.

### 5.2 Results and commit reconciliation

- Historical run **21**, [`83cb701`](https://github.com/shiapenn/eatae/actions/runs/40168502677), is recorded in Phase 3 verification as all three jobs passing. Its reported quality result: format/lint/type-check/build/seed pass, **284 passed + 1 expected-failure characterization + 7 skipped = 292 total**; build 3306 modules, 2.00 s. **Fresh GitHub log re-read UNVERIFIED** now; do not attribute this old run to `1ec26c5` or this documentation change. Vitest treats `it.fails` as a successful assertion outcome, not an outstanding red job.
- `1ec26c5` is the current **local main and cached origin/main**. Lovable's hosted build-status read reports latest tip **and preview build** `1ec26c5`, `in_sync=true`, succeeded at 2026-10-25 06:24:45 UTC. This verifies Lovable preview freshness, **not GitHub Actions**.
- Seven commits after `83cb701` are `aafd108`, `83f1b74`, `a97a619`, `5ec3997`, `214f0f5`, `3438a02`, `1ec26c5`. Aggregate changed files are `supabase/functions/menu-og/index.ts`, both monetization seed JSON files, `doc/eatae-phase3-verification.md` and `roadmap.md`. **All these final edits are present in the audited checkout; none were locally unsynced at task start.**
- Current **hosted GitHub main SHA**, Actions results/logs for `1ec26c5`, and this documentation commit/CI are **UNVERIFIED**: private repository public read returned 404, no accessible GitHub connector exists, and authorization was declined. The mounted historical quality log is dated 2026-10-24 and shows 78 tests; it does not establish the user-reported `1ec26c5` run. Never substitute that log.
- Documentation-batch local check results are appended in §9 after running permissible gates. The exact `verify` command remains required in GitHub/external checkout; it is **not run manually in this Lovable sandbox** because it includes forbidden manual build/typecheck invocations. No stage may be reported passed by inference from earlier CI.

### 5.3 Proving a preview is current

1. Record `git rev-parse HEAD` and read `lovable build status --json`; require `in_sync=true`, matching latest/preview SHA, succeeded build. For uncommitted edits inspect automatic build diagnostics, but do not label them committed evidence.
2. For a new product-evidence set, maintain `src/components/BuildStamp.tsx`'s `Eatae · YYYYMMDD-purpose-vN` identifier. Current source stamp is **`Eatae · 20261025-phase3-finish-v4`**. This human stamp alone is not a commit hash and need not change for documentation-only work.
3. Hard-refresh the actual preview and visually confirm the stamp before interacting. Include it and source/build SHA in each sanitized screenshot/capture. Do not intercept modules, reuse stale screenshots, or treat document edits as a new product build.

## 6. Known issues and risks

1. **Old live site against current schema** — confirmed historically against `/assets/index-2SxN_M9q.js` in Phase 3 delta; a new live bundle fetch was deliberately not repeated. Current live bundle identity **UNVERIFIED**. Four compatibility categories:
   - Private owner menu details use the public shared reader, so unshared menus return Not Found.
   - Shared views expect `input_data`/`is_owner` fields removed from the whitelist.
   - Generation/Save/claim/clone perform retired client draft inserts or ownership writes, rather than server auto-save/new-owner cloning; required `user_id`, retired draft constraints and protected writes reject these paths.
   - Recipe/PDF/admin recipe views expect nested `dish.recipe` removed from overview, instead of the authorized content reader.
   Publishing the current client is the owner's compatibility decision, **not** permission to start checkout or launch commercially. Library soft-delete/account screens were not proven incompatible.
2. **Sync gap:** earlier final files were not included in run 21. They now exist at `1ec26c5`; no local gap at audit start. Hosted GitHub sync/CI remains unverified. New handover batch's resulting commit cannot be promised until sync completes.
3. **Lovable sync behavior:** the agent cannot commit/push/switch Git branches or guarantee one push. Platform two-way sync manages commits. Divergence/branch protection may put work on `lovable-sync*`; owner resolves in Git UI/provider before further changes. Git sync on **Lovable Cloud does not deploy functions or apply migrations**; those require explicit chat deployment/migration. Frontend publication is separate. Do not trust older README claims of automatic backend deployment.
4. **Plan stale render-cost line:** [§5.9.3](eatae-monetization-modernization-plan.md#593-renderer) says roughly **$0.001–$0.002 per render**. This is not validated vendor/account cost; selected Cloudflare billing is browser-time/concurrency based. Actual cost, remaining allowance and paid status **UNVERIFIED**. Use the measured observations in Appendix A and re-cost at P5, not this illustrative figure. Benchmark README's “when complete” wording is also historical; choice is already made.
5. **Interim PDFs:** raster client exporter and pre-download quota authorization remain. Failed render/no-quota and same-file/free-redownload rules are **not implemented**; P5 replaces them. Current fixture recipe packs have 4/7/8/11/16 pages for 3/5/6/8/12 dishes; no fallback-font/exact-A4 claim is valid yet.
6. **Payments incomplete:** no webhook, primary automatic subscription sync or Menu Pass checkout/fulfillment. Current resolver correctly downgrades on stored non-active status, but stored Stripe state can still remain stale until browser reconciliation. The expected-failure test characterizes that missing webhook behavior. Account deletion still lacks complete ledger/event anonymization and error handling; do not assume legal deletion requirements are fulfilled.
7. **Legacy copy/columns:** live seeds retain saved-limit/Billing/storage and free-PDF wording for staged migration; P6/P8 must remove/rewrite these. `total_saved_menus`, legacy return contexts and compatibility SQL remain intentionally until cleanup. README uses npm/old tier/export claims and backend deployment claims; it is not authoritative takeover documentation.
8. **Reference/CORS:** original light-account incident's historical logs are unavailable; root editor-origin refusal was reproduced and fixed, but current live response-reference/log matching and additional auth-allowed editor variants remain unverified. Client `C-` references indicate connection failure and have no required server-log counterpart.
9. **Operational gaps:** funnel baseline, edge runtime tier, live scheduler wiring, retention execution, Cloudflare account access/paid plan, optional notification delivery and legal wording/sign-off remain open. Crawler cache/debugger output alone does not prove routing.
10. **Historical proof qualifiers:** earlier Phase 1/2 browser checks substituted current source modules and were labeled accordingly; later stamped unmodified checks supersede preview freshness limitations, not every live safeguard. No new evidence ZIP or broad browser re-test is part of this handover.

## 7. Ordered open items and acceptance tests

### 7.1 Finish Phase 3 — only these three live checks

Publishing is **owner-approved first**; no fresh preview email work or broad sweep. On the published current client, record its revision/stamp. Keep P3 open until all three results are appended as a short delta in `doc/eatae-phase3-verification.md` and this handover.

| Order | Action | Acceptance test |
| --- | --- | --- |
| 1 | Real-inbox confirmation on the site used for signup | Signed-out private window, fresh inbox/account and ≤3 free preferences → Generate → signup. Keep original tab; open actual email link in second tab **in the same private browser context**. It returns to the signup origin, establishes session, resumes generation and opens one saved menu; library has one new menu and one kept quota unit. Record stamp/time/menu result, never email token/link. Owner-reported fresh signup/generate/open already passed; this checks the previously wrong destination and real confirmation return. |
| 2 | Shared link as a second signed-in user, **after owner publishes** | Owner explicitly shares a menu. In a **separate private window/context**, sign in as a genuinely different ordinary account, open copied `https://eatae.xyz/menu/<id>`. Overview visible; raw shared/content responses contain no `input_data`, owner identifiers or recipes; no recipe/export control. Save creates a new owned unshared clone, public-only input defaults, no source purchase. Read back through My Menus. Include current stamp and sanitized request/status/body. Do not treat injected same-owner session or signed-out view as this check. |
| 3 | Live reference-code correlation | A safe, bounded real server-side unavailable response shows recoverable messaging/enabled Retry and a short server `reference`; operator finds **the same value** in hosted structured function logs at recorded time, without raw form/recipes/secrets. Retry succeeds when service recovers. Browser interception or client `C-` network code alone does not pass. Use an approved failure opportunity; do not break live settings/grants to manufacture it. |

Former privileged charged-failure/daily-boundary concerns are covered by the disposable **44-check** proof and historical hosted definition/grant/policy parity; do not reopen them as broad live mutation requirements. Current full parity re-read remains marked unverified if future SQL changes require refreshing that proof.

### 7.2 P4–P8 execution gates

The table below is a concise execution index, not a duplicate specification. Follow linked plan sections for full contracts and matrices. The owner's sequential P3 finish rule overrides the plan's older permission to parallelize P4.

| Phase / entry criteria | Deliverable next | Acceptance / authoritative plan link |
| --- | --- | --- |
| **P4** — P3 accepted, owner permits proceeding; test key mode verified, deploy webhook before owner adds signing secret; no checkout until both are confirmed | Complete existing minimal ledger + event deduplication, Stripe/provider adapter, Menu Pass checkout/return fulfillment, refunds/disputes and fresh subscription synchronization. | Same webhook 3× → one paid ledger row; failed/async/expired payments, signature mismatch and out-of-order events handled; Stripe cancellation/past_due revokes benefits without login; prices/ledger match charged amount, in-flight price preserved. [§5.7](eatae-monetization-modernization-plan.md#57-payments), [§8](eatae-monetization-modernization-plan.md#8-execution-sequence), [§9.2](eatae-monetization-modernization-plan.md#92-test-matrices). |
| **P5** — P1/P2 accepted, owner schedules phase; renderer credentials/edge tier confirmed; preserve before baseline | Server export jobs/registry, swappable Cloudflare primary + Browserless fallback, paced/queued Retry-After/429/timeout resilience, private files/signed URLs/cleanup, post-success idempotent quota, pure templates/vector assets/measured fit, admin migration and device/golden tests. | Owner-approved full multilingual/template goldens; one card + one page/dish without clipping; extractable/subsetted intended fonts, **no WenQuanYiZenHei or any fallback font**, **static intended weights rather than Type 3**, production contrast comparison; explicit **210 × 297 mm / 595.2756 × 841.8898 pt including exact height**, not tolerance-only A4. Card ~<400 KB, 6-dish package ~<1.5 MB targets. Cache hits reauthorize, failed render consumes 0, same unchanged export/week charges once, Menu Pass 0; outbound blocked/escaped HTML; iOS Safari/Android and in-app fallback pass. [§4.8](eatae-monetization-modernization-plan.md#48-export-pdf-product-specification), [§5.9](eatae-monetization-modernization-plan.md#59-unified-export-platform), [§9](eatae-monetization-modernization-plan.md#9-acceptance-criteria-and-test-plan). |
| **P6** — P2/P3/P4/P5 accepted | One paywall + six-trigger registry; configured Menu Pass/pricing/Billing/purchased-menu surfaces, completed primary export journey; retire watermark preview. | Every trigger under both-on/Menu-Pass-only/subscription-only works; premium options never sell Menu Pass as a subscription substitute; invalid both-off remains blocked. [§4.5–4.7](eatae-monetization-modernization-plan.md#45-trigger-map), [§8](eatae-monetization-modernization-plan.md#8-execution-sequence). |
| **P7** — P1/P4/P5/P6 accepted | Complete metadata-driven offers/prices, guided immutable Stripe Price sync, limits/copy preview/health, independent Options toolkit and Purchases/Exports views/runbooks. | Non-builder operator changes a price, limit and en/zh trigger copy, verifies real surfaces/checkout, rolls each back with append-only history; audit-only toggles remain nonrollbackable; stale version/invalid values denied. [§4.9–4.10](eatae-monetization-modernization-plan.md#49-operations-console), [§5.2.5](eatae-monetization-modernization-plan.md#525-price-changes), [§8](eatae-monetization-modernization-plan.md#8-execution-sequence). |
| **P8** — all earlier phases accepted, baseline/tier/config/legal/design/content-cap decisions settled, owner separately authorizes live billing/launch | Remove legacy hardcodes/export/guest/context remnants, complete deletion/anonymization and retention, staged rollout/runbook/monitoring and final subscription regression. | All [§9.1](eatae-monetization-modernization-plan.md#91-acceptance-criteria) criteria pass in test; then separately authorized real low-value live purchase/export/refund with webhook/render/paywall monitoring. No live-key switch before this gate. [§5.13](eatae-monetization-modernization-plan.md#513-dead-code-and-hardcode-removal), [§8](eatae-monetization-modernization-plan.md#8-execution-sequence), [§11](eatae-monetization-modernization-plan.md#11-open-items-and-pre-launch-decisions). |

### 7.3 User-side actions and remaining prerequisites

1. **Publishing decision now:** owner chooses whether to update the old website to the current compatible client. Acceptance: matching published revision plus P3's targeted tests; this is not a commercial-launch or checkout decision.
2. **Deploy Worker v2/latest bundle via Quick Edit:** §4.3; acceptance on apex/www is shared crawler OG and unshared/missing normal-origin passthrough, with ordinary library/detail unchanged.
3. **Workers Paid before launch:** owner approves billable upgrade in Cloudflare; record actual plan and compute/render/concurrency allowances. Historical advertised/free limits and observed single 429 are not account-plan verification.
4. **Stripe test webhook secret after deployed endpoint:** in P4 deploy `stripe-webhook`; owner creates test endpoint/selects required events in Stripe and stores `STRIPE_WEBHOOK_SECRET` in backend Secrets. Acceptance: signed test event, safe replay and both test-key/secret readiness confirmed **before any checkout session**.
5. **Configuration access:** if later work needs current Cloudflare/Search Console/GitHub reads, owner requests access/reconnection; inaccessible Cloudflare connection requires its owner to share **Can use** with project owner. No old workspace IDs may be reused.
6. **Before P8:** capture funnel baseline; confirm export edge-tier limits; settle refund/permanent-access/deletion wording and event privacy/consent; approve designs/goldens/content caps; verify no consumers before removing `payment_contexts`. Acceptance follows [plan §11](eatae-monetization-modernization-plan.md#11-open-items-and-pre-launch-decisions), not invented legal text.

## 8. Decisions made since the plan

Only additions not already in Appendix A; existing vendor choice, caps, retention, no-grace, whitelist and font/A4 requirements are deliberately not repeated as new decisions.

- `12f1da1`: service/model generation failure or expiry refunds the charge's own week and allows same-ID retry; failed refund transport keeps a safe pending claim until expiry.
- `12f1da1` and signup/sign-in readers: provision missing profile/free-plan/usage rows idempotently rather than making light/new accounts unavailable.
- `3799249` / launch-path work: prove privileged safeguards with disposable replay of both migration histories; never widen hosted grants for QA.
- `9d86704` / finish batch: shared links and crawler metadata use public `sharing.public_base_url`; confirmation links instead return to signup's own origin.
- Phase 3 finish: owner action layout is stacked Export/Share and side-by-side ratings; only targeted deltas, no archive rebuild or broad sweep, await publishing.
- This handover: plan and operational handover live together in `docs/`; same-commit updates/checklist are required, and P3 closure explicitly retains the three live checks in §7.1.

## 9. Changelog and verification delta

Commits below are repository milestone evidence, not claims of acceptance or deployment. Dates are repository commit dates; don't use older unrelated “Phase 2” commit subjects from May as this modernization's acceptance evidence.

| Date (UTC) | Commit | Status / architecture / config / test / risk change |
| --- | --- | --- |
| 2026-10-24 | `f699cbb` | Standalone modernization plan and P0 preparation/benchmark fixtures recorded. |
| 2026-10-24 | `4072c6f` | P1 foundations milestone; typed settings/options/events/console groundwork. |
| 2026-10-24 | `3cd4629` | First located plan record of seven P1 safeguards passed; acceptance-message commit not established. |
| 2026-10-25 | `8f318d4` | First explicit P2 owner-acceptance record, ordinary-user confidentiality evidence and clone/public-input safeguards. |
| 2026-10-25 | `126330c` | Latest Worker index milestone; null/private crawler results pass through instead of branded 404. Owner dashboard deployment not proven. |
| 2026-10-25 | `89db29d` | P3 test milestone; not P3 acceptance. Real email confirmation still open. |
| 2026-10-25 | `12f1da1` | Missing-row provisioning and failure/expiry quota refund migration 0017 with retry contract. |
| 2026-10-25 | `3799249` | Disposable database launch-path suite milestone; 44 checks replace blocked privileged live probes without granting permissions. |
| 2026-10-25 | `9d86704` | Public-site helper milestone: configured shared base versus same-origin signup confirmation. |
| 2026-10-25 | `83cb701` | CI-format fix; historical run 21 recorded green. Do not attribute to later commits. |
| 2026-10-25 | `aafd108` → `1ec26c5` | Final menu-og error handling, sharing seeds and verification/roadmap deltas included after run 21; current Lovable preview SHA verified `1ec26c5`, GitHub CI not re-read. |
| 2026-10-25 | **UNVERIFIED resulting documentation commit**; audited base `1ec26c5` | Move only the plan to `docs/`; add this handover, fix old-path references, add same-commit AGENTS rule and PR checkbox. No product, migration, settings or payment mutation; no new evidence archive. GitHub read declined; one commit/push and resulting CI cannot be asserted. Local permitted-gate results recorded below. |

**Documentation-batch checks:** pending permitted local checks at initial write. Full local `verify`, resulting commit and its hosted three-job CI are **UNVERIFIED** for the reasons in §5.2. This line must be finalized before the task report.

**UNVERIFIED index:** exact owner-acceptance hashes P0/P1/P2; current hosted GitHub main/run logs and resulting handover commit/CI/one-push outcome; fresh all-function body/deployed-edge parity; current old-live bundle/extra editor-origin variants/reference-code correlation and real-inbox/second-user published checks; evidence ZIP availability/fresh bucket inventory; Cloudflare deployment/routes/DNS/paid plan/token scopes/account-specific limits/cost and Search Console access; current Stripe key mode, runtime-managed/client environment presence, optional notification/Google activation and scheduler wiring. These are explicit limits, not hidden passing claims.