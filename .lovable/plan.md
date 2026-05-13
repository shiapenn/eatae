## Plan

1. **Rebalance the global background tokens and aura blend**
  - Review `src/index.css` and `src/tokens/primitives.css` together and adjust the semantic contrast pairings that are currently too close once the aura is visible behind the page.
  - Keep the aura as the bottom-most layer, but reduce its effective contrast pressure by lightening the perceived center and tightening where the strongest glow is allowed to sit.
  - Preserve the token-driven system: any aura color tuning will continue to reference semantic variables rather than hardcoded color values.
2. **Fix pricing-page legibility at the component level**
  - Update the Pricing page text that still sits directly on the transparent page background, especially the note under the cards and the trust-badge row.
  - Replace weak text pairings like `text-stone` or low-opacity charcoal where they are now failing against the aura-backed page surface.
  - Audit pricing-related translucent fills such as gold-tinted alerts/badges so they do not compound the glow and wash out nearby text.
3. **Trace and fix the avatar dropdown hover bug at the primitive level**
  - Correct the dropdown item state styling in `src/components/ui/dropdown-menu.tsx` so mouse hover uses the same visual highlight state as keyboard interaction.
  - The likely root cause is that the primitive currently styles `focus:` only, while Radix pointer highlighting relies on `data-[highlighted]`; this is why the first-open hover can appear missing even though the menu itself opens correctly.
  - Keep the fix centralized in the shared dropdown primitive so all dropdowns inherit the same behavior consistently.
4. **Clean up dropdown color overrides in the avatar menu**
  - Remove or normalize item-level color overrides in `src/components/UserDropdown.tsx` that can fight the shared hover/highlight colors.
  - Ensure the “Give Feedback” and destructive sign-out rows both preserve correct resting contrast and correct highlighted contrast.
5. **Run a focused interactive-state consistency pass**
  - Verify the token pairings for hover, focus, highlighted, disabled, and destructive states on the components touched by this issue.
  - Flag and fix nearby inconsistencies discovered during the same pass, but only where they share the same root cause: weak semantic contrast or primitive-level state styling.

## Findings so far

- **Pricing legibility issue:** the cards are now opaque, but some supporting text on the Pricing page still uses softer tokens like `text-stone` directly over the transparent page background, so the aura shows through behind the text and lowers readability.
- **Additional contrast contributor:** some status surfaces still use translucent gold fills such as `bg-gold/5`, which can amplify the glow instead of containing it.
- **Dropdown hover issue:** `DropdownMenuItem` currently defines `focus:bg-accent focus:text-accent-foreground` but not `data-[highlighted]:...`; pointer hover in Radix uses highlighted state, so the first-open hover feedback can fail visually even when the interaction is technically working.

## Technical details

- Files expected to change:
  - `src/index.css`
  - `src/tokens/primitives.css`
  - `src/components/effects/AppAuraBackground.tsx`
  - `src/components/pricing/PricingSection.tsx`
  - `src/pages/AccountBilling.tsx` (for matching translucent status surfaces if needed)
  - `src/components/ui/dropdown-menu.tsx`
  - `src/components/UserDropdown.tsx`
- No backend or business-logic changes.
- No raw color literals; all changes remain token-based and HSL-driven.

## Review

The task "Fix pricing-page legibility at the component level" extends beyond just the pricing page itself; it addresses all instances across the platform featuring "weak text pairings"—such as text set in "stone" or low-opacity "charcoal"—like the phrase "Upgrade anytime for instant access. Downgrades take effect at your next billing date; keep your current benefits until then." These elements must all be rectified collectively to ensure usability.