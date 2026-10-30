# Legal versions, language switching and gated prework — 2026-10-30

## Investigation before edits

Baseline owner-accepted main `dca8c07`; local Git confirms that hash existed at task start. Public browser reproduced EN → ZH → EN: `html.lang=en`, legal title English but back link and appended retention still Chinese. Legal email addresses were plain text in both languages (no mailto href); Support link already used correct mailto. Five version lists used first entry as latest plus hard-coded English labels. Latest: Terms/Privacy/Refund January 16; Cookie/AI February 12. Separate EN/ZH objects held old body text; the temporary paragraphs lived only in `LegalPage.tsx` and locale JSON, not in historical legal bodies.

Original evidence: `LanguageContext.tsx` baseline lines 115–120 skips English reload after lines 124–128 overwrite translations with zh; lines 156–159 then return stale translations. `LegalPage.tsx` baseline 211–222 appended unversioned content only on latest Terms/Privacy/Refund. Two real-provider automated tests failed with expected `Back to Eatae`, received `返回 Eatae`. Original legal sources match `8d77009^` byte-for-byte; deleting the appended rendering restores exact pre-temporary body values.

## Implementation

- Immutable per-document/per-language dated JSON files; registry sorts effective dates, derives localized Latest, preserves URL version selection and signup modal source parity. Existing ten bilingual historical versions archived as 20 files; only October Privacy EN/ZH added (22 files total). Archived legacy TS wording left intact for independent comparison.
- English Privacy matches the uploaded October Privacy Markdown byte-for-byte. Stored wording/date values are never rewritten; shared renderer changes mailto href targets only. `src/config/contact.ts` is the one shared contact setting (no live settings migration).
- Terms/Refund retain January 16 as **actual existing latest**, Cookie/AI February 12, Privacy October 30. No October versions created for Terms/Cookie/AI/Refund and no relabeling January content as February. Full February comparison and Chinese missing-section list: [source comparison](source-comparison.md), [versioning guide](../../../docs/legal-versioning.md).
- Chinese uses existing version plus four supplied retention paragraphs verbatim; changelog says “translation pending legal review”; sections **1,2,4,6,8** lack approved Chinese for changed English. Others reuse existing Chinese, no new approval implied.
- Duplicate date/missing latest guards; SHA-256 file locks and prior-base CI comparison reject old content/hash edits, removal or unregistered files. CI fetches history; no fourth Actions job added.
- Provider dynamically loads both languages, commits locale+bundle together, caches/deduplicates pending loads, cancels stale effects, persists choice on click. Static English runtime import removed; type import is type-only. Late zh load cannot overwrite newer English request.

## Read-only current inventory (07:50–07:52 UTC)

```text
Stage 6 expired soft-deleted menus eligible for purge: 0
Stage 6 pending purchases older than 48 hours (bounded expiry batch): 0
Scheduled cron jobs: 0

Stage 7 auth.users: 4
saved_menus: 33
menu_recipes: 136
menu_purchases: 7
usage_counters: 5
rate_limit_windows: 23
generation_requests: 19
profiles: 4
subscriptions: 7
payment_contexts: 0
feedback: 2
menu_feedback: 1
menu_events: 17
waitlist_signups: 0
storage.objects: 33 (menu-exports 31, avatars 2)

Auth users:
info@eatae.xyz — admin, KEEP
info.shiapenn@gmail.com — no admin role, KEEP
kr.shiapenn@gmail.com — no admin role, KEEP
valtteripenn@gmail.com — no admin role, future removal only if authorized
```

The two cleanup SQL functions are mutating and have **no dry-run API**. Inspected definitions/ACLs and exact SELECT predicates instead; no function invocation. Default export cleanup POST `{}` attempted with no usable service credential; gateway 401 Invalid JWT. Missing **service Bearer credential and CRON_SECRET**. No candidate count is claimed. No Storage changes. Plans only: [Stage6 Vault/cron](../../../docs/phase10-stage6-cron-plan.md), [Stage7 SQL/Storage wipe](../../../docs/phase10-stage7-wipe-plan.md). Three identities retained; all their menus/purchases are in future wipe scope. Config/billing keys/audit/catalog/legal sources stay untouched. No execution authorized.

## Tests and verification

- **467 unit passed, 7 opt-in skipped**; 14 real page/provider cases cover both round trips + remount on Terms/Privacy/Refund/Pricing/Billing/Purchased Menus/library. Real footer uses deterministic test controls only in jsdom; actual browser checks use real dropdowns and live signed-in pages, never mocked browser data.
- Browser-only suite **1/1**; format, zero-warning lint, legal hashes, seed parity, 22 active migration names and runtime Stripe-ID guard pass; high dependency audit passes. Automatic preview build checked before publication; no manual build/typecheck.
- Live local browser at **1440×900 and 375×667**: 18 route/viewport cases, both round trips, reload persists zh, selectors Latest correct and old versions selectable, temporary heading absent, Privacy retention EN/ZH present, mailto links correct, no overflow/page errors. Auth restored from injected session only, no mint. Existing menus/purchases not changed.
- No database migration or function deployment required; **22 applied migration journal entries remain**, last `0021_phase10_settings_only_stripe_billing`; preceding `0020_phase10_pending_expiry_and_refund_retention`. Functions unchanged, frontend only publication authorized once.
- GitHub Actions API **404**, authenticated token unavailable. Cannot independently read three new job results or assert main push. Commits sync through Lovable; resulting main/handover commit **UNVERIFIED** pending platform synchronization. Owner-provided dca8c07 green accepted.

## Owner issues (not fixed)

Terms §7 **WHATET** in uploaded files (historical app EATAE); §10 future premium promise despite available features. Refund §5 one-time non-refundable conflicts with Menu Pass refund flow; §6 10 saved/2 PDFs differs from authoritative Free `weekly_menus=5`, `weekly_pdfs=0`, `saved_menu_limit=-1` unlimited; stale display settings also mention 10/2 and were not changed. Questions and Chinese approval gaps are in the versioning guide. No legal wording corrections were made.

Single publication requested at approximately 08:07 UTC. First check served old content during propagation; fresh real-browser rerun passed on **https://eatae.xyz**, all **18 route/viewport cases**, both language round trips, chosen-language reload persistence, all five selectors/archives, October Privacy EN/ZH retention, correct mailto links, no page errors or overflow. **50 published screenshots** and published-browser-results.json captured; requested screenshot ZIP attached separately. Build Stamp **Eatae · 20261030-phase10-v1** remains visible. No second publication or product edits after publication. Read-only postcheck: 33 menus/7 purchases/33 objects/0 jobs unchanged. Source snapshot **109ee77be52ed1011e9c94c86ed2dbe7bce6c04f**; final documentation/main/Actions commit remains UNVERIFIED until sync; GitHub API404. No Stages 6–9 executed.
