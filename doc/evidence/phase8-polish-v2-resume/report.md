# Eatae polish-v2 — resumed read-only verification

Date: 29 October 2026 (UTC). Published domain: https://eatae.xyz.

## Target and safety

- Requested menu used: **Straits Spice and Tide**, `cd61573e-2ac3-48d5-a43f-7dc298ca15cd`.
- Database owner: `259591b2-d13f-4020-8d7b-e89d4668f4da`; browser session verified to match that owner without exposing credentials.
- Menu is `saved`, `is_shared=false`; purchase `c2c3e386-f2c5-4b52-9e38-901335fe771b` is `paid`.
- Steps 1–3 were accepted; no redeployment, republishing, migration, checkout or payment was performed in this verification.
- **Copy menu link was not clicked.** Its implementation always calls `set_menu_shared`, which sets `is_shared=true`, `status=saved` and fires UPDATE triggers. Even for an already-shared menu, it performs an UPDATE. This conflicts with the explicit prohibition on modifying any menu. No clipboard timing is invented.
- **All `check-subscription` POST requests were blocked in the verification browser.** This endpoint can reconcile pending purchases even without a session ID and write purchase records. Other real menu and billing reads were not mocked or substituted. Billing timings therefore represent a protected read-only visit, not an unrestricted reconciliation visit. Blocked requests are excluded from completed-network-duration rankings.

## 1. Applied migration inventory and 0018/0022 reconciliation

The live `drizzle.__drizzle_migrations` contains **19 applied records**. It stores an ID, SQL hash and migration timestamp, not a filename. Each record matched the repository journal's timestamp and the exact SHA-256 of its SQL file; the names below are verified mappings, not guesses from ordering.

| Database record ID | Verified repository migration name            |
| -----------------: | --------------------------------------------- |
|                  1 | `0000_fix_rate_limit_conflict_target`         |
|                  2 | `0001_monetization_phase1_foundations`        |
|                  3 | `0002_phase1_public_policy_isolation`         |
|                  4 | `0003_phase1_event_validation_hardening`      |
|                  5 | `0004_phase1_contract_integrity`              |
|                  6 | `0005_phase1_validation_trigger_authority`    |
|                  7 | `0006_phase1_nonretryable_edit_conflicts`     |
|                  8 | `0007_phase1_explicit_rpc_only_grants`        |
|                  9 | `0008_phase2_protected_recipe_repository`     |
|                 10 | `0009_phase2_atomic_overview_persistence`     |
|                 11 | `0010_phase2_explicit_share_and_clone`        |
|                 12 | `0011_phase2_clone_setting_key`               |
|                 13 | `0012_phase2_settings_driven_quotas`          |
|                 14 | `0013_phase2_clone_private_input_boundary`    |
|                 15 | `0014_phase3_idempotent_generation`           |
|                 16 | `0015_phase3_generation_provenance`           |
|                 17 | `0016_phase3_configurable_request_expiry`     |
|                 18 | `0017_phase3_account_rows_and_failure_refund` |
|                 19 | `0018_phase8_menu_title_snapshot`             |

Last record: migration timestamp `1793258829587` = **2026-10-29 07:27:09.587 UTC**. SQL SHA-256:

```text
2d95f8e8b96c0ccec270261b988967d66154f13f054006df0c740e679c99066c
```

Both `0018_phase8_menu_title_snapshot.sql` and the requested source `0022_phase8_menu_title_snapshot.sql` have that exact hash. **0022's SQL is applied under the tool-generated 0018 name; 0022 is not a separate applied record.** Snapshot remains populated for **6/6** purchases. The two requested indexes exist: `idx_menu_purchases_user_menu_status` and `idx_saved_menus_user_id`.

These repository files have **no separate applied record in the tool's journal**:

- `0018_phase4_payment_events_ledger.sql`
- `0019_phase5_export_jobs_ledger.sql`
- `0020_phase5_export_retention_cleanup.sql`
- `0021_phase7_operations_console.sql`
- `0022_phase8_menu_title_snapshot.sql` (same SQL as recorded 0018)

Live `public.payment_events` and `public.export_jobs` are **absent**, so this is not merely an accounting discrepancy for those two tables. Their existence in source and earlier documentation does not establish live deployment. No history repair or missing migrations were applied in this read-only task.

