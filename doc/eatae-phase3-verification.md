# Eatae — Phase 3 verification

**Status: Phase 3 OPEN. Stamped, unmodified-preview checks pass; actual email-confirmation test and two privileged live safeguards remain outstanding.** No publishing, Phase 4 preparation or checkout sessions.

## Blocking regression report (2026-10-25)

Build stamps verified before interaction: `Eatae · 20261025-regression-v1` (first reproduction and real successful generation) and `Eatae · 20261025-regression-v2` (final location/menu/recovery/clone checks). Every included screenshot contains its actual stamp; network records identify the same stamp. No source substitution was used for these checks. Google and public geocoding calls were real; only explicitly named forced-outage requests were intercepted.

| Bug | Reproduction, cause and attribution | Fix and regression |
|---|---|---|
| 1 Location | Real console: `Google Maps JavaScript API error: ApiNotActivatedMapError`. Google disabled the host input on activation failure. `useGooglePlaces.ts` removed/reloaded the SDK whenever fresh callback/array dependencies changed during typing, producing `You have included the Google Maps JavaScript API multiple times on this page`. This predates Phase 3; no location-based route guard was found. The reported Home redirect and `Oops` React exception did **not** reproduce; captured `pageerror` list is empty, so no invented exception stack is claimed. | One page-lifetime SDK promise, stable callbacks, auth-failure event restores editing and bilingual fallback. `googlePlacesRecovery.test.tsx` failed before (script identity replaced), passes after. EN/ZH typing and real geolocation/reverse lookup stay on form with enabled input. External Google activation remains unavailable; fallback works. |
| 2 All menus Not Found | With current stamp, all three library cards opened: `b4f13b0b…`, `0a859e2c…`, `6d118e8a…`; menu-content HTTP 200 and live owner rows exist, status saved, including two unshared menus. Universal 404 did not reproduce. Confirmed defect: MenuView mapped **any** service failure to Not Found, inherited from earlier reader changes, not the Phase 3 status migration. | MenuView now separates 404 from unavailable/503, offers Retry and ignores stale effects. `previewRegressions.test.tsx` owner outage test failed before (no retry), passes after; forced 503 → Retry → live 200 verified. |
| 3 Fresh generation Not Found | Independently generated through signed-out form → auth modal → restored ordinary-account session → animation → live generate-menu HTTP 200 → `/menu/b4f13b0b-c53f-4567-83f4-95e563eef229`. Database saved it with `user_id=259591b2-d13f-4020-8d7b-e89d4668f4da` and the matching request ID. Reported Not Found did not reproduce on stamped source. Found Phase 3 regression: a retained failed request auto-replayed when locale changed. | Index resumes once per mounted ID, preserves ambiguous IDs for explicit Retry, shows a persistent recoverable alert and enabled form. Before test made two requests on locale change; after one. Same rule tested in real browser with forced 503, no pageerror. App error boundary also provides localized Retry. |

Fourth preference: real ordinary free account selected Peanuts, Tree nuts, Soy, then attempted Sesame; **Advanced Dietary Needs** prompt appeared and zero generate-menu requests were sent. Restored four-preference submission is additionally covered by `inputFormPremiumRegression.test.tsx`.

Preview freshness: source writes were missed by Vite's native watcher. Serve-only mtime invalidation plus polling now serve actual source; v2 stamp and all browser checks were verified without module interception. This is local preview configuration, not a published change.

## Remaining safeguards and behavior

