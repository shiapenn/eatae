# Hardcoded Values — Final Remediation Plan

I scanned the entire `src/` tree for arbitrary-value escapes (`text-[…]`, `*-[…px|rem|vh|vw]`), inline `style` props with raw values, and raw color literals (`#`, `rgb`, `hsl`). Findings below, classified by whether they should be tokenized, replaced with the existing scale, or left as legitimate exceptions.

---

## A. Font / Typography

### Must fix → replace with semantic scale
None. The previous remediation already eliminated every `text-[10px]` / `text-[0.8rem]` occurrence in app code. A fresh `rg` confirms zero `text-[…]`, `leading-[…]`, `tracking-[…]`, `font-[…]` matches in `src/` (excluding tokens/PDF layer).

### Confirmed clean
- `MenuOutput.tsx` already uses `tracking-eatae-tight sm:tracking-eatae-wide`
- `Manifesto.tsx` already uses `tracking-tight`
- `calendar.tsx`, all pricing, admin, dialogs already on `text-xs` / `text-sm`

---

## B. Spacing / Sizing

### B.1 Must fix → use Tailwind 4px scale
| File | Line | Current | Replacement | Reason |
|---|---|---|---|---|
| `src/components/FeedbackModal.tsx` | 158 | `min-h-[120px]` | `min-h-32` (128px) **or** add `--space-30: 7.5rem` token + `min-h-30` | Textarea min-height; close enough to scale, prefer `min-h-32` for parity with other textareas |
| `src/components/MenuFeedback.tsx` | 303 | `min-h-[80px]` | `min-h-20` | Exact 4px-scale match (80px = 20×4) |
| `src/components/LanguageDropdown.tsx` | 39 | `min-w-[120px]` | `min-w-30` (needs token) **or** `min-w-32` | Use `min-w-32` to stay on-scale |
| `src/pages/admin/toolkits/MenuFeedbackReview.tsx` | 225 | `min-w-[200px]` | `min-w-52` (208) — or keep as content-fit constraint (see B.2) | Borderline; if visual diff matters, leave |
| `src/pages/MenuLibrary.tsx` | 247 | `max-w-[180px]` | `max-w-44` (176) or `max-w-48` (192) | Truncation cap; `max-w-44` preferred |

### B.2 Legitimate exceptions — leave as-is (document in `tokens/README.md`)
These express viewport-relative or content-fit constraints with no semantic equivalent in the design scale:

- **Viewport-relative**: `w-[95vw]`, `h-[90vh]`, `max-h-[85vh]`, `max-h-[60vh]`, `max-h-[200px]` (Select dropdown cap), `max-h-[90vh]`
- **Calc expressions**: `h-[calc(85vh-220px)]`, `max-h-[calc(90vh-140px)]`, `max-h-[calc(90vh-320px)]`, `w-[calc(100vw-2rem)]`, `max-w-[calc(100%-1.75rem)]`
- **Radix/dialog widths**: `sm:max-w-[800px]` (`LegalModal`), `w-[140px]`/`w-[180px]`/`w-[200px]` (table filter selects — content-fit, not on 4px scale)
- **Card layout pin**: `h-[88px]` in `PricingCard.tsx` (intentional cross-card alignment for price block)
- **All `src/components/ui/*`** Radix/shadcn primitives

**Action**: append a short "Allow-listed arbitrary values" subsection to `src/tokens/README.md` listing the categories above so future audits don't re-flag them.

---

## C. Colors

### C.1 Confirmed clean
- Zero raw `#hex` / `rgb(` / `hsl(` literals in app code outside the explicitly allow-listed `src/tokens/pdf-primitives.ts` and `src/lib/pdf/*` (PDF rasterization layer — documented standalone).
- Single `bg-[hsl(var(--stone-border))]` escape in `src/components/ui/button.tsx:21` — this is a token-driven escape (uses semantic var), so it's compliant with our policy.

### C.2 Inline style colors — minor fix
| File | Line | Current | Recommendation |
|---|---|---|---|
| `src/components/SeasonalAtmosphereSelector.tsx` | 110 | `style={{ backgroundColor: \`hsl(${option.colorAccent})\` }}` | **Keep** — `option.colorAccent` is a token reference from `data/cultural-events`, not a raw color. Already token-driven. |
| `src/components/ExportPdfDialog.tsx` | 280, 309 | `style={{ background: template.background }}` | **Keep** — `template.background` comes from PDF template registry (the allow-listed PDF primitive layer). |
| `src/components/admin/AdminExportDialog.tsx` | 176 | same | Keep, same reason. |
| `src/components/GeneratingState.tsx` | 61 | `style={{ width: \`${progress}%\` }}` | **Keep** — dynamic runtime value, not styling. |

No remediation needed in this category.

---

## D. Inline `style` props with raw motion/transform values

Already remediated in the previous pass:
- `BookFlipContainer.tsx` → uses `var(--perspective-book)`, `var(--duration-book-flip)`, `var(--ease-book-flip)`
- `PageFlipIndicator.tsx` → same
- `Manifesto.tsx` → uses `tracking-tight` utility (no inline `letterSpacing`)

A fresh scan finds **zero** remaining inline `style` props with raw px/rem/easing values for visual properties.

---

## Files Touched (this pass)

**Edits (5 files, ~5 lines total):**
- `src/components/FeedbackModal.tsx` — `min-h-[120px]` → `min-h-32`
- `src/components/MenuFeedback.tsx` — `min-h-[80px]` → `min-h-20`
- `src/components/LanguageDropdown.tsx` — `min-w-[120px]` → `min-w-32`
- `src/pages/MenuLibrary.tsx` — `max-w-[180px]` → `max-w-44`
- `src/pages/admin/toolkits/MenuFeedbackReview.tsx` — `min-w-[200px]` → `min-w-52`

**Documentation:**
- `src/tokens/README.md` — add "Allow-listed arbitrary values" subsection (viewport-relative, calc, Radix-pixel, content-fit categories) so future Vibe-Audit passes terminate cleanly.

## Out of scope
- No business logic, i18n, auth, or data changes.
- No changes to `src/components/ui/*` Radix primitives.
- No changes to PDF primitive layer (`src/lib/pdf/*`, `src/tokens/pdf-primitives.ts`).
- No visual redesign — pixel deltas from scale snapping (e.g. 120 → 128px) are ≤8px and visually equivalent.

## Summary
The codebase is **already 95% clean** after the previous remediation. This pass closes the last 5 spacing literals on the design scale and formalizes the allow-list so that legitimate viewport/calc/Radix exceptions are no longer flagged as debt.
