> **Status:** Resolved (stabilization release `2026-12-13`, Issue 6 remains Open / Watch). Archived incident history (`2026-12-13`). Personal email addresses have been redacted; the body below is otherwise preserved verbatim from the original post-go-live investigation log.
>
> **Release date:** `2026-12-13`
>
> **Deployed commit:** `5d052534` (PRs #219, #220, #221, #222, #223, #224 merged; SQL `0063_reversible_menu_sharing.sql` applied; Lovable published)
>
> **Deployed Edge Functions (7):** `admin-menu-content`, `authorize-menu-export`, `export-menu`, `generate-menu`, `menu-content`, `menu-og`, `shared-menu`
>
> **Post-release smoke tests:** All 6 smoke tests passed (`2026-12-13`).
>
> **Root cause summary (confirmed only where evidence supports it):**
>
> - **Issue 1** (unpaid PDF export on `7795d672…` / `1abcc8c4…`): **Confirmed** via Gate A SQL (dormant `cs_test_…` `status = 'paid'` rows in `menu_purchases` vs `refunded` on `ebf2547f…`, 0 in `payments`) + `MenuRepository` fallback; fixed in PR #224 (`5d052534`).
> - **Issue 2** (guest 404 on unshared links): **Confirmed** via `saved_menus` query (`is_shared = false` on `7795d672…`, `1abcc8c4…`, `ebf2547f…`; `true` on `f3579efd…`); visible/reversible sharing shipped in PR #223 + SQL `0063`.
> - **Issue 3** (`/menu` first-load failure): **Confirmed** via local Vitest reproduction (3s secondary timeout in `useMenuLibrary.ts` + omitted `primary: true` in `MenuLibrary.tsx` + `select("*")` bloat; not a regression from `b3dadfed`); fixed in PR #221.
> - **Issue 4** ("Menu not found" alignment): **Confirmed** (`EmptyState` omitted `align="center"`); fixed in PR #220.
> - **Issue 5** (6 of 24 Edge Functions missing from `supabase/config.toml`): **Confirmed** via live read-only anonymous probes (all 6 live with `verify_jwt = false`); declared in PR #222.
> - **Issue 6** (intermittent `L-81A6C0DC` on `f3579efd…`): **Unconfirmed / Open** — root cause not proven; tracked in [`docs/known-issues.md`](../known-issues.md).
>
> **Active stabilization tracking:** See [`docs/decisions/d1-sharing-model.md`](../decisions/d1-sharing-model.md), [`docs/decisions/d2-legacy-paid-rows.md`](../decisions/d2-legacy-paid-rows.md), [`docs/runbooks/release.md`](../runbooks/release.md), and [`docs/known-issues.md`](../known-issues.md).

# Issue: Shared link bugs and remain issue after go-live

---

# Owner

```markdown
Some of the shared menu links exhibit different behaviors: category (a) links consistently trigger an error; category (b) links work without issues; and category (c) links are intermittent—sometimes they work, and sometimes they trigger an error. For those that trigger errors, I have included the most recent error reference codes below.

### Category (a)

https://eatae.xyz/menu/7795d672-12e1-4717-b439-cdc18efca5c9
Ref: L-74B05E94

https://eatae.xyz/menu/1abcc8c4-4d73-44c5-a536-4494c609bc71
Ref: L-43DB6387

### Category (b)

https://eatae.xyz/menu/0800ae2c-f515-4e48-aba8-096bcce51f57
https://eatae.xyz/menu/d2f3e7bc-d2b2-4a34-a66f-9ed3c85d7638

### Category (c) (Currently opening without issues)

https://eatae.xyz/menu/f3579efd-fe98-4d1c-9596-81d877d4013f
Ref: L-81A6C0DC

Please conduct a root cause analysis to determine why this issue occurs, and provide a proposed fix along with a method for verification.
```

---

# Antigravity

## Key Clue: What Ref: L-XXXXXXXX Means

In `src/lib/serviceErrors.ts:49-78`, `readServiceFailure()` preserves a server-generated reference when the JSON error body contains `reference` (which `menu-content` emits as a 10-hex-character string with no `L-` prefix on caught 503 failures via `supabase/functions/_shared/failure.ts:9-29`).

An `L-` prefixed reference is generated only on the client (`clientReference()`) when no server reference exists in the response body—specifically on:

1. Non-503 HTTP responses from `menu-content` (such as 404 `{"error":"not_found"}`), or
2. Transport/timeout/gateway failures (client timeout, network/TLS drop, or non-JSON 502/504 from the edge gateway).

---

## Live Probe Results (POST `/functions/v1/menu-content` & `/functions/v1/shared-menu`, anonymous)

| Category | Menu ID                              | HTTP Status | Response / State                               |
| -------- | ------------------------------------ | ----------- | ---------------------------------------------- |
| (a)      | 7795d672-12e1-4717-b439-cdc18efca5c9 | 404         | `{"error":"not_found","version":"phase10-v3"}` |
| (a)      | 1abcc8c4-4d73-44c5-a536-4494c609bc71 | 404         | `{"error":"not_found","version":"phase10-v3"}` |
| (b)      | 0800ae2c-f515-4e48-aba8-096bcce51f57 | 200         | status: "saved", is_shared: true (1.6–3.75s)   |
| (b)      | d2f3e7bc-d2b2-4a34-a66f-9ed3c85d7638 | 200         | status: "saved", is_shared: true (~0.8–1.6s)   |
| (c)      | f3579efd-fe98-4d1c-9596-81d877d4013f | 200         | status: "saved", is_shared: true (~1.6–2.3s)   |

---

### Category (a): Consistently Triggers an Error (L-74B05E94, L-43DB6387)

Two issues combine here:

1. **Backend returns 404 `not_found` for both IDs.**
   Per `supabase/functions/_shared/resolver.ts:60-65` and `supabase/functions/_shared/menu-content-service.ts:17-24`, anonymous/non-owner requests return 404 `{"error":"not_found"}` when:
   - `is_shared` is false (e.g., the URL was copied from the browser address bar instead of via Share menu → Copy menu link, which calls `set_menu_shared`, or the menu was soft-deleted and later restored—restore clears `deleted_at` without re-enabling `is_shared`), or
   - the menu is soft-deleted (`status = 'deleted'`) or permanently purged/nonexistent.
2. **Frontend bug misclassifies 404 `not_found` as a generic service error with a fake Ref: L-....**
   In `src/pages/MenuView.tsx:183-215`:
   Because `if (result.error) throw result.error` throws the 404 `FunctionsHttpError` directly into `catch (err)`, the `result.kind === "not_found"` check at line 196 is bypassed. `catch (err)` unconditionally sets `setError("unavailable")`, rendering `<PageFailure reference="L-..." />` ("Something went wrong" + Retry button) instead of `<EmptyState>` ("Menu not found").

   ```tsx
   const { data, error: fetchError } = await quietPageRead(async () => {
     const result = await supabase.functions.invoke("menu-content", { body: { menuId } });
     if (result.error) throw result.error; // <-- throws 404 FunctionsHttpError!
     return result;
   }, PRIMARY_PAGE_TIMEOUT_MS);

   if (fetchError || !data?.menu) {
     // DEAD CODE for fetchError because line 187 already threw it
     ...
     setError(result.kind === "not_found" ? "not_found" : "unavailable");
   }
   ...
   } catch (err) {
     const result = await readServiceFailure(err); // kind === "not_found", reference === "L-..."
     console.error("Menu load failed", { reference: result.reference });
     if (!cancelled) {
       setFailure(result);
       setError("unavailable"); // <-- BUG: ignores result.kind === "not_found"!
     }
   }
   ```

---

### Category (b): Works Without Issues

Both menus exist with `status = 'saved'` and `is_shared = true`, so `menu-content` returns 200 with a valid shared overview.

---

### Category (c): Intermittent (f3579efd-fe98-4d1c-9596-81d877d4013f, Ref: L-81A6C0DC)

`f3579efd-fe98-4d1c-9596-81d877d4013f` is currently `status = 'saved'`, `is_shared = true`, and structurally identical to Category (b). Because `L-81A6C0DC` is a client-generated `L-` reference (not a 10-hex server 503 reference), the intermittent failures stem from one or both of:

1. **Transient timeout / transport / Edge Gateway failure with weak retry handling:**
   - Even warm anonymous calls to `menu-content` currently take 1.6s–3.75s end-to-end. On cold starts, high-latency networks, or signed-in viewers (where `supabase/functions/_shared/menu-runtime.ts:19-22` and `supabase/functions/_shared/menu-repository.ts:31-33` perform sequential `/auth/v1/user` + PostgREST calls), latency can exceed `PRIMARY_PAGE_TIMEOUT_MS` (15s) or hit a transient network/gateway 502/504 error.
   - In `src/lib/pageData.ts:13-45`, `quietPageRead` only retries once after 250ms, shares the single 15s deadline across both attempts, and does not abort a stalled first attempt—so a slow/stalled first call exhausts the 15s budget before a retry can even run, and a >250ms network/gateway hiccup fails both attempts and rejects with `status: null` → Ref: `L-XXXXXXXX`.
2. **State/auth-context difference (if it previously returned 404):**
   - If the link was opened while signed-out before `is_shared` was flipped to true (or while switching between owner-signed-in and anonymous sessions), it would have hit the exact same 404 → PageFailure (Ref: L-...) bug from Category (a).
   - Additionally, `catch (err)` in `src/pages/MenuView.tsx:211` strips `status`, `code`, `kind`, and `transport` from the console log, making 404s, timeouts, and network errors indistinguishable from the error UI alone.

---

## Proposed Fix

1. **Fix 404 classification and error logging in `src/pages/MenuView.tsx:183-216`:**
   - In `catch (err)`, inspect `result.kind` just like the `if (fetchError || !data?.menu)` branch:
     - Set `setError(result.kind === "not_found" ? "not_found" : "unavailable")`.
     - Only set failure when `result.kind !== "not_found"` (a 404 should not display a synthetic `L-` incident reference).
   - Log `{ status: result.status, code: result.code, kind: result.kind, transport: result.transport, reference: result.reference }` (no tokens or menu content) in `catch (err)` so future reports distinguish 404s, timeouts, gateway 5xx, and transport failures.
2. **Harden retry/timeout handling for transient failures in `src/lib/pageData.ts:13-45`:**
   - Give each attempt inside `quietPageRead` a per-attempt timeout (e.g., 7–8s within the 15s primary budget) or abort/retry with slightly longer backoff (e.g., 500–750ms) so a single stalled request or brief gateway/cold-start blip actually gets a clean retry instead of burning the entire 15s budget on attempt 1.
3. **Data check for Category (a) rows (if those two menus are expected to be public):**
   - Query `saved_menus` in Supabase to determine whether `7795d672-12e1-4717-b439-cdc18efca5c9` and `1abcc8c4-4d73-44c5-a536-4494c609bc71` are missing, `status = 'deleted'`, or simply `is_shared = false`:

     ```sql
     SELECT id, status, is_shared, deleted_at, purge_at, created_at
     FROM public.saved_menus
     WHERE id IN (
       '7795d672-12e1-4717-b439-cdc18efca5c9',
       '1abcc8c4-4d73-44c5-a536-4494c609bc71',
       'f3579efd-fe98-4d1c-9596-81d877d4013f'
     );
     ```

   - If the Category (a) menus are still `status = 'saved'` with `is_shared = false` and were meant to be shared, the owner can re-share them via Share menu → Copy menu link (which invokes `set_menu_shared`).

---

## Method for Verification

1. **Unit tests in `src/__tests__/accountPageLoading.test.tsx`:**
   - **404 `not_found` test:** Mock `supabase.functions.invoke("menu-content", ...)` returning `{ data: null, error: { context: new Response(JSON.stringify({ error: "not_found" }), { status: 404 }) } }`. Assert that `MenuView` renders `<EmptyState>` (`t.menuView.notFound`), does not render `[data-page-error]`, does not show an `L-` reference, and only invokes `menu-content` once (no retry on 404).
   - **503 server error test:** Mock 503 `{ error: "content_unavailable", reference: "A1B2C3D4E5" }`. Assert `MenuView` retries once and renders `<PageFailure>` preserving "A1B2C3D4E5" (not `L-...`).
   - **Stalled attempt + retry test:** Mock attempt 1 hanging past the per-attempt timeout and attempt 2 succeeding with a valid menu payload. Assert the page recovers and renders `[data-menu-loaded]` within the 15s budget.
2. **Run test suite:** `npm test` (and `npm run test:browser` if applicable).
3. **End-to-end verification after deployment:**
   - Open both Category (a) URLs in an incognito window → confirm they display the clean "Menu not found" empty state (no red error banner, no Ref: `L-...`).
   - Open Category (b) and (c) URLs in both signed-out and signed-in sessions (and with DevTools network throttling / offline-then-online blip) → confirm they load reliably and recover on transient failure.
   - Inspect DevTools Console on any forced failure (e.g., blocking `menu-content` in DevTools) → confirm the structured `Menu load failed` log includes `status`, `code`, `kind`, `transport`, and `reference`.

If you'd like, I can implement the fix and add the unit tests now.

---

# Owner

```markdown
Ok, proceed.
```

---

# Antigravity

The fix has been implemented and verified.

## Changes Made

1. **`src/pages/MenuView.tsx:186-239`**
   - Fixed `catch (err)` to respect `result.kind === "not_found"` instead of unconditionally setting `error = "unavailable"`, and cleared `failure` on `not_found` so 404 responses render `<EmptyState>` ("Menu not found") without a synthetic `Ref: L-...` error banner.
   - Added structured metadata (`status`, `code`, `kind`, `transport`, `reference`) to the "Menu load failed" console log in both failure branches (never logging tokens or menu content).
   - Passed `PRIMARY_ATTEMPT_TIMEOUT_MS` to `quietPageRead`.
2. **`src/lib/pageData.ts:10-49`**
   - Added `PRIMARY_ATTEMPT_TIMEOUT_MS = 8_000` and an optional `attemptTimeoutMs` parameter on `quietPageRead` so a stalled first attempt on a primary read (15s budget) times out at 8s and still leaves ~6.75s for the quiet retry.
3. **`src/__tests__/accountPageLoading.test.tsx:360-426`**
   - Added unit tests verifying:
     - 404 `not_found` renders `<EmptyState>` without retrying or emitting an `L-` reference.
     - 503 `content_unavailable` retries once and preserves the 10-hex server reference (`A1B2C3D4E5`).
     - A stalled first attempt times out at 8s and recovers via the quiet retry within the 15s budget.

## Verification Results

- `bun run verify:quality` (format:check, lint:ci, typecheck, vite build, check:guards): passed.
- `NODE_OPTIONS="--no-experimental-webstorage" bun run test`: 124 passed, 0 failed (1,213 tests passed; 1 opt-in live-settings file skipped).

## Remaining Data Check (Production DB)

Because Category (a) IDs (`7795d672-12e1-4717-b439-cdc18efca5c9`, `1abcc8c4-4d73-44c5-a536-4494c609bc71`) legitimately return 404 `not_found` from `menu-content` when unauthenticated, after deploying you can confirm their state in Supabase (`SELECT id, status, is_shared, deleted_at FROM public.saved_menus WHERE id IN (...)`) if those two menus are expected to be publicly shared.

---

# Owner

```markdown
I have merged the changes. However, after publishing, I encountered two issues in the live environment:

The first issue is relatively simple: you updated the error page to display "Menu not found," "This menu may have been deleted or the link is invalid," along with a "Create a new menu" button. While the content itself is fine, it is not centered. Please refer to `/Users/shiapeng/Downloads/_eatae/Menu-not-found-Eatae-12-13-2026_01_39_PM.png` for details; please adjust it so that the content is centered horizontally.

The second issue is that the underlying problem remains unresolved:

1. Let’s look at `https://eatae.xyz/menu/7795d672-12e1-4717-b439-cdc18efca5c9` and `https://eatae.xyz/menu/1abcc8c4-4d73-44c5-a536-4494c609bc71`—both are menus under the account `[redacted-account-a]`. This account has neither purchased these menus nor does it have an active subscription, yet it is still able to export them as PDFs (which is incorrect). Conversely, for another menu under the same account—`https://eatae.xyz/menu/ebf2547f-182e-4725-a12e-72245322ec71`—the PDF export function is correctly blocked by a gate. Furthermore, all three of these menu links fail to open when shared; they all result in a "Menu not found" error.
2. Additionally, following this round of fixes, accessing `https://eatae.xyz/menu` almost consistently triggers an error: "Something went wrong. Please try again." / "Something went wrong. Please try again in a moment," accompanied by a "Try again" button. The content only appears after clicking the "Try again" button. This has introduced a new issue. 3. When I log in using a new account, `[redacted-account-b]`—which is also on the Free plan—I find that for menus that haven't been purchased, the "Export to PDF" option is correctly blocked by a paywall (this is the expected behavior). The link for this menu is `https://eatae.xyz/menu/f3579efd-fe98-4d1c-9596-81d877d4013f`, and the link remains accessible when shared.
3. I am not certain whether this is an issue caused by "dirty" (corrupted/inconsistent) data, a bug, or something else. Please conduct a more in-depth root cause analysis by systematically testing the various states of a menu from the perspectives of both the owner and a guest. Once the issue is identified, please provide a fix and a plan for verification.
```

---

# Antigravity

## Root Cause Analysis

1. **"Menu not found" Page Not Centered Horizontally**

   In `src/pages/MenuView.tsx:293-306`, `<EmptyState>` is rendered without `align="center"`. By default, `src/components/EmptyState.tsx:1-30` uses `align="left"` (for card/list empty states), whereas full-page empty states such as MenuLibrary pass `align="center"`.

---

1. **Free Account ([redacted-account-a]) Can Export PDFs on 7795d672-... and 1abcc8c4-..., While ebf2547f-... Is Blocked**

   This is a backend bug combined with dormant pre-cutover data:

   - In `supabase/functions/_shared/menu-repository.ts:76-125`:
     - `purchase()` queries payments, and when 0 rows are returned, falls back to the retired legacy `menu_purchases` table (`status = 'paid'`).
     - `subscription()` queries `billing_subscriptions`, and when 0 rows are returned, falls back to the retired legacy `subscriptions` table.
   - This bypassed the CI guard in `src/__tests__/legacyPaymentReadersGuard.test.ts:10-11` because that guard only scans for `.from("menu_purchases" | "subscriptions")`, while MenuRepository uses `this.rows("menu_purchases", ...)` and `this.rows("subscriptions", ...)`.
   - Meanwhile, all frontend billing pages (`src/hooks/usePurchasedMenus.ts:16-23`, `src/hooks/useAccountPageData.ts:28-35`, AccountBilling) read only `payments` and `billing_subscriptions`.

   How this explains every account/menu behavior you saw:

   - `[redacted-account-a]` is an older account that still has dormant `status = 'paid'` rows in `menu_purchases` for `7795d672-12e1-4717-b439-cdc18efca5c9` and `1abcc8c4-4d73-44c5-a536-4494c609bc71`. The UI shows no purchased menus (reading `payments`), but `menu-content` and `authorize-menu-export` fall back to `menu_purchases` and grant reason: "paid_menu" (full recipes + unlimited clean PDF export).
   - `ebf2547f-182e-4725-a12e-72245322ec71` (same account, no legacy `menu_purchases` row) and `f3579efd-fe98-4d1c-9596-81d877d4013f` (new account [redacted-account-b], no legacy rows) have no rows in either table, so PDF export is properly gated.
   - Those fallback queries also add two wasted sequential PostgREST round-trips on every menu load for every Free/unpurchased owner.

---

1. **All Three [redacted-account-a] Links Fail When Shared ("Menu not found"), While f3579efd-... Opens**

   Live anonymous probes against `POST /functions/v1/menu-content` confirm:

   - `7795d672-12e1-4717-b439-cdc18efca5c9` → HTTP 404 `{"error":"not_found"}`
   - `1abcc8c4-4d73-44c5-a536-4494c609bc71` → HTTP 404 `{"error":"not_found"}`
   - `ebf2547f-182e-4725-a12e-72245322ec71` → HTTP 404 `{"error":"not_found"}`
   - `f3579efd-fe98-4d1c-9596-81d877d4013f` → HTTP 200 (`status: "saved"`, `is_shared: true`)

   Per `supabase/functions/_shared/resolver.ts:60-65` and `drizzle/migrations/0019_phase9_saved_menu_lifecycle.sql:59-67`:

   - `saved_menus.is_shared` defaults to `false` on creation and is reset to `false` on soft-delete or restore.
   - Signed-in owners can always open `/menu/:id` even when `is_shared = false`.
   - Guests / other accounts can open `/menu/:id` only after the owner explicitly clicks Share menu → Copy menu link (`src/components/ShareMenuPopover.tsx:67-72`), which calls `supabase.rpc("set_menu_shared", { p_menu: menuId })` to set `is_shared = true`. Copying the URL directly from the browser address bar leaves `is_shared = false`, causing guests to see "Menu not found".

---

1. **`/menu` (MenuLibrary) Fails on First Load and Succeeds After Clicking "Try again"**

   In `src/hooks/useMenuLibrary.ts:22-33` and `src/pages/MenuLibrary.tsx:45-56`:

   1. `useMenuLibrary` uses `pageQueryOptions(...)` with the default 3-second secondary timeout (`PAGE_DATA_TIMEOUT_MS = 3000`) instead of `PRIMARY_PAGE_TIMEOUT_MS` (15s).
   2. `useMenuLibrary` executes `.select("*")`, downloading the full `menu_data` and `input_data` JSONB payloads for every saved menu even though `MenuLibrary.tsx` only renders card metadata fields.
   3. `MenuLibrary.tsx` omits `primary: true` on the `menus` resource passed to `usePageDataGate`, so the page gate also times out at 3,000ms.

   On a fresh visit (cold TLS handshake + large JSONB response), the read exceeds 3 seconds and shows `<PageFailure>`. Clicking "Try again" reuses the warm HTTP/2 connection and completes within 3 seconds.

---

## Owner vs. Guest State Matrix

1. Saved, `is_shared = false`, no `payments` row, dormant `menu_purchases` row (7795d672, 1abcc8c4)
   - Owner (Free): Expected = teaser recipes, PDF blocked. Current = BUG: full recipes, PDF allowed.
   - Guest: Expected = 404, centered "Menu not found". Current = 404, left-aligned "Menu not found".
2. Saved, `is_shared = false`, no `payments` row, no legacy row (ebf2547f)
   - Owner (Free): Expected = teaser recipes, PDF blocked. Current = matches expected.
   - Guest: Expected = 404, centered "Menu not found". Current = 404, left-aligned "Menu not found".
3. Saved, `is_shared = true`, no `payments` row, no legacy row (f3579efd)
   - Owner (Free): Expected = teaser recipes, PDF blocked. Current = matches expected.
   - Guest: Expected = shared overview (mode: "none"), Save button shown. Current = matches expected.
4. Saved, active `payments` (`kind = 'menu_pass'`, `status = 'paid'`)
   - Owner (Free): Expected = full recipes, unlimited clean PDF export. Current = matches expected.
5. Saved, active `billing_subscriptions` (`home_chef` or `pro_host`)
   - Owner: Expected = full recipes, tier-quota clean PDF export. Current = matches expected.
6. Deleted (`status = 'deleted'`, `is_shared` forced `false`)
   - Owner or Guest: Expected = 404, centered "Menu not found". Current = 404, left-aligned "Menu not found".

---

## Proposed Fix

1. **Center "Menu not found" in `src/pages/MenuView.tsx:293-306`**
   - Add `align="center"` to `<EmptyState>`.
2. **Remove legacy table fallbacks in `supabase/functions/_shared/menu-repository.ts:76-125` and tighten the guard**
   - Remove the fallback query to `subscriptions` in `MenuRepository.subscription()` (read only `billing_subscriptions`).
   - Remove the fallback query to `menu_purchases` in `MenuRepository.purchase()` (read only `payments`).
   - Expand `src/__tests__/legacyPaymentReadersGuard.test.ts:10-11` so it also flags `.rows<...>("subscriptions" | "menu_purchases" | "subscription_refunds")`.
   - Important: Because `menu-repository.ts` runs inside Supabase Edge Functions, redeploy `menu-content` and `authorize-menu-export` (plus `shared-menu` and `generate-menu`) after merging.
3. **Fix `/menu` (MenuLibrary) first-load timeout in `src/hooks/useMenuLibrary.ts` and `src/pages/MenuLibrary.tsx`**
   - Change `useMenuLibrary` from `select("*")` to only the metadata columns rendered by MenuLibrary (`id`, `menu_name`, `carte_blanche_phrase`, `carte_blanche_symbol`, `dining_date`, `diners`, `location`, `budget`, `currency`, `created_at`), keeping `menu_data?` and `input_data?` optional on `LibraryMenu`.
   - Pass `PRIMARY_PAGE_TIMEOUT_MS` (and `PRIMARY_ATTEMPT_TIMEOUT_MS`) to `pageQueryOptions` in `useMenuLibrary`.
   - Add `primary: true` to the `menus` resource in `MenuLibrary.tsx`'s `usePageDataGate` call.

---

## Verification Plan

1. **Automated Unit & Guard Tests**
   - In `src/__tests__/accountPageLoading.test.tsx`:
     - Verify MenuView 404 renders `<EmptyState>` with centered classes (`text-center`, `items-center`).
     - Verify MenuLibrary does not trip `[data-page-error]` when the primary menu list read takes >3s (within the 15s primary budget).
   - In `src/__tests__/phase2Content.test.ts` (or a focused MenuRepository test):
     - Verify `MenuRepository.purchase()` only queries `payments` and never falls back to `menu_purchases`.
     - Verify `MenuRepository.subscription()` only queries `billing_subscriptions` and never falls back to `subscriptions`.
   - Verify tightened `src/__tests__/legacyPaymentReadersGuard.test.ts` passes.
   - Run `bun run verify:quality` and the full unit test suite.
2. **Database Check (Read-Only SQL in Supabase)**
   - Verify `saved_menus.is_shared`, `saved_menus.status`, and any dormant `menu_purchases` vs `payments` rows for `7795d672-...`, `1abcc8c4-...`, and `ebf2547f-...`.
3. **Live Post-Deploy Verification (After Frontend Publish + Edge Function Redeploy)**
   - Guest on unshared menu: Open `7795d672-...` in incognito → centered "Menu not found" page.
   - Owner (`[redacted-account-a]`) on all three menus:
     - Confirm Export PDF is blocked by the paywall on `7795d672-...`, `1abcc8c4-...`, and `ebf2547f-...`.
     - Click Share menu → Copy menu link on one of them, then open that link in incognito → confirm it opens as a shared overview for guests.
   - `/menu` (My Menus): Hard-reload `https://eatae.xyz/menu` in a fresh tab → confirm the menu list loads on the first try without showing "Something went wrong".

Would you like me to proceed with implementing these fixes and tests?

---

# Owner

```markdown
Read-only audit. Users do not have an `is_shared` setting, so where does this determination come from? User actions include: a) clicking the "share menu" button and then selecting "Copy menu link"; or b) simply copying the URL directly from the browser's address bar. In both cases (a and b), the copied URL is identical. Where, then, does `is_shared = false` originate?
```

---

# Antigravity

`is_shared` is a per-menu boolean column on `public.saved_menus` (not a user-level setting), and it is invisible in the URL. Both action (a) and action (b) produce the exact same URL (`https://eatae.xyz/menu/<menuId>`), but only action (a) mutates the database to set `is_shared = true`.

## Where is_shared = false Originates

1. **Every newly generated menu starts with `is_shared = false` (DB column default)**
   - In `drizzle/migrations/0008_phase2_protected_recipe_repository.sql:32-34`:

     ```sql
     ALTER TABLE public.saved_menus ADD COLUMN IF NOT EXISTS is_shared boolean NOT NULL DEFAULT false;
     COMMENT ON COLUMN public.saved_menus.is_shared IS 'Explicit owner consent to public overview; never exposes recipes or input_data.';
     ```

   - `finish_generation_request` (`drizzle/migrations/0015_phase3_generation_provenance.sql:10`) inserts into `saved_menus` without specifying `is_shared`, so every generated menu gets the default false.
   - `clone_shared_menu` (`drizzle/migrations/0013_phase2_clone_private_input_boundary.sql:17-18`) explicitly inserts `is_shared = false` for cloned menus.
2. **Soft-delete and restore both force `is_shared = false` (DB trigger)**
   - In `drizzle/migrations/0041_p2_wp05_payment_cutover.sql:235-271`, the `menu_lifecycle_guard` trigger sets `NEW.is_shared := false` whenever a menu is soft-deleted (`saved` -> `deleted`) or restored (`deleted` -> `saved`).
3. **Existing menus created before migration 0008 were backfilled to false**
   - Adding `NOT NULL DEFAULT false` set `is_shared = false` on all pre-existing `saved_menus` rows.

---

## Why Action (a) vs. Action (b) Behave Differently Despite Having the Identical URL

| User Action                               | URL Produced                  | Database Side Effect                                                                                                                                                                                                                 | Result When Opened by a Guest / Another Account                                                                               |
| ----------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| (a) Click "Share menu" → "Copy menu link" | `https://eatae.xyz/menu/<id>` | `src/components/ShareMenuPopover.tsx:67-72` calls `supabase.rpc("set_menu_shared", { p_menu: menuId })`, which runs `UPDATE saved_menus SET is_shared = true ...` (`drizzle/migrations/0019_phase9_saved_menu_lifecycle.sql:59-67`). | 200 OK — `resolver.ts` sees `menu.isShared === true` and returns the public overview.                                         |
| (b) Copy URL from browser address bar     | `https://eatae.xyz/menu/<id>` | None — `saved_menus.is_shared` remains false.                                                                                                                                                                                        | 404 Not Found — `supabase/functions/_shared/resolver.ts:62-65` checks if `(!owner && !menu.isShared)` return `unavailable()`. |

Meanwhile, when the owner opens `/menu/<id>` while signed in, `supabase/functions/_shared/resolver.ts:62` short-circuits on `owner === true` and never requires `is_shared = true`. That is why an unshared menu URL looks completely valid to the owner in the address bar, yet returns "Menu not found" to everyone else until action (a) is performed.

---

# Owner

```markdown
From the perspective of a design system, conduct a comprehensive review and critical assessment of the necessity of action (a), and produce a read-only report.
```

---

# Antigravity

## 1. Executive Verdict

The underlying privacy goal of action (a) (explicit consent before exposing a menu publicly) is defensible, but the current interaction design is a design-system anti-pattern.

Right now, action (a) ("Share menu → Copy menu link") hides a permanent, invisible, one-way privacy state transition (`is_shared`: `false` → `true`) inside a button labeled like a passive clipboard copy, while giving the private and public states the exact same URL. That combination guarantees user confusion—and directly produced the "works for me, broken for my recipient" bug you just experienced.

---

## 2. Why Action (a) Exists Today (Arguments For Keeping Explicit Consent)

1. **Privacy-by-Default & Legal Alignment**
   - Eatae's Privacy Policy states that generated menus are "associated with your account and treated as your personal information" and that "Public menu URLs [are] available while you share the menu."
   - Shared menus expose dining location and date not only in the page body, but also in Open Graph crawler tags (`menu-og`) for link previews (WeChat, iMessage, Slack, X). `src/components/ShareMenuPopover.tsx:155` explicitly discloses this ("The public link and preview show your dining location and date.").
   - Requiring an affirmative user action before exposing personal metadata to anonymous requests and link-preview bots is standard GDPR/PIPL/CCPA privacy-by-default practice.
2. **Architecture Invariant**
   - The repo's architecture rules (`AGENTS.md`) and DB schema (`drizzle/migrations/0008_phase2_protected_recipe_repository.sql:32-34`) explicitly codify `is_shared` as owner consent before `menu-content`, `shared-menu`, `menu-og`, and `clone_shared_menu` allow non-owner reads.

---

## 3. Design System Critique: Why the Current Implementation Fails

Evaluated against core design-system and usability heuristics:

### A. Broken Mental Model — Identical URL, Different Access Semantics

- Both the private owner view and the public shared view use `https://eatae.xyz/menu/<menuId>`.
- Users have a deeply ingrained browser mental model: a URL in the address bar is shareable as-is. Because the owner is signed in, `/menu/<menuId>` always loads for them regardless of `is_shared`, giving zero signal that the URL in the address bar is actually private.
- When a user sends the address-bar URL, the recipient gets "Menu not found"—an opaque 404 that looks like a broken link or system outage rather than an unshared private document.

### B. Hidden Side Effect Disguised as a Read-Only Action

- In `src/components/ShareMenuPopover.tsx:67-72`, "Copy menu link" silently executes `supabase.rpc("set_menu_shared", { p_menu: menuId })`.
- From a design-system standpoint, "Copy X" is a pure, non-destructive clipboard utility—it should never silently mutate server-side privacy permissions without stating so.
- Even the disclosure text ("The public link and preview show your dining location and date.") reads as if the link is already public, rather than informing the user that clicking the button will make it public.

### C. Zero Visibility of System Status

- Neither `MenuView` nor `MenuLibrary` displays whether a menu is currently Private or Shared.
- After soft-deleting and restoring a paid menu, `menu_lifecycle_guard` silently resets `is_shared` back to `false` (`drizzle/migrations/0041_p2_wp05_payment_cutover.sql:262`), with no UI indication that previously shared links have been turned off.

### D. No Reversibility (Violation of User Control & Freedom)

- Action (a) is one-way: there is no unshare RPC or toggle in the UI. Once a user clicks "Copy menu link", the only way to stop sharing is to delete the menu—which creates a mismatch between user intent ("make this private again") and available controls.

---

## 4. Architectural & Design Options Compared

| Option                                                                                              | How It Works                                                                                                                                                                                                                              | Strengths                                                                                                                                                                    | Weaknesses / Trade-offs                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Remove action (a)**<br>(Unlisted-by-default capability URL)                                    | Any `/menu/:uuid` is readable by anyone who has the 122-bit random UUID (overview only; recipes & input_data stay owner-only).                                                                                                            | Eliminates the address-bar vs. Share-button mismatch completely; zero hidden state; simplest mental model (like unlisted Loom/Figma/Notion links).                           | Relaxes strict privacy-by-default: dining location + date become readable if the URL leaks (browser history, Referer, logs, crawlers). Requires updating Privacy Policy & `AGENTS.md` rule. |
| **2. Keep explicit consent, make state & control explicit**<br>(Recommended if keeping `is_shared`) | Surface a clear Private / Shared status badge and an explicit "Public link" toggle (with ability to turn sharing off) inside `ShareMenuPopover`. When private, the primary button says "Enable & copy link" (or toggle first, then copy). | Preserves privacy-by-default and Privacy Policy compliance; eliminates invisible state; adds reversibility ("Stop sharing"); zero breaking URL changes.                      | Address-bar copy on a private menu still returns 404 to guests (though now the Private badge explains why).                                                                                 |
| **3. Distinct private vs. public URLs**<br>(`/menu/:id` vs. `/s/:shareToken`)                       | Owner views `/menu/:id` (always private); sharing mints a revocable `/s/:shareToken` link.                                                                                                                                                | Completely separates private identity from public capability; supports link revocation/rotation without deleting the menu; makes it visually obvious which URL is shareable. | Highest implementation & migration cost (must keep existing `/menu/:id` shared links working or redirected).                                                                                |

---

## 5. Recommendation

The current design sits in the worst middle ground: it pays the full UX cost of explicit sharing (broken address-bar links) without delivering the UX benefits of explicit sharing (visible Private/Shared status, clear publish language, and the ability to unshare).

Choose one of two coherent directions depending on your product's privacy posture:

- **If Eatae treats menus as private personal documents (current Privacy Policy):** Keep `is_shared`, fix the design system via Option 2—surface a Private / Shared status indicator, separate or clearly label the publish action, and add a Stop sharing toggle.
- **If Eatae treats menu overviews as inherently shareable cards (recipes & budget/inputs remain strictly private):** Adopt Option 1—remove the `is_shared` gate for overview reads so both action (a) and action (b) work identically, and update the Privacy Policy and `AGENTS.md` to reflect unlisted-by-UUID overview links (while optionally keeping `menu-og` crawler previews opt-in or minimal).

---

# Owner

```markdown
So, let’s put together a "system design" read-only report from a technical perspective to analyze what gaps still exist for `eatae`.
```

---

# Antigravity

Below is a prioritized technical audit of the architectural, reliability, security, and operational gaps currently present in eatae, grounded in the repository and live probes.

---

## P0 — Critical Correctness & Security

### 1. Billing / Entitlement Split-Brain (Active vs. Dormant Legacy Tables)

- **Where:** `supabase/functions/_shared/menu-repository.ts:76-125` vs. `src/hooks/usePurchasedMenus.ts:16-23`, `src/hooks/useAccountPageData.ts:28-35`, and `src/__tests__/legacyPaymentReadersGuard.test.ts:10-11`.
- **Gap:** All frontend billing surfaces read exclusively from the active neutral tables (`payments`, `billing_subscriptions`), but `MenuRepository.purchase()` and `MenuRepository.subscription()` (used by `menu-content` and `authorize-menu-export`) still fall back to the retired legacy tables (`menu_purchases`, `subscriptions`) when the neutral tables return 0 rows. The CI guard missed this because its regex only matches `.from(...)`, not `this.rows(...)`.
- **Impact:**
  - Older accounts with dormant pre-cutover `menu_purchases` / `subscriptions` rows receive unauthorized full recipes and unlimited PDF exports while their Billing and Purchased Menus pages show Free / no purchases.
  - Every Free/unpurchased owner request incurs 2 extra sequential PostgREST queries against dormant tables.

---

## P1 — Architecture, Reliability & Deployment Safety

### 2. Edge Function Gateway Config Drift (`supabase/config.toml`)

- **Where:** `supabase/config.toml` vs. `supabase/functions/`.
- **Gap:** 6 of 24 deployed Edge Functions are missing from `supabase/config.toml`: `menu-content`, `authorize-menu-export`, `admin-menu-content`, `delete-account`, `export-menu`, and `submit-feedback`.
- **Impact:** `menu-content` must allow anonymous requests (`verify_jwt = false`) for shared menus, and currently works only because of dashboard/manual deployment state. Any clean CLI deploy from `config.toml` would default `menu-content` to `verify_jwt = true` and break all guest/shared menu links. Conversely, authenticated-only functions missing from `config.toml` lack explicit declared gateway policy.

### 3. Page Timeout Budget Mismatches & Over-Fetching on Primary Reads

- **Where:** `src/hooks/useMenuLibrary.ts:22-33`, `src/pages/MenuLibrary.tsx:45-56`, `src/hooks/usePurchasedMenus.ts:13-25`, and `src/lib/pageData.ts:13-45`.
- **Gap:**
  - Every `pageQueryOptions(...)` hook in `src/hooks/` defaults to the 3-second secondary timeout (`PAGE_DATA_TIMEOUT_MS`), including primary page content like `/menu` (`MenuLibrary`) and `/account/purchased-menus`.
  - `MenuLibrary.tsx` omits `primary: true` in `usePageDataGate`, enforcing a hard 3s cutoff even on cold TLS connections (observed live latency: 1.6–3.75s).
  - `useMenuLibrary` executes `.select("*")`, transferring full `menu_data` and `input_data` JSONB blobs for every saved menu even though `MenuLibrary.tsx` only renders card metadata.
  - `boundedPageRead` races against `setTimeout` without an `AbortSignal`, so timed-out fetches continue running in the background instead of aborting cleanly.
- **Impact:** Frequent first-load `<PageFailure>` errors on `/menu` (and potentially `/account/purchased-menus` on slower networks) that mysteriously succeed on clicking "Try again" once HTTP/2 keep-alive is warm.

### 4. Sequential PostgREST Fan-Out Inside `menu-content` & `authorize-menu-export`

- **Where:** `supabase/functions/menu-content/index.ts`, `supabase/functions/_shared/menu-runtime.ts:15-27`, `supabase/functions/_shared/resolver.ts:54-130`, and `supabase/functions/_shared/menu-content-service.ts:12-52`.
- **Gap:** A signed-in owner read performs up to 5–7 sequential HTTP round-trips inside the Edge Function (`/auth/v1/user` → `saved_menus` → `app_settings` + `payments` (+ legacy fallback) → `billing_subscriptions` (+ legacy fallback) → `menu_recipes`), with no single-RPC read aggregation.
- **Impact:** High tail latency (especially on cold starts or cross-region traffic), pushing requests close to client/edge timeout ceilings and driving intermittent `L-` timeout errors.

### 5. Incomplete Sharing State Model & Redundant Public Endpoint

- **Where:** `src/components/ShareMenuPopover.tsx:67-72`, `drizzle/migrations/0019_phase9_saved_menu_lifecycle.sql:59-67`, and `supabase/functions/shared-menu/index.ts`.
- **Gap:**
  - `is_shared` has no UI visibility (Private vs. Shared), no revocation path (unshare RPC) other than deleting the menu, and shares the exact same URL (`/menu/:id`) for private and public states.
  - `supabase/functions/shared-menu` duplicates `menu-content`'s anonymous read path with zero callers in `src/`, increasing surface area and drift risk.

---

## P2 — Operability, Observability & Maintainability

### 6. Opaque Client-Side Error References (`L-XXXXXXXX`)

- **Where:** `src/lib/serviceErrors.ts:49-78` and `src/components/PageDataBoundary.tsx:83-113`.
- **Gap:** Any error without a JSON `reference` field (network drop, `page_data_timeout`, gateway 502/504, or non-503 HTTP 4xx) collapses into a synthetic client-only `L-XXXXXXXX` code that has no server log entry. Aside from `MenuView.tsx`, page-level query failures in `MenuLibrary` / account pages surface generic errors without structured diagnostics.
- **Impact:** Hard to distinguish client timeouts, gateway 5xx, CORS/network blocks, and 4xx logic bugs from user-reported reference codes alone.

### 7. Dual Migration Directories & Local Test Runtime Drift

- **Where:** `supabase/migrations/` (44 files) vs. `drizzle/migrations/` (62 files); `package.json` test scripts.
- **Gap:**
  - Active schema definitions are split across two migration directories (`supabase/migrations` for historical baseline, `drizzle/migrations` for all current RPCs/triggers/tables), increasing audit and deployment friction.
  - Running `bun run test` on Node 25+/26 fails in 11 jsdom test files due to Node's built-in experimental `localStorage` conflicting with jsdom unless `NODE_OPTIONS="--no-experimental-webstorage"` is set.

---

## P3 — UI Consistency

### 8. Full-Page Empty State Alignment

- **Where:** `src/pages/MenuView.tsx:293-306`.
- **Gap:** `<EmptyState>` omits `align="center"`, leaving the full-page "Menu not found" screen left-aligned while `MenuLibrary`'s full-page empty state is centered.

---

## Suggested Priority Order for Execution

1. **Immediate (P0 + P1 quick wins):**
   - Remove dormant `menu_purchases` / `subscriptions` fallbacks from `menu-repository.ts`, tighten `legacyPaymentReadersGuard.test.ts`, and redeploy Edge Functions.
   - Add missing functions (especially `menu-content` with `verify_jwt = false`) to `supabase/config.toml`.
   - Fix `useMenuLibrary` (narrow column select, `PRIMARY_PAGE_TIMEOUT_MS`, `primary: true` in `MenuLibrary.tsx`) and center `<EmptyState align="center">` in `MenuView.tsx`.
2. **Next (P1 architecture):**
   - Decide on the sharing model (explicit Private/Shared toggle + unshare vs. unlisted-by-UUID) and retire unused `supabase/functions/shared-menu`.
   - Consolidate `menu-content` DB reads into a single service-only RPC to cut latency from 5–7 hops to 1–2 hops, and wire `AbortSignal` into `boundedPageRead`.
3. **Follow-up (P2 hygiene):**
   - Add structured failure logging / telemetry for client timeouts vs. gateway errors, and document/guard the Node test runtime flag.