- **Duplicates:** prior fresh concurrent claim returned 200/202 and one menu/one unit; retained historical raw captures. New v2 concurrent replay and `phase3Replay.ts` real second-tab/double-return calls return the same menu, one request-linked row and unchanged usage (5). These are replay probes, not a fresh AI run; earlier fresh tests remain separately labeled.
- **Failure quota:** current contract charges one unit once a request is claimed, even if AI fails. Pre-claim auth/options/service rejection consumes nothing; replaying failed IDs consumes nothing extra. `phase3Generation.test.ts` asserts menus 0/quota 1. Live charged-failure test is **BLOCKED**: sandbox database role cannot execute service-only begin/fail RPCs. Opt-in `phase3Safeguards.ts` executes actual deployed functions in rollback-only transactions; its permission-denied output is included, not marked passed. No production grants widened.
- **Stuck requests:** added live setting `generation.request_pending_expiry_minutes=10`, bounds 1–60. Migration 0016 uses it both in cleanup and lazy same-ID replay, retaining tombstones. Live tagged old/recent probes returned 503 generation_abandoned / 202 pending, unchanged quota. Two uncharged probe rows were removed afterward; count is zero. No scheduled cleanup job was found by the privileged read tool; lazy replay no longer depends on it. Charged tombstone expiry remains covered by the blocked privileged runner, not claimed live-passed.
- **Cancel:** stops local polling/navigation, closes the animation and restores the form; clears local pending request. It does not abort server AI or undo claimed quota. If the server already started, success remains saved in My Menus; submitting again is a new request and may consume another unit. This behavior is unchanged and explicitly documented.
- **Unauthenticated generation:** exact no-token, anon-key-only and anon-key-bearer requests each return 401 authentication_required. No recipes or menus created.
- **Live schema/counts after probes:** user_id nullable = NO; 6 saved, 14 soft-deleted menus, five succeeded charged generation requests. Ordinary test account has four saved menus after the new shared clone. See raw database JSON for IDs and timestamps.
- **Clone settings:** daily cap 20, short cap 10 with deployed RPC's 600-second window. Previous real HTTP calls 1–10 succeeded, 11th returned clone_rate_limit; retained raw capture. Current Save/login/clone readback succeeds at `/menu/ebc9741d-7dbc-4527-b6f5-8cd03e646089`, no new generation quota. **Live 20th→21st daily boundary is not re-proven**: rollback runner blocked by service privileges; no fabricated pass. Settings and function are live; daily usage currently 13.
- **Guest reference check:** zero retired generation components/constants/keys; raw command/output included. Anonymous public resolver roles and dining guests are intentional, not guest-generation paths.
- **Owner/shared:** v2 owner Export primary/Share secondary, shared Save only, login→clone owner controls and Share location/date disclosure screenshots are included.

## Owner email-confirmation test

1. Use a signed-out private browser on the preview; confirm the visible v2 stamp.
2. Fill the menu form with no more than three free preferences; click Generate Menu.
3. In the sign-in window, choose Create your account with an email you can receive and accept the terms.
4. Keep the original tab open. Open the actual confirmation-email link in a second tab in the same browser.
5. Confirm generation resumes automatically, then both tabs open the same saved menu; My Menus contains one new menu.
6. Send the stamp, approximate time and result; do not paste the confirmation URL, password or token. If it fails, capture the visible message.

The current ordinary account's five weekly units are already used, so use a genuinely new account for this confirmation test. Actual email delivery/clicking remains owner-run; session restoration is not its substitute.

## Evidence v1

`Eatae-Phase-3-Evidence_v1.zip` contains this report, stamped browser captures, sanitized exact request/response bodies, before/after tests, live schema/settings, anonymous rejections, guest check and clearly labeled historical Phase 3 captures. Phase 2 remains v3. No passwords, tokens, authorization headers or credential-bearing URLs are included. Console captures retain known preview ref warnings and the external Google activation error; they are not mislabeled as uncaught application failures.

Quality: 230 tests passed, one expected Phase 4 webhook failure, seven opt-in skips; formatting/lint/standard seed parity and automatic build OK. Full verify command was not run manually because it invokes a prohibited manual build/typecheck; its constituent permitted gates and automatic build were checked.

## Historical verification (before this regression request)

