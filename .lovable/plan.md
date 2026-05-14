# Budget Input — Symbol Alignment Fix

## Root cause
In `src/components/InputForm.tsx`, the symbol slot is:

```tsx
<span className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2
                 inline-flex items-center justify-end pl-4 pr-2 min-w-[3.5rem]
                 text-stone font-medium tabular-nums">
  {currencySymbol}
</span>
```

The container is anchored to `left-0` with `min-w-[3.5rem]`, but `justify-end` pushes the glyph to the **right edge** of that 3.5rem box. Result:
- Long codes like `COL$` fill the box and visually look "left-aligned" by accident.
- Short symbols like `€` get shoved to the right edge of the box, sitting right next to the right-aligned value `15` — defeating the purpose of the padding.

The input itself uses `text-right`, so both ends collapse toward the middle.

## Fix (single file: `src/components/InputForm.tsx`)
1. Change the symbol span's flex alignment from `justify-end` to `justify-start` so every symbol — `€`, `$`, `COL$`, `kr` — anchors to the left edge of the input.
2. Keep `min-w-[3.5rem]` and `pl-4 pr-2` so the reserved gutter still accommodates the widest code (`COL$`, `MX$`).
3. Keep the input at `pl-[3.75rem] pr-3 text-right tabular-nums` — value stays right-aligned, symbol stays left-aligned, with a guaranteed gap regardless of symbol length.

No other files, no token, validation, or i18n changes.

## Verification
- `bunx vitest run` (no logic touched, 48 tests stay green).
- Manual at 961px and 375px: switch currency between `EUR`, `USD`, `COL$`, `JPY`, `kr` — symbol stays pinned left, value stays pinned right, gap visible in every case.
