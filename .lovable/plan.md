# Unified Background, Aura Layering, Pricing Fit & Back-Button Removal

## 1. Unified background (single source of truth)

**Goal:** every surface (header, footer, hero, manifesto, every page wrapper, every route) reads from one token, so a future change touches **one line**.

**Single source:** `body { @apply bg-background; }` in `src/index.css` (already present). All page/section wrappers stop painting their own opaque background.

**Changes:**

| Surface | File | Current | New |
|---|---|---|---|
| Page main — Hero/Index | `src/pages/Index.tsx` | already `bg-transparent` ✓ | keep |
| Page main — Pricing | `src/pages/Pricing.tsx:172` | `bg-background` | `bg-transparent` |
| Page main — Account Settings | `src/pages/AccountSettings.tsx:159,166` | `bg-background` | `bg-transparent` |
| Page main — Account Billing | `src/pages/AccountBilling.tsx:211,218` | `bg-background` | `bg-transparent` |
| Page main — MenuLibrary | `src/pages/MenuLibrary.tsx:121,128` | `bg-background` | `bg-transparent` |
| Page main — MenuView | `src/pages/MenuView.tsx:123,146,184` | `bg-background` | `bg-transparent` |
| Page main — LegalPage | `src/pages/LegalPage.tsx:124` | `bg-background` | `bg-transparent` |
| Page main — Support | `src/pages/Support.tsx:17` | `bg-background` | `bg-transparent` |
| Header | `src/components/AppHeader.tsx:149` | `bg-background/80 backdrop-blur-sm` | `bg-background/70 backdrop-blur-md` (kept, intentional legibility scrim — same token, just translucent so aura shows through) |
| Footer | `src/components/legal/LegalFooter.tsx:23` | `bg-background/80 backdrop-blur-sm` | `bg-background/70 backdrop-blur-md` (same pattern) |
| Manifesto | `src/components/Manifesto.tsx:12` | `bg-background` | `bg-transparent` (BookFlipContainer parent already transparent) |

`bg-card` on inner panels (settings/billing cards, menu library cards, admin cards) is **kept** — it's a semantic surface token distinct from page bg, and is also already centralized in `index.css`.

**Result:** one token (`--background`) controls every page's canvas color. Changing it in `src/index.css` propagates everywhere automatically.

---

## 2. AppAuraBackground — true bottom-most global layer

**Diagnosis of current bug:**

- The aura is mounted globally at `z-index: -1`.
- Body is opaque `bg-background`.
- A `position: fixed; z-index: -1` element renders **behind** the body's own background paint, so the aura is effectively invisible — and any page that drops its `bg-background` (Index) shows the aura through, but other pages don't. The user's "obscures the buttons" symptom comes from the lone Hero page seeing it while opaque pages don't.

**Fix:** make the body the canvas, the aura the next layer, content above:

1. **Aura layer** (`AppAuraBackground.tsx`): change `zIndex: -1` → `zIndex: 0`. Keep `position: fixed; inset: 0; pointer-events: none`. It now sits **above body bg** but **below any positioned content** (header is `z-sticky`, dropdowns `z-dropdown`, modals `z-modal` — all far above 0).
2. **Page wrappers** become `bg-transparent` (per §1) so the aura is visible globally.
3. **Self-containment recap** (already in place, no changes):
   - All visual constants live in `AURA_TOKENS` at top of file.
   - No props, no context, no sibling coupling.
   - rAF-throttled `pointermove`, honors `prefers-reduced-motion`.
   - Mounted exactly once in `App.tsx`.
   - Replacing the implementation requires editing only this one file.
4. **Update Modification Guide** comment in the file: change "Pages must not paint an opaque background" wording to reflect the new `z-index: 0 above body` model and document the stacking contract (`aura: 0 < raised: 10 < sticky: 150 < dropdown: 300 < modal: 500`).

**Stacking invariant** (already in `primitives.css`): aura `0` < raised `10` < sticky `150`. Header, buttons, modals all sit safely above.

---

## 3. Pricing page — fit all three plan cards in initial viewport

