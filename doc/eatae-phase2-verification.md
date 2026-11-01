# Eatae — Phase 2 verification

**Status: Phase 2 accepted by the product owner. On acceptance review, the other-user captures were re-run fresh with the signed-in ordinary account (2026-10-25) and are included in evidence version 3.**

The selected ordinary-user account is signed in. Its real identity was verified against auth, confirmed different from the menu owner and confirmed non-admin before any checks. All shared-link, `menu-content`, admin-reader and direct REST recipe-read captures were re-run against the live deployment with this session and passed; no different account was substituted and no roles or subscriptions were changed.

Two acceptance checks were added:

1. **No non-owner path returns `input_data`.** Every non-owner capture (other-user and anonymous shared-menu/menu-content, both `menu-og` previews) was scanned and contains no `input_data`. The clone RPC response returns the clone's own safe input to the clone owner — an owner path — and contains only public whitelist fields.
2. **Clones are built from the public whitelist only.** Migration 0013 constructs the clone input from public columns (location, date, diners, currency, language) with neutral defaults (budget 0, empty devices, empty special ingredient). Verified live: the source owner's input held budget 100 plus private fields (allergens, atmosphere, restrictions, cooking methods, custom preferences); the clone holds budget 0 and none of the private fields.

## Phase 1 follow-ups

**Deployed RPC safeguard: PASS through a real ordinary-user session.** `nonAdminRpc.ts` successfully exercised the actual deployed `update_setting`, `rollback_setting`, `update_option` and `rollback_option_policy`: each returned SQLSTATE 42501 / `admin_required`. Separate raw HTTP captures show HTTP 403 for all four, without writes. Earlier deployed-body parity also passed: all four bodies match the repository, SECURITY DEFINER and fixed public search path. Authenticated EXECUTE is intentionally allowed; the internal administrator guard decides writes.

Repeatable checks remain in `scripts/monetization/deployedDefinitions.ts` and `scripts/monetization/nonAdminRpc.ts`. The real-user script first verifies the token with auth and refuses an administrator session.

**Standard CI seed parity: PASS.** `.github/workflows/ci.yml` runs `bun run scripts/monetization/checkSeeds.ts` separately in the regular quality job, not only the opt-in runner. The `monetizationFoundations.test.ts` drift regression rejects deliberately changed seeds. Free weekly PDFs changed deliberately from 2 to 0 for Phase 2 activation, with one settings audit entry; seed parity passes against current source constants.

## Ordered implementation

1. Server recipe repository and `menu_recipes`: client table reads are denied; generation persistence is service-only and atomic.
2. Resolver-backed `menu-content`: free-owner teasers are built on the server, limited to the configured first two ingredients and first step, without tips or recipe tails.
3. Generation and owner table reads: `{menu, menuId}` and overview-only stored data; matching client recipe actions fetch current server decisions.
4. Sharing: explicit Share action, saved `is_shared` gate, public overview whitelist, and shared-only social previews. Clones preserve protected recipes but not purchases or source-owner private preferences/budget.
5. Premium options: current resolved policy enforced on the server before generation quota is consumed; canonical and legacy aliases tested.
6. Quotas: server settings and effective-limits RPC replace runtime numeric constants; subscriber status and offer activation determine tier benefits.

Administrator review/export is preserved through a separate verified JWT/administrator-role endpoint, not a client recipe-table grant or an admin override in ordinary menu-content.

## Resolver rules: exact test mapping

All named cases below are in `src/__tests__/resolver.test.ts` and passed:

| Requested rule                                              | Tests                                                                                                                                   |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `past_due` and `canceled` become free immediately, no grace | `past_due is free immediately, even with a future paid period; no grace logic`; corresponding `canceled` case; status/menu/offer matrix |
| Only `active` and `trialing` count                          | `only current active subscription grants subscriber access`; corresponding `trialing` case; status/menu/offer matrix                    |
| Subscription offer off grants no tier benefits              | `subscription toggle off grants no tier benefits and does not query subscription`; subscription-off matrix cases                        |
| Existing Menu Pass remains honored with new sales off       | `honors existing Menu Pass while new Menu Pass sales are off`; purchased-menu matrix cases                                              |

`phase2Content.test.ts` exercises actual server projections, labeled bounded teaser, paid full recipes, and no recipe repository calls for anonymous/other shared viewers. These tests are now supplemented by real ordinary-user HTTP and browser captures.

## Raw response evidence

The accompanying archive contains response status, selected response headers and exact response bodies. Request authorization, cookies, API keys and access tokens are omitted. Recipe-field assertions inspect payload content, not the resolver decision's string-valued `recipe` property.

| Exit check                            | Capture                                                                                          | Observed result                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Real generation                       | `generate-menu.http`                                                                             | HTTP 200; overview and menuId; no recipe objects                                |
| Direct owner saved menu query         | `owner-table-current.http`                                                                       | HTTP 200; overview only                                                         |
| Direct owner recipe table query       | `owner-recipes.http`                                                                             | HTTP 403; permission denied                                                     |
| Anonymous shared endpoint             | `anon-shared-menu.http`                                                                          | HTTP 200; shared whitelist, no private input or recipe objects                  |
| Anonymous shared browser content      | `anon-shared-browser-content.http`                                                               | HTTP 200; content mode `none`, dishes empty                                     |
| Another logged-in user shared link    | `other-user-shared-menu.http`, `other-user-menu-content.http`, `other-user-browser-content.http` | HTTP 200; shared whitelist; role shared_viewer, content mode none, dishes empty |
| Free owner                            | `free-owner-content.http`                                                                        | HTTP 200; mode `teaser`, `is_teaser: true`, bounded content                     |
| Menu Pass owner                       | `paid-owner-content.http`                                                                        | HTTP 200; mode `full`, full protected recipe                                    |
| Direct anon-key REST recipe attempt   | `anon-rest-recipes.http`                                                                         | HTTP 401; SQL permission-denied code 42501                                      |
| Direct user-token REST recipe attempt | `owner-recipes.http`                                                                             | HTTP 403; SQL permission-denied code 42501                                      |

