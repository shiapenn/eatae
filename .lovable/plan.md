# Root Cause

This is **not a layering issue** — it's a **transparent-surface issue**.

`AppAuraBackground` is correctly fixed at `z-index: -1` (behind page content but above the body's base background). On Menu / Billing pages, the cards use the opaque `bg-card` token, so the aura sits behind them. On Pricing, the `PricingCard` root has **no background fill** (only `border-gold/40`, with an optional `bg-gold/5` 5%-alpha tint when popular/current) → the fixed aura layer is fully visible *through* each card.

The Account Settings "Email" disabled `<Input>` has the same problem: it uses `bg-stone/5` (5% alpha) — almost invisible against the live aura, defeating the disabled affordance.

# Fixes

### 1. `src/components/pricing/PricingCard.tsx`
Add `bg-card` to the card root so cards become opaque surfaces (consistent with Billing/Menu cards). Keep the existing `bg-gold/5` tint for popular/current — Tailwind merges and the later class wins; we'll express it as a single conditional so popular/current uses `bg-gold/5` *over* `bg-card` via stacking (use `bg-card` always; for popular/current use `bg-gold/5` instead — it has the gold wash but is too translucent over the aura, so we instead apply `bg-card` always and overlay tint via existing `border` + add a subtle inner `ring-gold/10` if needed). Concretely:

```tsx
className={cn(
  "relative flex flex-col rounded-2xl p-6 bg-card",   // ← add bg-card
  getCardBorderClass(),
  (isPopular || isCurrentTier) && "ring-1 ring-gold/30",
)}
```
(Drop the `bg-gold/5` overlays since they read as nearly-invisible over the aura; the gold ring + existing gold border preserves the "highlighted" affordance.)

### 2. `src/pages/AccountSettings.tsx` — disabled Email input
Replace `bg-stone/5` with the opaque muted token so the disabled state is clearly visible regardless of aura position:

```tsx
className="h-11 sm:h-12 bg-muted border-stone/20 text-stone cursor-not-allowed"
```

### 3. Audit of other translucent surfaces — **no changes needed**
Scanned all `bg-*/<alpha>` usages. The remaining translucent fills are intentional decorative tints (small badges, icon chips, hover states, modal backdrops) where the aura shows-through is harmless or desired:
- `bg-gold/10` icon chips, `bg-primary/10` chips, `bg-muted/30..50` skeleton rows / hover states
- Modal backdrops (`bg-charcoal/70 backdrop-blur-sm`) — opaque enough
- Header/Footer (`bg-background/70 backdrop-blur-md`) — intentional glassmorphism
- `Alert className="border-gold/30 bg-gold/5"` on Billing — sits inside an opaque `bg-card`, fine

The rule going forward (to add as a comment in `PricingCard`):
> Any element that is treated as a *content surface / card* (not a decorative tint, badge, or backdrop) MUST use the opaque `bg-card` (or `bg-background`) token, because the global `AppAuraBackground` paints behind every page.

# Files Touched
- `src/components/pricing/PricingCard.tsx` (1 className change)
- `src/pages/AccountSettings.tsx` (1 className change on the disabled Email Input)

No changes to `AppAuraBackground.tsx`, `tailwind.config.ts`, `index.css`, business logic, i18n strings, or other components.
