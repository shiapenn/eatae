## Plan

1. **Manifesto content height & title clipping** (`src/components/Manifesto.tsx`)
   - The article uses `flex-1 min-h-0 overflow-y-auto` and `justify-center`, which on shorter viewports clips the "Manifesto" header and forces a vertical scrollbar.
   - Switch the article to natural height (remove forced flex-centering), let the outer container handle scroll, and reduce the top spacer so the title is always visible. Keep close button anchored at the bottom.

2. **Manifesto close icon hover color**
   - Currently `text-muted-foreground hover:text-foreground` with `hover:bg-muted`. On the aura-backed transparent background, `bg-muted` can read incorrectly. Align with the rest of the app's icon-button pattern: use `hover:text-charcoal` (or `text-foreground`) without a filled hover background, or use `hover:bg-accent hover:text-accent-foreground` to match the dropdown/icon-button convention. Verify against tokens before applying.

3. **UserDropdown "Give Feedback" icon color** (`src/components/UserDropdown.tsx`)
   - The `MessageSquareHeart` icon currently has `text-gold`, while Settings and CreditCard inherit the default item color. Remove `text-gold` from the icon so it matches the others. (The text label can keep its default color too — earlier gold styling on the label should also be removed for consistency.)

## Technical details

- Files to change: `src/components/Manifesto.tsx`, `src/components/UserDropdown.tsx`.
- No token, business-logic, or i18n changes.
- Token-based classes only.