The paid capture used one clearly tagged synthetic ledger purchase, not a Stripe checkout. It was removed after each test; zero synthetic purchases remain. Actual payments/webhook fulfillment are Phase 4 work.

Additional captures cover public-only clone input, admin-authorized recipes, anonymous admin denial, free export denial (403), paid export authorization (200, unlimited), and shared/private social-preview results (200/404). The functions gateway still returns crawler HTML as plain text; this known hosting constraint is not a recipe authorization failure.

New ordinary-user captures also include `other-user-admin-menu-content.http` and `other-user-rest-recipes.http`, both HTTP 403, plus `non-admin-update_setting.http`, `non-admin-rollback_setting.http`, `non-admin-update_option.http` and `non-admin-rollback_option_policy.http`, each HTTP 403 / `admin_required`.

## Browser evidence

- Owner menu rendered, View Recipe fetched server content, and the visible label reads **Recipe teaser · preview only**.
- Anonymous shared page rendered all overview dishes with no recipe controls.
- Real signed-in ordinary-user shared page rendered all overview dishes with no recipe/export controls; menu-content returned shared_viewer / none / empty dishes and there were no uncaught runtime errors.
- Free Export PDF showed the existing access dialog; direct export authorization rejected with HTTP 403.
- Synthetic Menu Pass owner downloaded a 996,031-byte legacy menu-card PDF only after HTTP 200 unlimited authorization. No weekly PDF quota was consumed by that authorization.
- Administrator menu search returned HTTP 200 and opened the existing export dialog; no uncaught errors.

Current modules/locales were explicitly fetched fresh in browser verification because the sandbox's unversioned module cache served earlier code. Network responses were not mocked. Screenshots in the archive show the final observed states, not the earlier stale states.

The export fix protects the supported download action: fresh access and atomic tier consumption happen before download; denial/outage cannot start it. Since overview data and the legacy renderer are client-side, this is not anti-copy enforcement. Vector rendering, recipe packs, signed-file delivery and export idempotency remain Phase 5.

## Approved purge: inventory and afterwards

| Table            | Before | Immediately after cleanup |
| ---------------- | -----: | ------------------------: |
| saved_menus      |    112 |                         0 |
| menu_feedback    |      4 |                         0 |
| usage_counters   |      3 |                         0 |
| payment_contexts |      0 |                         0 |
| menu_events      |      0 |                         0 |
| menu_recipes     |      0 |                         0 |

Settings, settings history, option catalog/policy, roles and subscriptions were excluded: retained counts were 141 / 118 / 97 / 1 / 1 / 4. Profiles, unrelated feedback and waitlist were excluded too. The Cloud data tooling requires row deletion through its data tools rather than a schema migration. Menu-delete bookkeeping recreated three zeroed counters, which were subsequently removed. No repeat purge occurred.

QA afterwards created one original menu and one unshared clone: current totals are 2 menus, 8 protected recipe rows, 1 usage counter and 1 clone event; ratings and payment contexts remain zero. Synthetic purchase count is zero. The deliberate free-PDF setting activation added one history entry (119 total); this was not purge damage. No legacy embedded recipes remained in a fresh inspection before the clone.

## Final checks

- 18 test files passed: **219 passing tests**, one expected-failure Phase 4 webhook characterization, six explicitly opt-in live safeguards skipped in the ordinary run.
- Standard seed parity: PASS.
- Formatting and lint: PASS.
- Latest automatic preview build/typecheck signal: build OK.
- Eight added export tests cover Menu Pass unlimited/no tier consumption, free/shared denial, subscriber consumption with verified identity, quota exhaustion before download, outages, transport failure and execution order.

## Remaining work

**Phase 2 is closed.** Both repeatable real-user scripts passed with the selected signed-in account; all required raw captures are included in version 3. The capture script was corrected to assert the admin denial body has no menu/content, rather than treating an expected missing menu as a script failure. No application access rule was changed. Evidence remains at v3; these corrections do not replace or alter the raw captures.

**Hosted benchmark: completed and reviewed.** Both vendors rendered all 11 reference jobs, including Chinese and mixed cards/packs and the isolation probe. Browserless took 2167–4563 ms; Cloudflare Browser Run took 494–2353 ms with 21-second pacing, about 3.5 times faster. One unpaced Cloudflare request returned 429 with Retry-After 10; the paced run had none. Owner selected Cloudflare primary, Browserless interface-compatible fallback, and will move to Workers Paid before launch. Phase 5 must queue/pace, honor Retry-After and fall back on 429/timeout. The coarse embedding/subsetting and A4 checks passed, but owner review identified system fallback WenQuanYiZenHei, Type 3 light weights and an approximately 1-point A4-height difference; exact intended static fonts and exact A4 are Phase 5 acceptance requirements, not resolved benchmark defects.

**Benchmark interpretation:** English recipe packs intentionally render the English dish name only; their CJK marker is not a required check. Cards also render Chinese subtitles, so they contain CJK. Chinese and corrected mixed packs contain CJK. Recipe-pack page counts 4/7/8/11/16 are the old undesigned layout and match across vendors, not a vendor effect. Preserve the historical baseline unchanged.

**Later phases:** lifecycle/idempotency, real payments/webhooks and the vector export platform are not completed here.
