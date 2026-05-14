# Interaction Consistency Audit & Remediation Plan

## 1. Findings (concrete inconsistencies)

### A. Icon buttons in the same row disagree
Menu Details action bar — three icons rendered side-by-side use three different hover languages:

| Icon | File | Hover spec |
|---|---|---|
| Thumbs up/down | `MenuFeedback.tsx:203,213` | `text-stone → text-foreground`, `bg-muted` |
| Share | `ShareMenuPopover.tsx:66` | `text-stone → text-foreground`, `bg-muted` |
| Re-generate | `menu-output/MenuActionsBar.tsx:97` | `text-stone → text-gold`, `bg-gold/5` |

Result: Re-generate flashes gold; Share/Feedback flash neutral. Visually fragmented in the same hitbox row.

Other icon-button styles in the codebase also vary (some use `hover:text-charcoal`, some `hover:text-gold`, some no `bg`). There is **no shared `icon` variant** in `button.tsx` — every caller hand-rolls the classes.

### B. Header nav buttons lack states
`AppHeader.tsx:67–88` "Menu" / "Pricing" are bare `<button>` elements:
- Active state = `text-foreground font-semibold` (font-weight shift causes 1px layout reflow).
- No focus-visible ring, no active-press feedback, no underline/indicator, no padding hitbox beyond `py-2`.
- Does not match the focus ring contract used by `<Button>` elsewhere.

### C. Footer text links inconsistent with nav
`LegalFooter.tsx` and `LanguageDropdown.tsx` use `text-muted-foreground hover:text-foreground` — different token than header (`text-stone hover:text-charcoal`). `text-stone` and `text-muted-foreground` actually resolve to the same HSL today, but two aliases for one purpose invites drift.

Active state in footer = `text-primary font-medium` (gold + weight); active state in header = `text-foreground font-semibold` (ink + heavier weight). Two different "selected link" languages.

### D. EN language selector
`LanguageDropdown.tsx` is already a Radix `DropdownMenu` (chevron + items) — works correctly. Issue is purely visual parity: trigger uses `text-xs text-muted-foreground`, while neighboring footer links use the same color but no chevron. After unifying tokens (item C) it will read as the same family.

### E. Button variants — micro-state coverage
`button.tsx` audit:
- `default`, `secondary`, `ghost`, `link`, `outline`: no `active:` scale, no explicit `disabled` color (relies on global `disabled:opacity-50`).
- `hero`, `gold`, `minimal`, `elegant`: have hover but `hero`/`gold` are the only ones with `active:scale-[0.98]`. `minimal`/`elegant` and shadcn defaults have no press feedback.
- Focus ring exists on the base (`focus-visible:ring-ring`) — good, keep.

### F. Dropdown items
`UserDropdown.tsx` items rely on shadcn `DropdownMenuItem` defaults (`focus:bg-accent focus:text-accent-foreground`). `ShareMenuPopover.tsx:78–101` re-implements its own item shell (`hover:bg-stone/5`) instead of using `DropdownMenuItem`. Two different item hover surfaces.

---

## 2. Target system (single source of truth)

### 2.1 Add three new `Button` variants in `src/components/ui/button.tsx`

```ts
// Icon button — used for Share, Regenerate, Feedback thumbs, future toolbar icons
iconAction:
  "text-stone hover:text-charcoal hover:bg-stone/10 active:bg-stone/20 " +
  "disabled:text-stone/40 disabled:hover:bg-transparent rounded-md",

// Header / footer text nav link
navLink:
  "h-9 px-2 font-serif text-sm text-stone hover:text-charcoal " +
  "data-[active=true]:text-charcoal data-[active=true]:after:scale-x-100 " +
  "relative after:absolute after:left-2 after:right-2 after:bottom-1 " +
  "after:h-px after:bg-gold after:scale-x-0 after:origin-left " +
  "after:transition-transform after:duration-200",

// Inline secondary text link (legal footer items)
linkMuted:
  "h-auto p-0 text-xs text-stone hover:text-charcoal underline-offset-4 hover:underline " +
  "data-[active=true]:text-gold data-[active=true]:font-medium",
```

Add base micro-interaction to all variants: `active:scale-[0.99]` (skip on `link`/`linkMuted`/`navLink` since those don't translate). All variants already inherit `focus-visible:ring-ring` from base — keep.

### 2.2 Adopt across the codebase

| Component | Change |
|---|---|
| `ShareMenuPopover.tsx` | Trigger → `variant="iconAction" size="icon"`. Items → use `DropdownMenuItem` (drop the hand-rolled `<button>`). |
| `MenuFeedback.tsx` (thumbs up/down) | → `variant="iconAction"`, keep selected/active overlay (gold tint when rated). |
| `MenuActionsBar.tsx` (regenerate) | → `variant="iconAction"`. Removes the gold-on-hover anomaly. |
| `MenuFeedback.tsx:270` (close X) | → `variant="iconAction" size="icon"` (small). |
| `AppHeader.tsx` Menu/Pricing buttons | → `<Button variant="navLink" data-active={...}>`. Removes the font-weight reflow; gives focus-ring + animated underline. |
| `LegalFooter.tsx` legal/support links | → `<Button asChild variant="linkMuted" data-active={...}>` wrapping `<Link>`. One token (`text-stone`) instead of `text-muted-foreground`. |
| `LanguageDropdown.tsx` | Trigger uses `variant="linkMuted"` so chevron + label visually match neighboring footer links. |
| `UserDropdown.tsx` | Already uses `DropdownMenuItem` — no code change; verify icon color is `currentColor` (it is). |
| `Drawer` (mobile menu) nav buttons | Use `variant="navLink"` with vertical alignment override. |

### 2.3 Token cleanup

`text-muted-foreground` and `text-stone` currently resolve to the same value but live as two aliases. Decide once: **use `text-stone` for interactive text** (header, footer, nav, icon-buttons), reserve `text-muted-foreground` for non-interactive helper copy (form hints, captions). Rip-and-replace in the files touched above; no global token redefinition needed.

---

## 3. Verification checklist

After implementation, sweep every page and confirm:

1. Hover on Share, Regenerate, Thumbs-up, Thumbs-down in the Menu Details action row → identical color shift, identical bg pill, identical radius.
2. Header Menu/Pricing → underline animates in on hover, persists when active; no font-weight jump.
3. Footer Terms/Privacy/Cookies/AI Disclaimer/Refund/Support/EN → identical typography, identical hover color, identical underline behavior; active route highlighted in gold.
4. Tab through every interactive element → consistent gold focus ring (`ring-ring`).
5. Dropdown items (User menu, Share popover) → identical hover surface (`bg-accent`).
6. Disabled buttons → no hover bg flash, no scale, opacity matches.
7. Run `bunx vitest run` — snapshot/test suite still green.

---

## 4. Files to modify

- `src/components/ui/button.tsx` — add `iconAction`, `navLink`, `linkMuted` variants + universal `active:scale`.
- `src/components/ShareMenuPopover.tsx` — adopt `iconAction` + `DropdownMenuItem`.
- `src/components/MenuFeedback.tsx` — adopt `iconAction` for thumbs and close.
- `src/components/menu-output/MenuActionsBar.tsx` — adopt `iconAction` for regenerate; remove gold hover.
- `src/components/AppHeader.tsx` — replace bare nav `<button>`s with `Button variant="navLink"`; same in mobile drawer.
- `src/components/legal/LegalFooter.tsx` — links → `Button variant="linkMuted" asChild`.
- `src/components/LanguageDropdown.tsx` — trigger → `linkMuted` styling.

No backend, i18n, schema, or business-logic changes. Pure presentation layer.
