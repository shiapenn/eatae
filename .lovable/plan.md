## Issue 1 — Inconsistent "Back" button label

Current state:
- `src/pages/AccountSettings.tsx` (line 181) and `src/pages/AccountBilling.tsx` (line 233) render `t.account.backToEatae` ("Back to Eatae").
- `src/pages/Pricing.tsx` renders `t.navigation.back` ("Back").

Fix: Standardize the Pricing page to match the Account pages, since "Back to Eatae" is the more descriptive, brand-consistent label already used in 2 of 3 places.

Change in `src/pages/Pricing.tsx`:
- Replace `{t.navigation.back}` with `{t.account?.backToEatae || "Back to Eatae"}` in the back button.

No i18n key changes needed — both `account.backToEatae` (en + zh) already exist.

## Issue 2 — "Most Popular" badge wraps to two lines on narrow widths

Root cause: In `src/components/pricing/PricingCard.tsx` (line 178), the badge `<span>` lives inside an absolutely-positioned wrapper that uses `left-1/2 -translate-x-1/2`. The wrapper has no explicit width, so as the card narrows, the inline-flex span inherits the parent's available width and the text "Most Popular" wraps onto two lines (the star icon stays on line 1, text drops to line 2).

Fix: Add `whitespace-nowrap` to the badge span so the label always renders on a single line regardless of card width. The translate-centering still works because the span's intrinsic width is used.

Change in `src/components/pricing/PricingCard.tsx` line 178:
```
<span className="inline-flex items-center gap-1 bg-gold text-ivory text-xs font-semibold px-3 py-1 rounded-full whitespace-nowrap">
```

Apply the same fix in `src/components/pricing/CheckoutCard.tsx` (same badge pattern, same risk) for consistency.

## Files touched
- `src/pages/Pricing.tsx` — back-button label
- `src/components/pricing/PricingCard.tsx` — badge `whitespace-nowrap`
- `src/components/pricing/CheckoutCard.tsx` — badge `whitespace-nowrap`

No logic, token, schema, or i18n bundle changes.
