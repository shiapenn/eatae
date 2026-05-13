# Usability & Visual Consistency Pass

Focused on six related issues around the global aura, dropdown menu, button states, and disabled inputs.

## 1. Soften the global aura (Issues #1 & #6)

`src/components/effects/AppAuraBackground.tsx` currently paints a 35% gold core + 25% primary core that meet at the cursor. Both stops resolve to **the same gold token** (`--gold` and `--primary` both alias `--brand-gold-500`), so they stack to ~52% effective alpha at the center — strong enough to wash out body copy that uses `text-stone` / `text-muted-foreground` / `text-stone/X`.

Changes (single file, tokens at top):

- Lower center intensity:
  - `primaryCore`: `0.35` → `0.18`
  - `primaryMid`: `0.18` → `0.10`
  - `primarySoft`: `0.06` → `0.03`
  - `secondaryCore`: `0.25` → `0.10`
  - `secondaryMid`: `0.12` → `0.05`
- Push the falloff outward and add a soft inner plateau so the brightest pixel is no longer directly under the cursor:
  - Primary stops: `0% → 15% → 40% → transparent 75%`
  - Secondary stops: `0% → 30% → transparent 70%`
- Add a `filter: blur(40px)` on the aura div for a softer, less granular gradient (cheap; layer is `pointer-events:none`, fixed, single repaint per frame).
- Keep the existing `prefers-reduced-motion` static fallback — apply the new alpha values there too.

No semantic-token changes; the aura still references `--gold` / `--primary`.

## 2. Dropdown menu hover & color (Issue #2)

`src/components/UserDropdown.tsx`:

- Remove the `text-primary focus:text-primary` override on the **Give Feedback** item so it inherits the same `text-foreground` / `focus:text-accent-foreground` as the other items. Keep the `MessageSquareHeart` icon; if a subtle accent is still desired, color only the icon (`text-gold`), not the label.

For the "hover only works after re-opening" bug: this is the known Radix behavior where the first pointer position on open doesn't dispatch a `pointermove`, so no item gets focus until the user moves the cursor. Adding `modal={false}` to `<DropdownMenu>` and letting Radix manage focus normally is not enough on its own. The reliable fix is to pass `onCloseAutoFocus={(e) => e.preventDefault()}` on `<DropdownMenuContent>` *and* ensure no ancestor sets `pointer-events:none` while the menu is open. Concretely:

- Add `modal={false}` to `<DropdownMenu>` in `UserDropdown.tsx`.
- Add `onCloseAutoFocus={(e) => e.preventDefault()}` to `<DropdownMenuContent>`.
- Verify in browser that the first hover after opening highlights the item.

If the bug persists after this, the next step is to check whether `Sonner`/`Toaster` siblings are introducing `pointer-events` conflicts, but no change there yet.

## 3. Hero CTA & disabled Email — layering vs. contrast (Issue #3)

Confirmed via code read:

- `Hero.tsx` CTA uses `<Button variant="hero">` → `bg-charcoal text-ivory` (opaque). Aura cannot render *above* it; what the user sees is the **adjacent ivory body bg taking the gold tint**, making the dark button feel "sunken into" a glowing field. Fix is contrast, not z-index:
  - Add a soft surface ring around the CTA: wrap the existing Button in a div with `rounded-md ring-1 ring-charcoal/10` — no visual change to the button itself, just a subtle edge so it reads as a discrete control over the aura.
  - No z-index change.
- `AccountSettings.tsx` disabled Email field is already `bg-muted` after the previous pass, but `--muted` = `--brand-stone-200` (very light) and `text-stone` foreground is also light → low contrast on top of an aura tint. Fix:
  - Switch the disabled value text from `text-stone` to `text-muted-foreground` (the dedicated paired token).
  - Keep `bg-muted`; with the softer aura from §1 it will read correctly.

No actual layering bug exists — `AppAuraBackground` is correctly fixed at `z-index: -1` inside the `#root` stacking context.

## 4. Destructive button hover (Issue #4)

`src/components/ui/button.tsx` `destructive` variant:

```
border border-destructive text-destructive
hover:bg-destructive/90 hover:text-primary-foreground
```

`--primary-foreground` = `--neutral-ink-on-gold` (near-black). On hover the label becomes **dark text on dark red bg** — the exact bug the user reported on "Delete your account".

Fix: use the dedicated paired token.

```
hover:bg-destructive hover:text-destructive-foreground
```

`--destructive-foreground` = `--neutral-white` (light) → white-on-red on hover. Single edit in `button.tsx`; affects every destructive button consistently.

## 5. Interactive-state audit (Issue #5)

Quick audit of the `buttonVariants` cva and ad-hoc button class strings for token-pairing mismatches. Findings to fix in this pass:

| Location | Current | Issue | Fix |
|---|---|---|---|
| `button.tsx` `destructive` | `hover:text-primary-foreground` | wrong pair (gold-fg over red) | `hover:text-destructive-foreground` (see §4) |
| `button.tsx` `hero` | `bg-charcoal text-ivory hover:bg-charcoal/90` | OK, but no focus ring color hint | leave (no user complaint) |
| `button.tsx` `gold` | `border text-charcoal ... hover:bg-gold/80` | missing `bg-gold` and `border-gold` — relies on inherited border color | add `bg-gold border-gold` so resting state matches its name |
| `UserDropdown` Give Feedback | `text-primary focus:text-primary` | inconsistent with siblings | remove override (see §2) |
| `AccountSettings` disabled Email text | `text-stone` over `bg-muted` | unpaired tokens | `text-muted-foreground` (see §3) |

No other components flagged in this pass; deeper audit (modals, badges, inputs focus states) is out of scope here and can be a follow-up if desired.

## Files touched

- `src/components/effects/AppAuraBackground.tsx` (alpha + stops + blur)
- `src/components/UserDropdown.tsx` (modal=false, onCloseAutoFocus, drop text-primary override)
- `src/components/Hero.tsx` (wrap CTA with ring)
- `src/pages/AccountSettings.tsx` (disabled Email → text-muted-foreground)
- `src/components/ui/button.tsx` (destructive hover, gold variant fill)

No changes to `index.css`, `tokens/primitives.css`, business logic, i18n strings, or routing.

## Verification

After implementing: load `/`, `/account/settings`, `/pricing`; move cursor across the page to confirm body text remains legible against the softer aura; open the avatar dropdown and confirm the first hover highlights an item and "Give Feedback" matches the others; hover the destructive button on Account Settings to confirm white-on-red.