### Separate legacy migration registry

The legacy `supabase_migrations.schema_migrations` registry contains **33** rows. Its exact stored versions and names are below. “Empty” means the registry itself stores no name; UUID suffixes must not be invented for those rows from near-matching source filenames (some differ by one second).

| Version          | Stored name                            |
| ---------------- | -------------------------------------- |
| `20260201085358` | Empty                                  |
| `20260202063929` | Empty                                  |
| `20260205022436` | Empty                                  |
| `20260205094750` | Empty                                  |
| `20260207014458` | Empty                                  |
| `20260207031327` | Empty                                  |
| `20260208043908` | Empty                                  |
| `20260208045920` | Empty                                  |
| `20260208052906` | Empty                                  |
| `20260208054956` | Empty                                  |
| `20260208065309` | Empty                                  |
| `20260211030157` | Empty                                  |
| `20260211031724` | Empty                                  |
| `20260211044349` | Empty                                  |
| `20260211085314` | Empty                                  |
| `20260212034504` | Empty                                  |
| `20260212045710` | Empty                                  |
| `20260212050230` | Empty                                  |
| `20260212062807` | Empty                                  |
| `20260213033607` | Empty                                  |
| `20260506015621` | Empty                                  |
| `20260506020613` | Empty                                  |
| `20260506022821` | Empty                                  |
| `20260506022832` | Empty                                  |
| `20260506025946` | Empty                                  |
| `20260507015838` | Empty                                  |
| `20260529034213` | Empty                                  |
| `20260529061345` | Empty                                  |
| `20260915085841` | `6967bf85-2e01-4327-af8b-d2fd42497cfb` |
| `20260915090712` | `84b44c68-b0d7-49d6-a9bb-ee558b6083dc` |
| `20260916065622` | `821157b4-e070-4dc8-a21e-76a4c153b5a6` |
| `20260916073950` | `25dc26c6-ef48-453c-b163-16f2efc9a114` |
| `20260916074124` | `7de58d2d-f839-4a91-b639-61c50a946f4f` |

**How repo migrations are applied here:** read the intended repository SQL, submit that complete SQL to the Lovable Cloud migration tool, then verify the returned applied record and actual database schema through read-only queries. The tool creates/records its own journal entry and SQL file, applies through its managed privileged connection and refreshes application types. Repository filenames alone are not deployment evidence; pushing source alone does not apply SQL. No SQL editor or database credentials are needed from you.

## 2. Deleted support and the actual delete flow

Live enum `public.menu_status` has values **`draft`, `saved`, `deleted`**. A live CHECK constraint on `saved_menus` restricts current rows to **saved/deleted**, retiring draft creation even though the enum retains draft.

`src/pages/MenuLibrary.tsx:105–112` implements the delete button as:

```ts
supabase
  .from("saved_menus")
  .update({ status: "deleted" as never })
  .eq("id", id);
```

It is a **direct authenticated table UPDATE**, not a delete RPC and not SQL DELETE. Ownership is enforced by RLS. Authenticated users have column-level UPDATE permission on `status`; the lack of table-wide UPDATE permission does not block this field update.

At database level:

1. The existing menu row remains, with the same ID, menu overview, private inputs, recipes and purchase link.
2. `status` becomes `deleted`.
3. `update_saved_menus_updated_at` updates the menu's `updated_at` timestamp.
4. `sync_saved_menu_counter_trg` invokes `sync_saved_menu_counter()` after UPDATE and recomputes the owner's `usage_counters.total_saved_menus` using only `status='saved'` rows. This is not a generation-quota refund.
5. Other applicable guards run (`enforce_saved_menu_limit`, immutable provenance). No purchase record is updated by the menu status change.
6. On success, the button removes the row from the library's in-memory list. Menu readers reject deleted content.

The live purchase foreign key is `menu_id REFERENCES saved_menus(id) ON DELETE SET NULL`. **That applies only to a physical SQL DELETE**, not this soft-delete button. Soft-deleted menus retain `menu_purchases.menu_id`; the snapshot remains. Current Billing code detects deletion only from a null `menu_id`, not `saved_menus.status`, so a soft-deleted paid menu can still show **View Menu →**, which leads to not found, rather than the intended Deleted notice. This is an observed source-level mismatch; not changed or tested by deleting anything.