**Current vertical budget at 1010×770:**
- Header (h-16/20) ≈ 64px
- `pt-20 sm:pt-24` = 96px top pad
- "Back to Eatae" row + `mb-6 sm:mb-8` ≈ 52px
- `PricingSection` heading block + `mb-8` ≈ 110px
- Billing toggle + `mb-8` ≈ 60px
- Cards (~480px tall on desktop)
- Footer ≈ 80px
→ Total ≈ 942px > 770px viewport.

**Fixes (token-driven, no hardcoding):**

1. **Remove "Back to Eatae" button** from `Pricing.tsx` (covered by §4) — saves ~52px.
2. **Tighten top padding** on the Pricing wrapper: `pt-20 sm:pt-24` → `pt-16 sm:pt-20` (header height + small gap). Saves ~16px.
3. **Compact heading on Pricing route** in `PricingSection.tsx`: pass new prop `dense?: boolean` from `Pricing.tsx`. When `dense`:
   - heading: `text-3xl md:text-4xl` → `text-2xl md:text-3xl`
   - heading wrapper `mb-8` → `mb-4`
   - subtitle hidden on `<lg` heights via `hidden lg:block` — actually keep, just `mb-4`
   - billing-toggle `mb-8` → `mb-6`
   - section wrapper `py-12` → `py-6`
4. **Card density** in `PricingCard.tsx`: existing `h-[88px]` price block is intentional (cross-card alignment, allow-listed in `tokens/README.md`). Reduce only outer spacing tokens — convert any `space-y-4` inside cards to `space-y-3` only when `dense`. Pass `dense` through `PricingSection` → `PricingCard`.
5. **Footer**: leave as-is (translucent + below fold is acceptable per user's earlier guidance — only PageFlipIndicator needed strict viewport flush, not LegalFooter on Pricing).

Total saved ≈ 110px → cards visible without scroll on 770px viewport.

All values use existing Tailwind spacing scale and design tokens — no arbitrary literals introduced.

---

## 4. Remove "Back to Eatae" button

Removed from these three pages (header's logo link already returns to `/`, so navigation isn't lost):

- `src/pages/Pricing.tsx` — button block at lines ~187-193 + `ArrowLeft` import.
- `src/pages/AccountSettings.tsx` — button block at lines ~228-234 + `ArrowLeft` import (only if unused elsewhere — verify).
- `src/pages/AccountBilling.tsx` — button block at lines ~178-184 + `ArrowLeft` import.

**Not touched** (out of scope per user's list): `LegalPage.tsx`, `Support.tsx`, `AdminLayout.tsx`. The i18n key `account.backToEatae` stays in JSON (still referenced by Legal/Support/Admin) — no localization deletion.

After button removal, the page heading (`<h1>`) becomes the first content row, so adjust `mb-6 sm:mb-8` on the heading row only if visual rhythm needs it. AccountSettings/Billing keep their current heading spacing — they have plenty of viewport.

---

## Files Touched

**Edits (10):**
- `src/components/effects/AppAuraBackground.tsx` — `zIndex: -1` → `0`; refresh Modification Guide block
- `src/components/AppHeader.tsx` — bg opacity tweak
- `src/components/legal/LegalFooter.tsx` — bg opacity tweak
- `src/components/Manifesto.tsx` — `bg-background` → `bg-transparent`
- `src/pages/Pricing.tsx` — remove Back btn, transparent main, tighter padding, pass `dense` to PricingSection
- `src/pages/AccountSettings.tsx` — remove Back btn, transparent main
- `src/pages/AccountBilling.tsx` — remove Back btn, transparent main
- `src/pages/MenuLibrary.tsx` — transparent main
- `src/pages/MenuView.tsx` — transparent main (3 occurrences)
- `src/pages/LegalPage.tsx` — transparent main
- `src/pages/Support.tsx` — transparent main
- `src/components/pricing/PricingSection.tsx` — add `dense` prop + density-aware spacing
- `src/components/pricing/PricingCard.tsx` — accept `dense`, tighten inner spacing when set

**Not touched:**
- `src/index.css` (body bg already correct)
- Any `bg-card`, `bg-muted` semantic usages on inner panels
- `LegalPage` / `Support` / `AdminLayout` Back buttons (not in user's list)
- i18n JSON (key still consumed elsewhere)
- Token files, Tailwind config

## Out of scope
- No business logic, auth, data, or i18n string changes
- No PricingCard visual redesign — only density tokens flipped
- No new design tokens (existing scale is sufficient)
