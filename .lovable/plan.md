# Audit of Interaction Consistency Plan + Delete Account Regression Fix

## A. Audit verdict against the original plan

| Plan item | Status | Notes |
|---|---|---|
| Add `iconAction`, `navLink`, `linkMuted` variants | ✅ Done | Present in `button.tsx` |
| Universal `active:scale-[0.99]` micro-press on remaining variants | ❌ **Missed** | Only `hero` / `gold` have press feedback; `default`, `secondary`, `outline`, `destructive`, `ghost`, `minimal`, `elegant` still lack it |
| Adopt `iconAction` on Share / Regenerate / Feedback thumbs / close-X | ✅ Done | |
| Replace ShareMenuPopover hand-rolled item buttons with `DropdownMenuItem` | ❌ **Missed** | Lines 79–102 still use raw `<button class="hover:bg-stone/5">`, so item-hover surface still diverges from `UserDropdown` (`bg-accent`) |
| `AppHeader` Menu / Pricing → `navLink` | ✅ Done | |
| Mobile Drawer nav items use `navLink` | ✅ Done | (rendered via shared `NavLinks` component) |
| `LegalFooter` legal/support → `linkMuted asChild` | ✅ Done | |
| `LanguageDropdown` trigger uses `linkMuted` | ✅ Done | |
| Token cleanup: interactive copy → `text-stone`, helpers → `text-muted-foreground` | ⚠️ **Partial** | `LegalFooter` still uses `text-muted-foreground` for the bullet separators and copyright (acceptable: non-interactive), but `AppHeader` "Log in" ghost button still has hand-rolled `text-stone hover:text-charcoal` instead of leaning on `navLink` / a shared token. Acceptable but worth aligning. |

## B. Delete Account regression — root cause

`DeleteAccountSection.tsx` was **not in the plan's modified-files list and was not edited**. The button is `variant="destructive"`. The existing `destructive` variant in `button.tsx` is:

```
border border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground
```

That is an **outline-only** style with no fill and no `disabled:` rule beyond the global `disabled:opacity-50 disabled:pointer-events-none`. Two problems combine:

1. **Visual ambiguity**: at rest the button is a faint red outline on ivory. With `disabled:opacity-50` it dims further; the user cannot tell "disabled by subscription" from "enabled but subtle". They report it as "not clickable" because it does not look interactive.
2. **Real disabled path**: For any user whose `subscriptions.tier !== 'free'` and `status === 'active'` (or who is in a cancel-grace window), `calculateDeletionState` returns `enabled: false` → `disabled` is set → `pointer-events-none` is applied → genuinely unclickable. This is by design but indistinguishable from the visual issue above.

Either way the fix is the same: give the destructive variant an unambiguous filled appearance and an explicit disabled treatment, plus a small UX hint when the disabled-by-subscription path fires.

## C. Remediation plan

### C1. Fix `destructive` variant (resolves Delete Account)

In `src/components/ui/button.tsx`, replace the `destructive` line with a filled, accessible style and explicit disabled tokens:

```ts
destructive:
  "bg-destructive text-destructive-foreground hover:bg-destructive/90 " +
  "active:scale-[0.99] disabled:bg-destructive/30 disabled:text-destructive-foreground/70",
```

This makes the enabled state obviously clickable and the disabled state obviously inert — so the Free-plan user sees a solid red button (clickable) and the active-subscriber sees a desaturated muted version (clearly not).

### C2. Add universal press feedback

Append `active:scale-[0.99]` to: `default`, `secondary`, `outline`, `ghost`, `minimal`, `elegant`. Skip: `link`, `linkMuted`, `navLink`, `iconAction` (already has `active:bg-stone/20`).

### C3. Finish `ShareMenuPopover` item migration

Replace the two raw `<button>` elements (lines 79–102) with `DropdownMenuItem` from `@/components/ui/dropdown-menu` so item-hover uses the shared `bg-accent` surface — matching `UserDropdown` exactly. Wrap the popover content body in a `DropdownMenu`-compatible structure or, simpler, refactor `ShareMenuPopover` to use `DropdownMenu` instead of `Popover` (preferred — it already behaves like a menu). Keep the `Tooltip` + `iconAction` trigger.

### C4. Surface a tooltip on disabled Delete button

In `DeleteAccountSection.tsx`, wrap the disabled Delete button in a `Tooltip` that shows `deletionState.message` when hovered/focused. The user discovers *why* it's not clickable instead of assuming a bug. Only attach the tooltip when `!deletionState.enabled && deletionState.message`.

### C5. Token alignment in `AppHeader`

Replace the hand-rolled "Log in" ghost button classes (`font-serif text-stone hover:text-charcoal text-sm h-9`) with `variant="navLink"` styling-by-default, or accept it as ghost but drop the redundant color overrides — `ghost` already inherits `hover:text-accent-foreground`. Cosmetic only.

## D. Verification checklist

1. `/account/settings` as Free-plan user → Delete button is solid red, hover darkens, click opens the feedback dialog.
2. Same page as active Pro/Lite subscriber → button is muted red, cursor not-allowed, tooltip explains end-date.
3. Press any `default`/`secondary`/`outline`/`ghost`/`minimal`/`elegant`/`destructive` button → 1px scale-down feedback.
4. Open Share popover on Menu Details → item hover surface identical to User dropdown items.
5. `bunx vitest run` — all 48 tests green.

## E. Files to modify

- `src/components/ui/button.tsx` — rewrite `destructive`, add `active:scale-[0.99]` to listed variants.
- `src/components/account/DeleteAccountSection.tsx` — wrap disabled state in `Tooltip`.
- `src/components/ShareMenuPopover.tsx` — convert items to `DropdownMenuItem` (or refactor container to `DropdownMenu`).
- `src/components/AppHeader.tsx` — minor: drop redundant color overrides on Log-in ghost button.

No backend, schema, i18n, or business-logic changes.
