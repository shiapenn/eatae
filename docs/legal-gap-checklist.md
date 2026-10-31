# Feedback for Legal — October 30 revisions

Read-only evidence checked October 31, 2026 UTC. **PASS** means the stated narrow claim is supported; **FAIL** means a specific product mismatch; **QUESTION** needs a Legal/operational decision. No wording was corrected beyond approved Markdown structure/editor-note removal. Live menus, purchases, settings and jobs were not changed. Exact same-date Cookie/AI excerpts are in [comparison](legal-drafts/cookie-ai-comparison.md).

## Authoritative live values

Read `public.app_settings` through the read-only query tool, not a service-reader RPC:

| Setting | Actual value |
| --- | --- |
| `offers.menu_pass.enabled` / `offers.subscription.enabled` | `true` / `true` |
| `offers.menu_pass.price_cents` / currency | `299` / `USD` ($2.99) |
| `offers.menu_pass.display_name` | EN `À la Carte`; ZH `单份菜单通行证` |
| Home Chef monthly / annual | `799` / `7900` cents ($7.99 / $79) |
| Pro Host monthly / annual | `1699` / `16900` cents ($16.99 / $169) |
| Free weekly menus / PDFs | `5` / `0` |
| Home Chef weekly menus / PDFs | `20` / `10` |
| Pro Host weekly menus / PDFs | `50` / `20` |
| Saved-menu limit, all tiers | `-1` (unlimited), confirmed in live `get_tier_limits` definition |
| `exports.retention_days` | `14` |
| `exports.signed_url_ttl_seconds` | `1800` (30 minutes) |
| Scheduled `cron.job` rows | `0` |

Live purchase constraints: `menu_id` references saved menus **ON DELETE SET NULL**; no `user_id` FK. Live `shorten_deleted_menu_retention` agrees with repository SQL: refunded/disputed status sets `purge_at=LEAST(purge_at, deleted_at + interval '7 days')` when no other paid purchase survives.

## (A) Decisions Legal must make

| Item | Status | Evidence | Suggested question |
| --- | --- | --- | --- |
| a — Menu Pass refund eligibility / circular policy | QUESTION | Terms5.6 points to Refund; Refund1/4 offer a **30-day guarantee only for new subscriptions** and never name Menu Pass. Refund5 still excludes “One-time purchases (e.g., additional PDF exports, credit top-ups)”. Only purchasable items are Menu Pass plus Home Chef/Pro Host monthly/annual (`create-checkout/index.ts:62–82,109–130,232–237`, settings above); no PDF add-on/top-up product branch or settings. | What explicit Menu Pass eligibility, exceptions and process should replace the circular reference/non-refundable blanket? |
| a — Who refunds / refund events | QUESTION | No callable admin refund UI/handler found. `stripe-adapter.ts:239–247` has an unused refund adapter; customer requests email support, operator must act in Stripe's dashboard today. `charge.refunded` and `charge.dispute.created` normalize at adapter152–155, fulfillment295–357 sets refunded/disputed; it does not adjudicate legal eligibility. | Confirm operator ownership, full/partial refunds, chargebacks, and whether an admin tool is needed. Partial charge refunds currently revoke the Menu Pass too. |
| d — Billing retention / deleted-user linkage | QUESTION | `delete-account/index.ts:131–202` best-effort removes exports/menus but does not modify `menu_purchases`; live FK nulls `menu_id`, snapshot stays; plain UUID **user_id stays linked to the deleted account identifier**, payment/session references stay. No billing-record retention setting or purge timer found; `events.retention_months=24` concerns events, not receipts. | Specify legal billing retention duration, lawful basis, deleted-user UUID treatment and receipt access after account deletion. |
| n — Refund response versus processing windows | QUESTION | Refund4 **5–7 business days** to process requests; Refund10 response **48 business hours**; Refund7 billing errors **60 days**; Refund1 initial subscription guarantee **30 days**. No app deadline/refund automation implements these. | Are response/processing separate promises? Define “business hours”, timing origin, timezone and billing-error exceptions. |
| o — 30-day governing-law change notice | QUESTION | Terms11.2 promises email **and** in-app notification **30 days** before change; Privacy11 also promises notice. Registry/selector is publication only. No bulk legal email, notification inbox, acceptance ledger or notice scheduler found. Feedback Resend code is commented out (`submit-feedback/index.ts:53–91`). | Approve an operational notice process or amend the promise in a new revision. |

## (B) Wording that contradicts the product