No public delete-menu RPC was found in the live function catalog. Source flow is backed by live enum, CHECK, column privileges and trigger definitions; the delete button was deliberately **not clicked**.

## 3. Requested EXPLAIN (ANALYZE, BUFFERS, VERBOSE) results

Parameters used in all three exact supplied queries:

```text
user_id = 259591b2-d13f-4020-8d7b-e89d4668f4da
menu_id = cd61573e-2ac3-48d5-a43f-7dc298ca15cd
```

Execution context: managed read-only role `supabase_read_only_user`, **BYPASSRLS=true**, superuser=false. These are actual database execution plans, not timings for the HTTP API or an authenticated RLS-filtered request. RLS policies are separately listed below. EXPLAIN ANALYZE ran SELECT only; no record mutation.

### Query 1 — paid purchase for owner/menu

```text
Seq Scan on public.menu_purchases  (cost=0.00..2.10 rows=1 width=120) (actual time=0.021..0.021 rows=1 loops=1)
  Output: id, user_id, menu_id, status, menu_title_snapshot, created_at
  Filter: ((menu_purchases.user_id = '259591b2-d13f-4020-8d7b-e89d4668f4da'::uuid) AND (menu_purchases.menu_id = 'cd61573e-2ac3-48d5-a43f-7dc298ca15cd'::uuid) AND (menu_purchases.status = 'paid'::text))
  Rows Removed by Filter: 5
  Buffers: shared hit=2
Query Identifier: -8205638314080892473
Planning:
  Buffers: shared hit=130
Planning Time: 0.439 ms
Execution Time: 0.110 ms
```

### Query 2 — menu by primary key

```text
Index Scan using saved_menus_pkey on public.saved_menus  (cost=0.14..2.36 rows=1 width=95) (actual time=0.012..0.013 rows=1 loops=1)
  Output: id, user_id, menu_name, carte_blanche_phrase, is_shared, status, created_at
  Index Cond: (saved_menus.id = 'cd61573e-2ac3-48d5-a43f-7dc298ca15cd'::uuid)
  Buffers: shared hit=2
Query Identifier: 7022027113653803126
Planning:
  Buffers: shared hit=148
Planning Time: 0.552 ms
Execution Time: 0.087 ms
```

### Query 3 — Billing paid-purchases join

```text
Sort  (cost=4.60..4.60 rows=1 width=190) (actual time=0.069..0.070 rows=2 loops=1)
  Output: mp.id, mp.menu_id, mp.amount_cents, mp.currency, mp.status, mp.created_at, mp.menu_title_snapshot, sm.menu_name, sm.carte_blanche_phrase
  Sort Key: mp.created_at DESC
  Sort Method: quicksort  Memory: 25kB
  Buffers: shared hit=9
  ->  Nested Loop Left Join  (cost=0.14..4.59 rows=1 width=190) (actual time=0.037..0.041 rows=2 loops=1)
        Output: mp.id, mp.menu_id, mp.amount_cents, mp.currency, mp.status, mp.created_at, mp.menu_title_snapshot, sm.menu_name, sm.carte_blanche_phrase
        Inner Unique: true
        Buffers: shared hit=6
        ->  Seq Scan on public.menu_purchases mp  (cost=0.00..2.09 rows=1 width=140) (actual time=0.021..0.022 rows=2 loops=1)
              Output: mp.id, mp.user_id, mp.menu_id, mp.provider, mp.provider_session_id, mp.provider_payment_ref, mp.amount_cents, mp.currency, mp.status, mp.settings_version, mp.refund_id, mp.refund_reason, mp.created_at, mp.updated_at, mp.menu_title_snapshot
              Filter: ((mp.user_id = '259591b2-d13f-4020-8d7b-e89d4668f4da'::uuid) AND (mp.status = 'paid'::text))
              Rows Removed by Filter: 4
              Buffers: shared hit=2
        ->  Index Scan using saved_menus_pkey on public.saved_menus sm  (cost=0.14..2.36 rows=1 width=66) (actual time=0.008..0.008 rows=1 loops=2)
              Output: sm.menu_name, sm.carte_blanche_phrase, sm.id
              Index Cond: (sm.id = mp.menu_id)
              Buffers: shared hit=4
Query Identifier: 6176976904497819890
Planning:
  Buffers: shared hit=347
Planning Time: 1.696 ms
Execution Time: 0.142 ms
```

