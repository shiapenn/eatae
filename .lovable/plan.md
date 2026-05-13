# Remove "Bilingual" menu language + recipe modal cleanup

## Issue analysis

### Q1 — Remove "Bilingual" from Menu Language
The `language` field is currently typed `"en" | "cn" | "bilingual"` in 7 places (frontend types, PDF templates, edge function types, ExportPdfDialog). The selectable options are sourced from `LANGUAGES` in `src/types/menu.ts` and the labels live in `src/i18n/locales/{en,zh}.json` (`languages.bilingual`). To leave room for future single-select languages, we keep the existing `LANGUAGES` array shape (just drop the `"bilingual"` entry) and keep the `language` union as a string-literal union — adding a new language later is a one-line addition to both.

### Q2 — Single-line title in Recipe modals
`RecipeModal`, `RecipeTeaser`, and `RecipeAuthGate` all render an `<h2>{dish.name}` plus a second line `{dish.nameCn && <p>{dish.nameCn}</p>}`. Once Bilingual is gone, the title should follow the active menu language: show `dish.nameCn` when `input.language === "cn"`, otherwise `dish.name`. We thread the active `language` into the three modals (already available in `MenuModalsStack` via `input.language`).

### Q3 — Menu Details no longer renders both languages
Two leftover bilingual branches:
- `src/components/MenuOutput.tsx` lines 100–104 (carte blanche secondary `phraseCn` line under bilingual).
- `src/components/menu-output/MenuDishList.tsx` lines 62–66 (per-dish `nameCn` secondary line under bilingual).
Both branches become dead code and should be removed. `isChinese` in `MenuOutput` simplifies to `language === "cn"`.

### Q4 — RecipeTeaser hidden behind the header (Free plan only — confirmed)
**Root cause:** `src/components/RecipeTeaser.tsx` line 33 uses `z-raised` (=10), while `AppHeader` is `z-sticky` (=150). The teaser's fixed-position container therefore sits **below** the header. `RecipeModal` (paid users) and `RecipeAuthGate` (guests) both correctly use `z-modal` (=500), so the bug is exclusive to the Free-tier authenticated path. Fix: change `z-raised` → `z-modal` in `RecipeTeaser.tsx`.

The token scale (from `src/tokens/primitives.css`) is unchanged: base 0 / raised 10 / sticky 150 / dropdown 300 / overlay 400 / modal 500 / toast 600 / tooltip 700.

---

## Files to modify

**Frontend types & options**
- `src/types/menu.ts` — remove `"bilingual"` from `LANGUAGES` and from the `MenuInput.language` union (kept as string-literal union for future expansion).
- `src/i18n/locales/en.json`, `src/i18n/locales/zh.json` — remove `languages.bilingual` key.

**Menu rendering (Q3)**
- `src/components/MenuOutput.tsx` — remove the bilingual `phraseCn` block; simplify `isChinese`/`fontClass`.
- `src/components/menu-output/MenuDishList.tsx` — remove the bilingual secondary `nameCn` block; tighten `language` prop type.

**Recipe dialogs (Q2 + Q4)**
- `src/components/RecipeModal.tsx` — accept `language` prop; render either `dish.name` or `dish.nameCn` (single line). Drop the `<p>{dish.nameCn}</p>` second line.
- `src/components/RecipeTeaser.tsx` — same single-line title change; **change `z-raised` → `z-modal`** (Q4 fix).
- `src/components/RecipeAuthGate.tsx` — same single-line title change.
- `src/components/menu-output/MenuModalsStack.tsx` — pass `input.language` down to the three modals.

**PDF export pipeline**
- `src/lib/pdf/dishTemplate.ts` — drop `"bilingual"` from union; remove `isBilingual` branch (always treat as single-language).
- `src/lib/pdf/menuTemplate.ts` — same: drop `isBilingual`, the carte-blanche bilingual block, and the per-dish bilingual name span.
- `src/lib/pdf/pdfUtils.ts` — drop `"bilingual"` from the union and from the `bilingual: "Bilingual"` label map.
- `src/components/ExportPdfDialog.tsx` — drop `"bilingual"` from the prop union.

**Edge function (keeps wire-format aligned)**
- `supabase/functions/generate-menu/types.ts` — drop `"bilingual"` from `MenuInput.language` union.
- `supabase/functions/generate-menu/prompt-engineer.ts` — simplify the prompt's Language line to `Chinese only` / `English only` (removes the bilingual ternary).
- `supabase/functions/generate-menu/menu-schema.ts` / `validation.ts` — verify and update the Zod enum to `["en","cn"]` if it currently lists `"bilingual"` (will check during implementation).

**Compatibility note (no migration needed):** Existing saved menus that were generated with `language: "bilingual"` will still render — the rendering simply falls back to the English path because neither `=== "cn"` nor a bilingual branch matches. We won't widen runtime checks; the union is closed to `"en" | "cn"` going forward. If any existing saved menus need to keep showing bilingual content, that's out of scope for this change (the user accepted the removal).

**Out of scope:** `src/hooks/useNominatimSearch.ts` and `src/components/LocationInput.tsx` mention "bilingual" only in comments referring to **location search** (English + Chinese place names) — unrelated to menu language. Left unchanged.

---

## Verification checklist

1. Language `<Select>` in `InputForm` shows only English / 中文.
2. Generated menu page no longer renders any second-language line under the carte-blanche heading or under any dish name.
3. Clicking "View Recipe":
   - English menu → modal title is one line, English.
   - Chinese menu → modal title is one line, Chinese.
4. Free-tier authenticated user sees the RecipeTeaser **above** the header (no clipping).
5. PDF export for both `en` and `cn` renders single-language titles; no leftover commas/parenthetical CN names.
6. Edge function call with `language: "en"` and `language: "cn"` succeeds; passing `"bilingual"` is rejected by the Zod validator.