| Item | Status | Evidence | Suggested question |
| --- | --- | --- | --- |
| e — Data recipients | FAIL | Privacy5 now lists Google auth/Gemini/Maps, Stripe, Cloudflare/Browserless, hosting/database via Lovable Cloud. Terms8 lists Google and Stripe only. Additional code recipients: **OpenStreetMap Nominatim** (location text/coordinates, `useGeolocation.ts:66`, `locationCurrency.ts:187`); **ip-api.com** (feedback IP over HTTP, `submit-feedback/index.ts:22`); **restcountries.com** (country lookup, locationCurrency254/294); **Google Fonts** (browser IP and subset characters, `src/index.css:1`, export/fonts90). **Sentry** error/performance reporting is conditional on production DSN (`main.tsx:17–27`, sample rate0.1, strips email/username/IP fields); no observed activation is not proof disabled globally. **Resend** feedback email is commented out, auth email delivery provider unspecified/unverified. **Google Analytics** loader absent and no observed requests. Gemini2.5Flash via Lovable AI gateway receives generation inputs; renderers receive sanitized menu/recipe HTML with embedded fonts. Contracts/regions are not proven by code. | Confirm recipient/subprocessor list, data categories, regions, confidentiality and monitoring/email disclosures; add Nominatim/ip-api and applicable Fonts/Sentry. |
| f — Cookies / analytics / preference center | FAIL | Fresh live legal visits at both sizes set hosting cookies **`__cf_bm`, `__dpl`**, localStorage **`siteLang`**, no sessionStorage keys; observed external requests only **fonts.googleapis.com/fonts.gstatic.com**. No GA requests. Names only in `doc/evidence/legal-language/revision-browser-results.json`; authenticated/other-flow storage not exhaustively observed. Code also stores `eatae_dietary_prefs`, `eatae_generation_request_v1`, `eatae_shared_save_v1`; session keys `eatae-location-asked`, `stripe_portal_active` in applicable flows. Auth token uses an `sb-<project>-auth-token` localStorage key; values never recorded. No GA initialization, feedback cookies, fingerprinting or working Cookie Preference Center found. Center is genuinely **not implemented**, wording says “coming soon”. | Distinguish actual cookies/local/session storage; define optional monitoring consent and a real preference-center plan. |
| i — Account “at any time” / immediate removal | FAIL | Terms3 says any time. `delete-account/index.ts:87–109` blocks active paid subscriptions and canceled subscriptions before paid term ends. Once eligible, removes menu rows and requests export cleanup; cleanup failure continues (131–153). Menu/other delete errors are logged; auth deletion failure returns500. Not atomic, not unconditional success. | Explain current paid-account deletion restriction and partial failure recovery, or require product change separately. |
| k — Export files “expire14 days” | FAIL | Live setting **14** but `export-menu/index.ts:225–243` stores private objects and signs URLs for **1800 seconds**. `menu-export-cleanup.ts:72–85` selects **orphans only**, not age >14 days; zero cron jobs. Thus **14-day file removal is not enforced today**, even merely scheduling the current orphan worker would not enforce it. | Amend wording or separately authorize an age-based cleanup implementation and scheduling; distinguish signed-link expiry. |
| q — Unlimited paid menu generations | FAIL | Terms5.2 says unlimited; live Home Chef **20/week**, Pro Host **50/week**. Paid PDF limits **10/20 per week**; resolver88–115 grants recipes/PDF via paid purchase **or eligible subscription**, while Terms2/10 can imply Menu Pass is required. | Align tier quotas and subscription alternative access, without claiming only Menu Pass unlocks recipes/PDF. |
| q — Autosave / unsaved / location / lower storage tiers | FAIL | Terms2/Privacy4 describe optional saving; generation persistence is automatic for signed-in success (`generate-menu/index.ts`, request persistence). Generated menus store private input location/account ID; no normal unsaved successful menu or 30-day inactivity deletion of all local state. Privacy3 temporary location and Privacy6 lower-storage downgrade examples conflict with persisted inputs and **unlimited saved menus in every tier**. | Describe actual autosave, location retention, resume/session state and remove unsupported storage-downgrade claims in a future revision. |
| q — Exact deletion day and renewal notice | QUESTION | Purge eligibility is7/30 days; **zero cron jobs**, so exact-day physical removal is not promised by execution evidence. Stripe renewal-email/portal configuration not verified; no app renewal email sender. | Separate eligibility from physical deletion schedule; confirm Stripe renewal notifications and plan-change/proration behavior. |

## (C) Translation or formatting issues