Sequential scanning of the six-row purchase table is sensible at this scale despite the new index. All execution buffers were shared hits; no execution disk reads were reported. These sub-millisecond database executions alone do not establish edge/auth/network latency.

## 4. Live RLS policies

Both tables have RLS enabled (`FORCE ROW LEVEL SECURITY=false`). All six policies are **PERMISSIVE**. NULL below means no expression for that policy field; grants and constraints still apply.

| Table            | Policy                                            | Command | Roles         | USING                                                                                 | WITH CHECK                                                                            |
| ---------------- | ------------------------------------------------- | ------- | ------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `menu_purchases` | `purchase_owner_read`                             | SELECT  | authenticated | `(user_id = auth.uid())`                                                              | NULL                                                                                  |
| `saved_menus`    | `Admin can view all menus`                        | SELECT  | authenticated | `has_role('admin'::text)`                                                             | NULL                                                                                  |
| `saved_menus`    | `Anyone can create draft menus`                   | INSERT  | public        | NULL                                                                                  | `(((user_id IS NULL) AND (status = 'draft'::menu_status)) OR (auth.uid() = user_id))` |
| `saved_menus`    | `Users can delete their own menus`                | DELETE  | public        | `(auth.uid() = user_id)`                                                              | NULL                                                                                  |
| `saved_menus`    | `Users can update their own or claim draft menus` | UPDATE  | authenticated | `((auth.uid() = user_id) OR ((user_id IS NULL) AND (status = 'draft'::menu_status)))` | `(auth.uid() = user_id)`                                                              |
| `saved_menus`    | `Users can view their own menus`                  | SELECT  | public        | `(auth.uid() = user_id)`                                                              | NULL                                                                                  |

Important: legacy draft policy names/branches remain, but anonymous/authenticated INSERT table privilege is absent and the CHECK permits only saved/deleted. Owners can update status through the column-level grant. `menu_purchases` has no INSERT/UPDATE/DELETE RLS policy, so ordinary clients cannot mutate purchases despite broader table-level grants; service writes are separate.

## 5. Browser five-run benchmark

### Method and limits

- **Real Chromium browser on eatae.xyz**, signed in as the actual owner; default measurement viewport 1280×1800. Exact published stamp confirmed in every run: `Eatae · 20261029-phase8-polish-v2`.
- Cold definition requested by you: first menu load after **600 seconds with the browser on about:blank**, no target endpoint activity from our test. Idle start **07:36:53.306806 UTC**, first navigation **07:46:53.412310 UTC**. This is an idle-first-run result, not proof of a globally cold function instance: other users may still call the service.
- Four subsequent warm runs used the same browser context/cache, with full URL navigations between menu and Billing, not SPA-only route clicks. No artificial network or CPU throttling.
- **The visible DevTools Network panel was not opened/read.** The request durations below are actual Chromium-backed Playwright `requestfinished` timing observations (`responseEnd` milliseconds from request start after response completion), not estimates or server timing substitutes. No request headers, tokens or full credential-bearing URLs were captured. If you require screenshots of the DevTools panel itself, that remains unverified.
- Menu navigation time means `page.goto(..., wait_until="domcontentloaded")`; menu ready means the first View Recipe button exists. Recipe-open timing includes the automated click and waiting for the modal panel, not a pure click-handler CPU measurement. Billing ready means Change Plan and the target purchase title are present.
- One menu-content HTTP 200 completed per run; recipe opening used initial-content cache and made **no additional menu-content request**. Copy link was skipped to avoid a menu write. Reconciliation POSTs were blocked, so unrestricted Billing behavior/timing remains unverified.

### Cold run

