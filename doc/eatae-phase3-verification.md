# Eatae — Phase 3 verification

**Status: implementation deployed; exit remains open for an actual signup/email-confirmation-link flow and an unmodified preview check.** No Phase 4 checkout sessions were created.

## Verified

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

## Evidence and limits

Sanitized exact response JSON and screenshots are retained under `doc/evidence/phase3/`. They contain no authorization/session values. The ordinary Playwright run exercised deployed generation and clone services. For the new page UI, localhost was persistently serving pre-edit transformed modules despite successful automatic preview builds and fresh reads. Those UI checks substituted TypeScript-transpiled **current source modules only**, leaving all service requests unmocked. This is explicitly not an unmodified preview end-to-end pass.

The cross-tab tests establish the requesting user's managed real session using the available secure session injection. No passwords, signup account or confirmation email link were available; actual signup and email-link completion are not marked passed. Phase 3 remains open until that flow and the unmodified updated preview can be exercised.

## Quality gates

Final suite: 226 tests passed, one expected Phase 4 webhook failure and six opt-in live skips. Format, lint, standard seed parity and automatic preview build passed. The retired-draft resolver case was removed with the retired draft contract; the final resolver suite has 97 tests. Repeatable deployed replay captures use `scripts/monetization/phase3Replay.ts` and refuse new request IDs.

## Follow-ups completed

Phase 2 verification and archive README corrected at **v3**, original raw captures byte-identical. Cloudflare primary/Browserless fallback and Phase 5 intended static fonts/no fallback/exact A4 criteria recorded in the decision log; no renderer typography was changed. Worker v2 deployment and unshared crawler test are owner-managed. Existing Stripe key is test; webhook secret is absent, and no checkout sessions were created.