- Migration 0014 exists in the live schema: owner-required menus, saved default, retired-draft constraint, generation_requests owner-only SELECT, service-only writes/claim/finish/fail functions.
- Atomic claim performs global authenticated rate limiting and weekly quota consumption only for a new `(user_id, request_id)`. Duplicate/pending/rejected/failed IDs cannot consume again. Failures never become false quota paywalls.
- Concurrent live generation: HTTP 200/202 followed by 200 with the same menu. One saved menu, one quota unit. Live second-tab/double-return replays return the same menu and keep usage at 1.
- Fresh two-tab current-source localStorage resume: both tabs land on the same saved menu; usage changes 1→2, one request-linked menu. Generation provenance records actual model, settings/policy versions and latency; immutable menu stamp reads that request in the persistence transaction.
- Anonymous generate-menu HTTP 401 authentication_required.
- Live clone calls 1–10 succeed, call 11 rejects clone_rate_limit; settings read back 10 per 600 seconds and 20/day. Clone calls do not increase weekly generation usage.
- Current-source owner page displays location and dining date before Share, primary Export PDF and secondary Share, no Save/Regenerate. Share discloses public location/date. Shared page has overview and Save only, no recipe/export controls.
- Shared Save opens sign-in; establishing the real selected session in another tab creates an owned clone, reads it through the UI and shows owner Export/Share. Fixed auth-close race that briefly discarded pending Save before parent session hydration; repeat run has no runtime errors.
- Confirmation-session return: establishing the selected real session in a second tab resumes both original and return tab to one newly saved menu. **This is session-broadcast verification, not delivery or clicking of an actual confirmation email.**
- Guest generation controls, components, GUEST_LIMITS, usage storage, pending-save storage and guest translation keys removed. Anonymous resolver/admin categories are intentional public-read/denial states, not guest generation paths. Legacy cleanup-draft-menus endpoint name is retained for schedule compatibility; it now terminalizes abandoned generation requests and cleans expired payment contexts, not drafts. Durable tombstones are not deleted.

## Historical evidence and limits (superseded preview limitation)

Sanitized exact response JSON and screenshots are retained under `doc/evidence/phase3/`. They contain no authorization/session values. The ordinary Playwright run exercised deployed generation and clone services. For the new page UI, localhost was persistently serving pre-edit transformed modules despite successful automatic preview builds and fresh reads. Those UI checks substituted TypeScript-transpiled **current source modules only**, leaving all service requests unmocked. This is explicitly not an unmodified preview end-to-end pass.

The cross-tab tests establish the requesting user's managed real session using the available secure session injection. No passwords, signup account or confirmation email link were available; actual signup and email-link completion are not marked passed. Phase 3 remains open until that flow and the unmodified updated preview can be exercised.

## Historical quality gates

Final suite: 226 tests passed, one expected Phase 4 webhook failure and six opt-in live skips. Format, lint, standard seed parity and automatic preview build passed. The retired-draft resolver case was removed with the retired draft contract; the final resolver suite has 97 tests. Repeatable deployed replay captures use `scripts/monetization/phase3Replay.ts` and refuse new request IDs.

## Follow-ups completed

Phase 2 verification and archive README corrected at **v3**, original raw captures byte-identical. Cloudflare primary/Browserless fallback and Phase 5 intended static fonts/no fallback/exact A4 criteria recorded in the decision log; no renderer typography was changed. Worker v2 deployment and unshared crawler test are owner-managed. Existing Stripe key is test; webhook secret is absent, and no checkout sessions were created.
## Launch-path investigation — build `Eatae · 20261025-launch-path-v3`

**Report:** a second, lightly used account saw "Menu temporarily unavailable" when creating or opening menus (about 04:20–04:40 UTC, 2026-10-25). Hosted logs for that window hold no request entries, so the original response cannot be recovered.

**Root cause (reproduced in a real browser):** the in-editor preview runs at `https://<project-uuid>.lovableproject.com`. The shared origin allowlist accepted only `*.lovable.app`, so the menu, share and export services answered with the wrong origin. The browser blocked the response, and the page showed "temporarily unavailable". Menu creation still worked because the generator uses a permissive origin policy, which matches the report: create succeeds, open fails. An unlisted origin reproduces the exact screen, and the editor origin now loads the menu. Phase 3 did not introduce this; the allowlist predates it.

**Missing rows:** live data showed one account without a usage row; it was not the cause. All accounts now get free defaults on signup, on sign-in and inside generation claims; existing gaps were backfilled.

**Changes**
- The origin allowlist accepts UUID-shaped `lovableproject.com` editor hosts and logs refused origins. Look-alike hosts are still rejected (tested).
- Service failures return a reference that is logged under the same ID. Pages separate Not Found, Limit reached, Too many requests and Temporarily unavailable (with reference, or a `C-` reference for connection failures).
- A model or service generation failure refunds its unit (only from the week it was charged), and the same request ID retries. Expired claims refund too. Only saved menus keep quota.