| Run | Start UTC    | Menu navigation (ms) | Menu ready (ms) | menu-content network (ms) | Server content / total (ms) | View Recipe open (ms) | Billing navigation / ready (ms) |
| --: | ------------ | -------------------: | --------------: | ------------------------: | --------------------------: | --------------------: | ------------------------------: |
|   1 | 07:46:53.412 |                466.4 |          1814.9 |                     910.8 |               425.3 / 763.6 |                 328.6 |                   218.9 / 547.8 |

### Warm runs

| Run | Start UTC    | Menu navigation (ms) | Menu ready (ms) | menu-content network (ms) | Server content / total (ms) | View Recipe open (ms) | Billing navigation / ready (ms) |
| --: | ------------ | -------------------: | --------------: | ------------------------: | --------------------------: | --------------------: | ------------------------------: |
|   2 | 07:46:57.763 |                160.1 |          1553.0 |                    1160.5 |              898.0 / 1059.6 |                 431.5 |                   357.7 / 455.8 |
|   3 | 07:47:01.887 |                185.9 |          1029.1 |                     535.0 |               321.9 / 440.1 |                 422.5 |                   157.8 / 537.1 |
|   4 | 07:47:05.534 |                176.6 |          1055.8 |                     659.1 |               379.0 / 567.8 |                 409.6 |                   180.6 / 412.9 |
|   5 | 07:47:09.060 |                166.5 |           995.1 |                     548.6 |               326.0 / 457.2 |                 422.1 |                   376.7 / 831.7 |

Warm menu-content: **mean 725.8ms**, median 603.9ms, range 535.0–1160.5ms. Warm run 2 was slower than the idle-first run; no monotonic warm-speed claim is supported.

### Slowest completed request by action

All menu opens: menu-content is the slowest completed request. For recipe opening, the slowest is a Noto Serif SC font subset (not a recipe API call).

| Run | Menu open                               | View Recipe                        | Billing open                                  |
| --: | --------------------------------------- | ---------------------------------- | --------------------------------------------- |
|   1 | `/functions/v1/menu-content` — 910.8ms  | `Noto Serif SC .87.woff2` — 26.0ms | `/rest/v1/menu_purchases` — 138.5ms           |
|   2 | `/functions/v1/menu-content` — 1160.5ms | `Noto Serif SC .87.woff2` — 13.7ms | `/__l5e/events.b21a279f52bb8621.js` — 248.2ms |
|   3 | `/functions/v1/menu-content` — 535.0ms  | `Noto Serif SC .87.woff2` — 13.7ms | `/rest/v1/menu_purchases` — 156.1ms           |
|   4 | `/functions/v1/menu-content` — 659.1ms  | `Noto Serif SC .87.woff2` — 14.2ms | `/account/billing` — 87.0ms                   |
|   5 | `/functions/v1/menu-content` — 548.6ms  | `Noto Serif SC .87.woff2` — 13.1ms | `/assets/index-Cq6ZJT6h.js` — 204.3ms         |

### Matching menu-content server-side lines

Correlated by isolated sequential target requests and UTC windows; the endpoint has no per-request ID in these successful timing lines. The log reader redacts the auth duration, so it is **not reported or derived by subtraction**.

```text
Run 1: 2026-10-29T07:46:54Z INFO [MENU-CONTENT v=phase8-polish-v2] latency_ms: auth=[REDACTED] content=425.3 total=763.6 { menuId: "cd61573e-2ac3-48d5-a43f-7dc298ca15cd", viewerPresent: true }
Run 2: 2026-10-29T07:46:59Z INFO [MENU-CONTENT v=phase8-polish-v2] latency_ms: auth=[REDACTED] content=898.0 total=1059.6 { menuId: "cd61573e-2ac3-48d5-a43f-7dc298ca15cd", viewerPresent: true }
Run 3: 2026-10-29T07:47:02Z INFO [MENU-CONTENT v=phase8-polish-v2] latency_ms: auth=[REDACTED] content=321.9 total=440.1 { menuId: "cd61573e-2ac3-48d5-a43f-7dc298ca15cd", viewerPresent: true }
Run 4: 2026-10-29T07:47:06Z INFO [MENU-CONTENT v=phase8-polish-v2] latency_ms: auth=[REDACTED] content=379.0 total=567.8 { menuId: "cd61573e-2ac3-48d5-a43f-7dc298ca15cd", viewerPresent: true }
Run 5: 2026-10-29T07:47:09Z INFO [MENU-CONTENT v=phase8-polish-v2] latency_ms: auth=[REDACTED] content=326.0 total=457.2 { menuId: "cd61573e-2ac3-48d5-a43f-7dc298ca15cd", viewerPresent: true }
```