| Item | Status | Evidence | Suggested question |
| --- | --- | --- | --- |
| m — Chinese terminology | QUESTION | New Terms uses **专业主理人**, archived Privacy r1 uses **专业主厨**, current billing UI translations use **专业大厨**, some UI uses 家庭小厨 versus legal 家庭厨师. Menu Pass setting **单份菜单通行证**, UI also 菜单通行证/单次菜单通行证, legal 菜单通行证; English offer label À la Carte. Privacy10 mixes 您 with **你** (“您的数据可能在你居住国…”). | Approve a terminology/person-address glossary for a future revision; no wording changed here. |
| Refund6 order | QUESTION | EN order: access → no-refund remainder → Free limits; ZH: access → Free limits → no-refund remainder. Same three items/count, preserved. | Should Legal provide an order-aligned future revision? |
| Refund5 editor note | PASS | Excluded from published Chinese r1 only, recorded in changelog, unchanged in uploaded draft. Exact note: `*(注：根据最新版本，关于“菜单通行证”的不可退款限制已被移除，以匹配第 5.6 节中的退款与争议处理逻辑)*` | Note removed as instructed; does Legal intend an explicit operative Menu Pass refund clause? |
| Same-date Cookie/AI Chinese changes | QUESTION | Cookie EN sections8/8, AI EN7/7 match; uppercase title differs. ZH Cookie **all §§1–8**, AI **all §§1–7** differ in wording/headings; document titles add English parentheticals. Detailed old/new excerpts in comparison file. Existing February versions are untouched and no new version is published for them. | Supply new effective dates for revised Chinese Cookie/AI (and aligned EN as approved). |
| New October structures | PASS | Number/title positions incl.Terms5.1–5.6,11.1–11.2 agree; exact lists per numbered section/subsection. Privacy1 **11/11**,2 **8/8**,4 **4/4**,5 **7/7**,6 **11/11**. Terms13/Privacy12/Refund10 contact lines normalized to bullets; Refund4 numbered; Cookie8 comparison-only. No `•` or retired contact target in new published entries. | Confirm presentation-only normalization record; no clauses reordered or translated. |
| Privacy Chinese approval | PASS | Corrected complete supplied Chinese used in r2, strict parity enabled, no pending-review marker. r1 and its pending metadata remain immutable, superseded/selectable. | Confirm supplied r2 is the approved replacement; archive is not silently rewritten. |

## (D) Items verified correct

| Item | Status | Evidence | Suggested question |
| --- | --- | --- | --- |
| b — Terms5.6 visible subheading | PASS | Supplied bold line is semantic h3 above its list in both languages; desktop/mobile visible checks/screenshot evidence recorded after publication. | None. |
| c — Terms5.5 one-time charge authorization | PASS | Both supplied languages explicitly authorize recurring subscription charges **or one-time Menu Pass charges**; checkout has separate payment/subscription modes. | None. |
| g — Menu Pass price | PASS | Terms5.6 **$2.99**; live `offers.menu_pass.price_cents=299`, currencyUSD, enabledtrue. | Keep dated legal price synchronized when operator changes price. |
| h — Refund6 Free limits | PASS | **5 generations/week**, unlimited saves (`-1`), **0 PDF exports/week** match live values/function. | None. |
| j — Refund/dispute deleted-menu retention | PASS | Live invoker trigger matches `0020_phase10_pending_expiry_and_refund_retention.sql:21–38`; original deletion+7 days, never extends earlier deadline, another paid purchase preserves30 days. `scripts/db-tests/payment-retention.sql:22–36` tests both events/replay/earlier deadline/second paid purchase. Resolver grants only paid Menu Pass; qualifying subscription remains an independent access route. | Distinguish entitlement revocation from physical purge timing. |
| l — Public URL off after deletion | PASS | Lifecycle trigger `0019_phase9_saved_menu_lifecycle.sql:15–27` sets `is_shared=false`; resolver60–74 denies deleted menus, public readers saved-only. Explicit share RPC owner-authorized. Downloaded copies/caches are not remotely erased. | None for application URL; do not imply deletion of third-party copies. |
| p — Undeleted Menu Pass non-expiry | PASS | Resolver88–97 checks paid status/owner/menu and no purchase expiry. Deleted menus deny content even if paid; optional owner restore within30 days. Account deletion removes menus, nulls purchase menu links and removes login identity, so retained receipts do not grant content. Wording is in **Terms5.6**, not Terms6. | Clarify non-expiry is subject to deletion/refund/dispute; no contradiction for undeleted paid menus. |
| Earlier typo/outdated clauses | PASS | Corrected October Terms7 says **EATAE**, not WHATET; Terms10 no longer promises features only in future; new Terms2 adds Menu Pass/Purchased Menus; Refund6 updated. Historical wording remains as originally dated. | None; other contradictions above remain. |

## Operational limitations

The original earlier complete Chinese upload was not preserved in the repository and is no longer available in the upload mount. A clearly labeled **published Privacy r1 snapshot** was saved as `.superseded.md`; it is not an original-file facsimile. Both current uploads are byte-identical copies. No migration, function deployment, live record mutation, checkout, schedule, wipe or Stage6–9 execution was needed. Stage7 plan retains all four accounts, clears **account-specific** sandbox identifiers, preserves billing settings for separately gated Stage8 replacement. Main synchronization/hosted CI are reported separately and never inferred from local tests.