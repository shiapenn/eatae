## Accessibility Audit — Font Color & Size

### Findings

**Tokens (resolved against `--background: ivory 48 50% 98%` ≈ #FCFAF1)**

| Token | HSL | Approx hex | Contrast on ivory | WCAG AA (4.5 normal / 3 large) |
|---|---|---|---|---|
| `--foreground` (charcoal/ink-900) | 0 0% 17% | #2B2B2B | ~13:1 | ✅ |
| `--muted-foreground` (neutral-muted-mid) | 30 10% 38% | #6B6258 | ~5.6:1 | ✅ AA normal |
| `--stone` / `text-stone` (brand-stone-400) | 38 14% 68% | #BDB3A0 | **~1.9:1** | ❌ fails everywhere |
| `text-stone/70` | derived | even lighter | **~1.5:1** | ❌ fails |
| `text-gold` / `--primary` (brand-gold-500) | 42 42% 59% | #C9A961 | **~2.1:1** | ❌ fails as text on ivory |
| `text-stone-light` (brand-stone-200) | 40 20% 92% | — | **~1.1:1** | ❌ unreadable as text |
| `--primary-foreground` on `bg-primary` | ink-on-gold #262626 on #C9A961 | — | ~5.0:1 | ✅ AA |

**Critical issues**

1. **`text-stone` is used as body/helper text in 40+ places** (AppHeader nav, Hero subtitle, MenuLibrary subtitle/empty/dates, MenuOutput price label, AccountSettings/Billing helper notes, AuthModal, Recipe modals, GeneratingState, LocationInput hint, EquipmentAccordion/PreferencesAccordion labels, SeasonalAtmosphereSelector, FeedbackModal, AuthModal divider, FeatureGateModal, etc.). At ~1.9:1 it fails AA across the board — this is the dominant readability defect.
2. **Decorative opacity variants** `text-stone/70`, `text-stone/40` (LanguageSwitcher pipe, MenuLibrary subtitle, PreferencesAccordion) push contrast even lower; some are pure decoration but the LanguageSwitcher inactive label is interactive text.
3. **`text-gold` used as text** on ivory (LocationInput active locate icon; some hover states) is 2.1:1 — fails for text. Acceptable only at large icon sizes (≥24px) under WCAG non-text rule (3:1) — most of these are 14–20px.
4. **`text-stone-light` rendered as text** in EquipmentAccordion equipment description (line 200) — effectively invisible.
5. **Type sizes**: smallest in JSX is `text-xs` = 12px (no sub-12px hits found, good). However many `text-xs` paragraphs are also `text-stone` *and* `font-serif` (Cormorant Garamond) — 12px serif at 1.9:1 is the worst pairing in the app (AccountSettings/Billing helper notes, Hero feature row, accordions, LocationInput hint).
6. **Body default is `font-serif`** (`body { @apply font-serif }`). Cormorant Garamond at small sizes (≤14px) reads thin even at full contrast; helper/UI microcopy should use `font-sans` (DM Sans is already loaded but rarely applied).

### Plan

**1. Token-level fix (single high-leverage change)**
Repoint the `--stone` semantic alias used for *text* so `text-stone` stops failing. Two-token split:
- Keep `--stone` (= `--brand-stone-400`) as a **surface/border** token only (`border-stone/10`, `bg-stone-light` keep working through opacity).
- Update the Tailwind `text-stone` utility (in `tailwind.config.ts`) to map to a darker primitive, OR introduce `--stone-text` = `--neutral-muted-mid` (38% L, ~5.6:1). Recommended approach: **deprecate `text-stone` and migrate call sites to `text-muted-foreground`** — same visual intent, already AA-compliant, already token-driven.

**2. Component-level migration (zero-string, presentation only)**
Replace `text-stone` → `text-muted-foreground` in all text contexts across:
- `src/components/AppHeader.tsx` (nav links, log-in button)
- `src/components/Hero.tsx` (subtitle, feature row)
- `src/components/MenuOutput.tsx`, `MenuFeedback.tsx`, `ShareMenuPopover.tsx`
- `src/components/InputForm.tsx`, `LocationInput.tsx`, `SeasonalAtmosphereSelector.tsx`
- `src/components/EquipmentAccordion.tsx`, `PreferencesAccordion.tsx`
- `src/components/RecipeModal.tsx`, `RecipeTeaser.tsx`, `RecipeAuthGate.tsx`
- `src/components/auth/PasswordStepForm.tsx`, `auth/CheckEmailView.tsx`, `AuthModal.tsx`
- `src/components/FeedbackModal.tsx`, `FeatureGateModal.tsx`, `GeneratingState.tsx`, `LanguageSwitcher.tsx`
- `src/pages/MenuLibrary.tsx`, `MenuView.tsx`, `AccountSettings.tsx`, `AccountBilling.tsx`
Convert `text-stone/70`, `text-stone/40` decorative dividers to `text-muted-foreground/60` or `border-border`.
Change EquipmentAccordion's `text-stone-light` description (line 200) to `text-muted-foreground`.

**3. Gold-as-text fix**
- LocationInput "locating" icon: keep gold but ensure ≥24px or pair with sr-only label.
- Audit `hover:text-gold` on `<button>` text — for resting/labeled buttons prefer `hover:text-primary` only when paired with a gold underline/border so contrast stays acceptable; otherwise switch to `hover:text-foreground`.

**4. Type & font fixes**
- For helper microcopy currently `text-xs` + serif, switch to `text-xs font-sans` (or bump to `text-sm`) so 12px is set in DM Sans, not Cormorant Garamond. Targets: AccountSettings/Billing helper paragraphs, accordion labels, LocationInput hint, SeasonalAtmosphereSelector hints, Hero feature row.
- Optional: add a global rule that all `<p>` and form helper text inherit `font-sans`, keeping serif on headings, hero copy, and Manifesto.

**5. Verification**
- After migration, grep should return zero `text-stone\b` text usages (only `border-stone/*`, `bg-stone-*` may remain).
- Spot-check Pricing, Account, Menu, Hero, accordions for visible regressions against the aura background.
- No business logic, i18n, backend, or token-primitive value changes — only semantic re-aliasing and class swaps.

### Files expected to change

- `tailwind.config.ts` (remap or remove `text-stone` text utility) — or keep `text-stone` and only swap call sites.
- ~20 component/page files listed above (class-name swaps only).
- No edits to `src/index.css` color values, `src/tokens/primitives.css`, business logic, or i18n strings.