The later **07:47:16 / 07:47:18 / 07:47:20** lines belong to the separate three-viewport checks, not these five runs. The version marker is `[MENU-CONTENT v=phase8-polish-v2]`, rather than a fabricated literal `[phase8-polish-v2]`.

Browser page-error events: **0**. Intentional blocked reconciliation requests can generate network/console errors; console output was not independently captured in this run, so no “console clean” claim is made.

## 6. Recipe PROVENANCE and Billing button checks

### Actual long recipe selected

Used dish index **3**, the longest stored recipe of the four by JSON byte length (**868 bytes**, four instructions), rather than fabricated long content. Title in the stored menu: **现蒸斑斓槟榔芋九层糕配白咖啡淋酱**. No recipe was edited. The existing content exceeds the scrolling area at all three requested sizes.

Scrolled the modal's actual content area to its maximum; measured the full PROVENANCE block, not just its heading. All three blocks are fully within the scroll viewport and above the fixed Close Recipe footer. Screenshots were inspected at each size.

| Viewport | Scroll top / maximum (px) | Content height (px) | PROVENANCE top–bottom (px) | Footer begins (px) | Clearance above footer (px) | Result |
| -------- | ------------------------: | ------------------: | -------------------------: | -----------------: | --------------------------: | ------ |
| 1440x900 |                 199 / 199 |                 580 |                665.6–750.6 |              782.9 |                        32.2 | PASS   |
| 1024x700 |                 379 / 379 |                 400 |                475.8–560.8 |              593.1 |                        32.2 | PASS   |
| 375x667  |                 802 / 802 |                 303 |                403.9–528.9 |              561.7 |                        32.8 | PASS   |

### Billing: View Menu → vs Change Plan

**PASS for the shared visual style in both default and hover states.** Compared the target purchase's actual button with the Current Plan Change Plan button while both were enabled.

- Same outline/small button treatment; height **36px**, border **1px**, corner radius **2px**, font **14px / weight 500**, horizontal padding **12px**, no shadow.
- Default: background `rgb(252,251,247)`, text `rgb(43,43,43)`, border `rgb(231,226,218)`.
- Hover: both backgrounds change to `rgb(194,168,107)`; same text/border and dimensions.
- No differences among all 16 recorded computed-style properties.
- Deliberate differences remain: **Change Plan is full-width and has a trend icon; View Menu is content-width and has an arrow**. They match styling, not identical width or content. Element screenshots of all four states were visually inspected.
- Source confirms both use `variant="outline" size="sm"` (`AccountBilling.tsx:393–400` and `:506–510`). No plan-change dialog, checkout or cancellation was initiated.

## 7. Preservation, artifacts and handover

- Post-check database read: owner still has **20 menus**, **6 purchase records** (four pending, two paid); **0 menus and 0 purchases have updated_at during this verification window**.
- Target menu remains saved/unshared with original updated_at **05:56:39.428511 UTC** and unchanged input/menu hashes. Target purchase remains paid with original updated_at **05:57:54.942 UTC**.
- Frost on Bough remains deleted with original updated_at **05:55:28.844799 UTC**; its four pending and one paid purchase have unchanged IDs, links, statuses and timestamps. No restoration or deletion was attempted.
- No product code or database configuration changed. Documentation/evidence only. No new tests, deployments, publication or checkout sessions. Latest automatic preview log read: **build OK at 07:35:29 UTC**; fresh hosted CI/typecheck was not run or verified.
- **Open limits:** literal DevTools panel screenshots unavailable; Copy menu link timing blocked by no-write requirement; unrestricted Billing reconciliation timing deliberately not exercised. Missing payment_events/export_jobs and unrecorded source migrations need a separate authorized remediation, not silent changes in this task.
- Handover updated with these findings; resulting documentation commit **UNVERIFIED** until Lovable sync exposes it. Source baseline before final documentation updates: `e0ca66c042ff0bb4345200db90aee0fc3107859e`.
