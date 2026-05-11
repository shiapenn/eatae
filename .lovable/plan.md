## Root Cause

**1. Native browser controls in Step 1**
`src/components/InputForm.tsx` uses raw HTML elements for two fields:

- **Date** (lines 252–257): `<Input type="date">` — renders the browser-native date picker (Chrome/Safari/Firefox each draw their own popover). This is why it ignores design tokens — the popover is OS/browser chrome, not React.
- **Currency** (lines 319–330): a native `<select>` — the dropdown panel is also browser chrome.

The wrapper input/select borders use Tailwind tokens, but the *opened* picker/dropdown panels can't be styled.

**2. Dotted dish separator in PDFs**
`src/lib/pdf/menuTemplate.ts`, dish row template (around the `dishesHtml` map):

```
border-bottom: 1px dotted ${borderColorLight};
```

plus `padding-bottom: ${sizing.dishPadding}` and `margin-bottom: ${sizing.dishMargin}`. The dotted rule visually competes with the page pattern + texture overlay.

---

## Plan

### Part A — Replace native controls with design-system components

**A1. Date field → shadcn `Popover` + `Calendar` (DatePicker pattern)**

- File: `src/components/InputForm.tsx`
- Replace the `<Input type="date">` block with the shadcn DatePicker pattern (`Popover` + `PopoverTrigger` `Button` + `Calendar` with `mode="single"`).
- Keep the existing state shape: `input.date` stays an ISO `YYYY-MM-DD` string. Convert with `new Date(input.date)` for `selected`, and `format(date, "yyyy-MM-dd")` (date-fns) for `onSelect`.
- Trigger button styling: reuse the same height/border classes already on the Input (`h-12 w-full bg-ivory border-stone/20 ...`) so visual parity is maintained.
- Add `pointer-events-auto` on the Calendar wrapper (per shadcn datepicker guidance) so it works inside any future modal contexts.
- Localize the trigger placeholder via `t.form.date` / existing i18n keys (no new strings needed; reuse `t.form.date` as placeholder fallback).

**A2. Currency field → shadcn `Select**`

- File: `src/components/InputForm.tsx`
- Replace the native `<select>` with shadcn `Select` / `SelectTrigger` / `SelectContent` / `SelectItem`.
- Preserve current option label format: `${c.code} – ${c.symbol} ${c.name}`.
- Preserve existing handler: `onValueChange={(v) => setInput(prev => ({ ...prev, currency: v }))}`.
- Trigger gets the same `h-12 bg-ivory border-stone/20 focus:border-gold ...` classes used today.
- `SelectContent` will use the project's existing popover token theme automatically (uses `bg-popover`, `text-popover-foreground` from `index.css`), so the dropdown panel finally honors the design system.

**A3. Imports cleanup**

- Add: `Calendar` from `@/components/ui/calendar`, `Popover/PopoverTrigger/PopoverContent` from `@/components/ui/popover`, `Select*` from `@/components/ui/select`, `format` from `date-fns`.
- Remove the unused lucide `Calendar` icon collision if any (rename one — the lucide icon is currently imported as `Calendar`; the shadcn calendar component is also `Calendar`. Import the lucide one as `CalendarIcon` to disambiguate).

**No business-logic changes**: state shape, validation, default-next-Saturday logic, currency auto-detect, and step gating (`disabled={!input.location || !input.date}`) all stay intact.

### Part B — Remove the PDF dish separator

**B1. Edit `src/lib/pdf/menuTemplate.ts**`

- In the dish row template, remove `border-bottom: 1px dotted ${borderColorLight};` from the wrapping `<div>`.
- Keep `padding-bottom` and `margin-bottom` so vertical rhythm between dishes is preserved (no layout collapse).
- `borderColorLight` is no longer referenced after this change → remove its declaration to keep the file clean. `borderColor` (used by manifesto + footer borders) stays.

**B2. Verify no regressions**

- Run `npx vitest run src/__tests__/menuTemplate.test.ts` — the existing snapshot/string assertions don't check for `dotted`, so they pass.
- Visually QA both seasons (paper + silk variant) by exporting a sample menu via `ExportPdfDialog` and `WatermarkedPdfPreview`, confirming dish spacing still reads cleanly without the line.

### Files touched

- `src/components/InputForm.tsx` (Part A)
- `src/lib/pdf/menuTemplate.ts` (Part B)

No changes to design tokens, edge functions, types, or i18n bundles.

### Risks

- **DatePicker**: the date-fns format must round-trip ISO strings exactly; using `format(d, "yyyy-MM-dd")` matches `<input type="date">` semantics.
- **Select with 120 currencies**: shadcn `SelectContent` virtualizes via Radix and is scrollable; performance is fine. Search-as-you-type is not built in — if needed later, swap to `Command` + `Popover` (combobox), but that's out of scope here.

## Review

The plan is well-scoped and technically correct. A few additions worth considering:

**Part A (Date + Currency) — one real risk underweighted**

The plan mentions `format(d, "yyyy-MM-dd")` for ISO round-tripping but misses the timezone trap: `new Date("2025-08-15")` parses as **UTC midnight**, so `format(new Date(input.date), ...)` in a UTC-behind timezone (e.g. UTC-5) returns `"2025-08-14"`. The fix is one line — parse with `parseISO` from date-fns instead of `new Date()`, or use `new Date(input.date + "T00:00:00")` to force local time. This should be called out explicitly in the plan, not left implicit.

**Part A — 120-currency Select performance**

The plan says Radix "virtualizes" — it does not. Radix `SelectContent` renders all items into the DOM. At 120 items this is fine, but the word "virtualizes" is incorrect and could mislead a future reader. Worth correcting.

**Part B (dotted separator) — the** `borderColorLight` **cleanup is good but verify**

Confirm `borderColorLight` has no other references in the file beyond the dotted border before deleting it. The current file shows it declared once and used once (dish row only) — so deletion is safe — but the plan should say "confirm with grep" rather than assume.

**Part B — consider what replaces the separator visually**

Removing the line with only `padding-bottom` + `margin-bottom` remaining may make dishes feel undifferentiated on dense menus (7–12 dishes, compact sizing tier). A deliberate alternative — very subtle background tint on alternating rows, or increased number opacity — might be worth at least acknowledging as a follow-up, even if out of scope here.

Everything else is solid.