**Evidence**
- `src/__tests__/launchPathMatrix.test.ts`: 47 checks across 6 personas × generate, open, anonymous and other-user shared link, unshared, export and outage, plus failure-state and origin tests.
- `scripts/db-tests/` (`bun run test:db`, CI job "Launch-path database safeguards"): replays all 62 migrations into a disposable Postgres. Replayed functions (40), table grants (19), function grants (43) and policies (44) were verified identical to hosted. 44 checks run: missing rows, limits per persona, refund and same-ID retry, expiry, cross-week refund, weekly limit, anonymous rejection, share, clone privacy and daily cap, export quota, and service-only grants.
- Browser on the editor origin, with the test account's plan and usage rows deleted first: rows recreated (204), generate 200, open 200 (free owner teaser), listed in My Menus, export showed the plan prompt (403 restricted, not an error), share 200, anonymous shared link 200 with overview only. Before sharing, the link returned 404 Not Found.

**Not verified:** a genuinely new email signup (needs email confirmation by the owner); the shared link as a second signed-in user in the browser (covered by the automated suites); a server-side reference appearing in hosted logs for a live 503.

## Fixed-finish delta — 2026-10-25

- **Owner acceptance:** genuinely new signup → generation → menu opening now passes, reported by the owner. Phase 3 remains open only for the owner's published-site email-link check and publishing decision; no new preview confirmation test requested.
- **Stamp/layout:** `Eatae · 20261025-phase3-finish-v4`. Restored the vertical/full-width action pattern and horizontal rating row from `fab30ff:src/components/menu-output/MenuActionsBar.tsx`, keeping the current owner actions (primary Export PDF, secondary Share; no Save/Regenerate). One real owner detail checked at 1280×1000 and 390×844: stacked buttons, side-by-side ratings, no horizontal overflow, zero uncaught errors. Two stamped screenshots attached separately; no evidence archive rebuilt.
- **Real CI:** GitHub run [21](https://github.com/shiapenn/eatae/actions/runs/40168502677), commit `83cb701`, succeeds in all three jobs. Its actual quality log confirms format PASS, ESLint PASS (zero-warning gate), type-check PASS, **284 passed / 1 expected failure / 7 skipped (292 total)**, build PASS (3306 modules; 2.00 seconds), and seed parity PASS. Subsequent final edge/document changes use the same local passing test suite and automatic preview build; do not mislabel this run as a later commit.
- **Confirmation redirect:** signup already used the current origin; it now explicitly requests `${window.location.origin}/`, including the slash so the hosted `/**` entries match the root. Hosted Site URL is `https://ibuildeatae.lovable.app`. Allowed redirects already cover apex, www, published address, preview `.lovable.app` variants and editor `.lovableproject.com` variants. These live at **More → Users → Auth settings → Advanced → Site URL / Redirect URLs**; no hosted setting changed. The earlier email's actual redirect/template was not captured, so its historical cause is not claimed proven.
- **Public sharing:** added public setting `sharing.public_base_url=https://eatae.xyz` (existing settings/permissions unchanged). Share reads it, menu-og reads it, and the refreshed Worker consumes it from shared-menu's `publicBaseUrl`; all use `_shared/public-site.ts`. Current-origin fallback applies only to absent/invalid configuration. Worker bundle rebuilt; no Cloudflare deployment performed, and the existing deployed Worker still has the same `https://eatae.xyz` base. Runtime setting propagation requires that refreshed bundle when the owner next replaces it.
- **Origins:** all 14 edge entrypoints now import `_shared/cors.ts`; the list is not duplicated. It covers preview, editor, published, apex, www and local development. Updated six affected functions were deployed without publishing the website or touching payment behavior.
- **Old live incompatibilities confirmed from `/assets/index-2SxN_M9q.js`:** private owner detail incorrectly calls public shared-menu and gets 404 for unshared menus; shared views expect `input_data`/`is_owner`, intentionally omitted now; generation still tries a client-side `draft` insert (retired status, required owner, protected writes) instead of using server auto-save ID; Save/claim/clone still tries client insert/owner update; full recipe/PDF/admin recipe views expect nested `dish.recipe` removed from overview rather than menu-content's fresh entitlement result. Library listing/soft delete and ordinary account pages are not established incompatible by this comparison. Guest generation is now correctly rejected server-side.
- **Scope:** no broad browser sweep, new archive, Phase 4 work, checkout session, or live-site publication. Await the owner's publishing decision and one published-site email confirmation test.
