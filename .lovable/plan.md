# Section 11 Code Quality Remediation — Executable Plan

Source: `prompt.md` + `spec-3.md`. 10 work items, executed in dependency order. Each phase ends with `tsc --noEmit` (and `lint`/`build` where noted) before the next begins. No new dependencies, no behavioral changes, no i18n key edits, no Tailwind class string edits.

---

## Phase 1 — Remove Debug `console.log` Statements (Item 10)

1. `rg -n 'console\.log' src --glob '!__tests__/**'`.
2. In `src/components/LocationInput.tsx`, delete:
   - `console.log("🎯 IME Composition started");` (in `handleCompositionStart`)
   - `console.log("✅ IME Composition ended:", e.currentTarget.value);` (in `handleCompositionEnd`)
3. Remove any other emoji-prefixed / dev-label `console.log` calls inside `src/components/**` and `src/hooks/**`. Keep all `console.error`, `console.warn`, and initialization logs in `src/integrations/**`.
4. Verify: `npm run lint`.

## Phase 2 — Wire Prettier `format:check` into CI (Item 3)

1. Run `npm run format` once to produce a clean baseline (commit as separate "chore: prettier baseline" change).
2. In `package.json`, confirm `format` and `format:check` use identical globs (`src/**/*.{ts,tsx,css,md}` plus `*.{json,md}`); widen `format:check` if narrower.
3. In `.github/workflows/ci.yml`, after the Lint step and before the Type-check step, insert:
   ```yaml
   - name: Check formatting
     run: npm run format:check
   ```
4. Verify locally: `npm run format:check` exits 0.

## Phase 3 — Migrate Legacy PDF Modules (Item 1)

1. Audit imports:
   - `rg -n 'from .*pdfTemplates' src`
   - `rg -n 'from .*pdfVisualElements' src`
   Expected: only `src/components/admin/AdminExportDialog.tsx` imports `pdfTemplates`. If anything else appears, stop and report.
2. Create `src/lib/pdf/templates.ts`. Move from `src/lib/pdfTemplates.ts`:
   - imports for `VisualIdentity`, `resolveVisualIdentity`, `MoodToken`, `SEASON_TOKENS`
   - `PdfTemplate` interface, `STANDARD_TEMPLATES`, `parseHSL`, `getMoodTemplateName`, `getEnhancedAtmosphereTemplates`, `validateVisualIdentity`, `getTemplatesForAtmosphere`
   - Exports: `PdfTemplate`, `STANDARD_TEMPLATES`, `getEnhancedAtmosphereTemplates`, `validateVisualIdentity`, `getTemplatesForAtmosphere`.
3. Create `src/lib/pdf/pdfUtils.ts` containing `generateSafeFilename` (with JSDoc).
4. In `AdminExportDialog.tsx`, replace the single import line with:
   ```ts
   import { getTemplatesForAtmosphere } from "@/lib/pdf/templates";
   import { generateSafeFilename } from "@/lib/pdf/pdfUtils";
   ```
5. Re-run grep; if zero remaining importers of `pdfTemplates`, delete `src/lib/pdfTemplates.ts`.
6. For `pdfVisualElements.ts`: if grep shows zero importers, delete it. Otherwise inspect each call site; functions return null/no-op — remove the import + call where behavior is unchanged, then delete the file. Stop if removal would change behavior.
7. Verify: `npx tsc --noEmit && npm run build`.

## Phase 4 — Enable Unused-Variable Detection (Item 2)

1. Baseline count: `npx eslint src --rule '{"@typescript-eslint/no-unused-vars":"warn"}' 2>&1 | grep -c no-unused-vars`.
2. In `eslint.config.js`, replace the disabled rule with:
   ```js
   "@typescript-eslint/no-unused-vars": ["error", {
     vars: "all", args: "after-used",
     argsIgnorePattern: "^_", varsIgnorePattern: "^_",
     ignoreRestSiblings: true,
   }]
   ```
3. Run `npm run lint` and fix every violation:
   - Unused imports → delete.
   - Intentionally unused locals/params → prefix with `_`.
   - Specific known checks: `User` import in `useUpgradeTriggers.ts`; `pendingNavigation` in `MenuOutput.tsx` (trace before removing); `checkingEmail` in `InputForm.tsx`.
4. In `tsconfig.app.json`, set `"noUnusedLocals": true` and `"noUnusedParameters": true`.
5. Run `npx tsc --noEmit`; resolve any TS6133 with the same `_` convention.
6. Verify: `npm run lint && npx tsc --noEmit` (zero errors).

## Phase 5 — Refactor `useUpgradeTriggers.ts` (Item 5)

1. Create `src/config/upgradeTriggerMessages.ts` and move pure data: `UpgradeTriggerType`, `TargetTier`, `UpgradeTriggerContext`, `UpgradeTriggerMessage`, `TRIGGER_MESSAGES` (all 13 entries), `PREMIUM_DEVICES`. Export all.
2. In `src/hooks/useUpgradeTriggers.ts`, remove those declarations and add the import from `@/config/upgradeTriggerMessages`. Keep `UseUpgradeTriggersReturn` and the hook body.
3. `rg -n 'from .*useUpgradeTriggers' src`. For each file importing the moved types, switch the import path to `@/config/upgradeTriggerMessages`. Files importing only the hook function or `UseUpgradeTriggersReturn` are untouched.
4. Verify: `npx tsc --noEmit && npm run lint`.

## Phase 6 — Refactor `LocationInput.tsx` (Item 8)

1. Create `src/hooks/useNominatimSearch.ts`. Move verbatim:
   - state: `showSuggestions`, `suggestions`, `isSearching`
   - refs: `searchAbortRef`, `debounceRef`, `isComposingRef`, `pendingSearchRef`
   - functions: `performSearch`, `handleInputChange`, `handleCompositionStart`, `handleCompositionUpdate`, `handleCompositionEnd`
   - the fallback search `useEffect` (with `pendingSearchRef`/`isComposingRef` checks)
   - the `DEFAULT_SUGGESTIONS_EN` / `DEFAULT_SUGGESTIONS_ZH` arrays
   - Signature per spec (`UseNominatimSearchOptions` / `UseNominatimSearchReturn`).
2. Create `src/hooks/useGeolocation.ts`. Move verbatim:
   - state: `isLocating`, `showPermissionDialog`
   - functions: `handleGeolocation`, `handleDeclineGeolocation`
   - sessionStorage `eatae-location-asked` `useEffect`
   - Signature per spec.
3. Slim `LocationInput.tsx` to ~120–150 LOC: keep `selectedLocation`, `useFallback`, click-outside effect, `handlePlaceSelect`, `handleInputBlur`, `handleClear`, `selectSuggestion`, JSX. Wire hook return values into JSX without altering markup.
4. Verify: `npx tsc --noEmit`. Manual smoke: Google Places mode, Nominatim fallback, Chinese IME composition.

## Phase 7 — Refactor `AuthModal.tsx` (Item 6)

1. Create `src/hooks/useAuthOperations.ts`. Move `loading` state and `handleGoogleAuth`, `handleEmailContinue`, `handleSignIn`, `handleSignUp`, `handleForgotPassword` verbatim. Move `checkingEmail` only if it is JSX-bound; otherwise keep internal. Use the `UseAuthOperationsOptions` / `UseAuthOperationsReturn` shape from the spec.
2. Create `src/components/auth/CheckEmailView.tsx` containing the JSX from the `step === "check-email"` early-return block, props `{ open, onOpenChange, email, onTryAgain, t }`.
3. Create `src/components/auth/PasswordStepForm.tsx` containing the password-step JSX with the prop set from the spec (`mode`, `normalizedEmail`, `password`, `showPassword`, `hasMinLength`, `hasNumber`, `isPasswordValid`, `loading`, `onPassword`, `onShowPasswordToggle`, `onEditEmail`, `onSubmit`, `onSwitchMode`, `onForgotPassword`, `t`, `TermsText`).
4. Reduce `AuthModal.tsx` to ~150 LOC: keep `mode`/`step`/`email`/`password`/`showPassword`, derive `normalizedEmail`/`hasMinLength`/`hasNumber`/`isPasswordValid`, call `useAuthOperations`, render `<CheckEmailView>` for the check-email branch and the main Dialog (Google button + email step inline OR `<PasswordStepForm>`) for others. `TermsText` may stay inline.
5. Verify: `npx tsc --noEmit`. Manual smoke: Google OAuth, email→sign in, email→sign up→check-email view, forgot password, mode switch, modal close resets state.

## Phase 8 — Refactor `ChangePlanModal.tsx` (Item 7)

1. Create `src/config/planOptions.ts`:
   - Types: `PlanDirection`, `ValuePropGroup`, `PlanRoute` (per spec).
   - `PLAN_ROUTES`: 16 rows, one per existing `options.push({...})` in the current `planOptions` useMemo. For `fromTier === "free"`, set `fromCycle: "annual"` as the convention.
   - Helpers: `getPriceForPlan(tier, cycle)`, `getPriceLabelForCycle(toCycle, t)`, `buildDisplayName(tier, cycle, t)`.
   - `VALUE_PROPS` record per spec.
   - Export everything used in step 2.
2. In `ChangePlanModal.tsx`, import from the new module and replace the `planOptions` useMemo with the filter+map over `PLAN_ROUTES` (per spec). Delete the legacy push-chain block.
3. Create `src/components/pricing/PlanCard.tsx` rendering the target-plan-card JSX with props `{ tierName, price, priceLabel, direction, directionLabel, valueProps, tips }`. Replace the inline target-plan markup in `ChangePlanModal.tsx` with `<PlanCard ...>`.
4. Verify: `npx tsc --noEmit`. Manual smoke: every transition (Free→Home Chef, Free→Pro Host, HC Annual→PH, HC Annual→Free, HC Monthly↔Annual, PH downgrades) including `{date}` substitution.

## Phase 9 — Refactor `MenuOutput.tsx` (Item 4)

1. Create `src/hooks/useMenuActions.ts`. Move `isSaving`, `hasUnsavedChanges`, `menuSavedThisSession` state, `performSave`, `handleSaveMenu`, `handleRegenerate`, `beforeunload` effect, `canSave` derived value. Decide `isRegenerating` location per spec (in-hook only if it's not used outside). Use `UseMenuActionsOptions` shape from spec.
2. Create `src/hooks/useRecipeGating.ts`. Move `selectedDish`, `showRecipeTeaser`, `showRecipeAuthGate` state, `handleViewRecipe`, and `handleAuthFromTeaser` (only if it solely flips recipe state). Return values per spec.
3. Create `src/components/MenuDishList.tsx`. Copy the existing `{/* Dishes */}` `dishes.map(...)` block verbatim. Props `{ dishes, input, currencySymbol, fontClass, onViewRecipe, t }`.
4. Create `src/components/MenuActions.tsx`. Copy the existing `{/* Actions */}` block verbatim. Props per spec including `feedbackState`, `onSave`, `onExportPDF`, `onRegenerate`.
5. Slim `MenuOutput.tsx` (target ≤250 LOC) to: hook calls (`useMenuActions`, `useRecipeGating`, existing `useMenuFeedback`/`useSubscription`/`useUpgradeTriggers`/`useStripeSubscription`/`useAuthGate`), remaining local state (`showAuthModal`, `showExportPdfDialog`, `showWatermarkedPreview`, `showUnsavedAlert`, `pendingNavigation`, `showRefreshAuthGate`, `pendingAction`), the orchestration `useEffect` for completing pending actions, sectional render (header / manifesto / `<MenuDishList>` / totals / chef notes / `<MenuActions>` / footer), and the modal layer.
6. Verify: `npx tsc --noEmit && npm run test`. Manual smoke for every flow listed in spec Step 6.

## Phase 10 — Refactor `AdminExportDialog.tsx` (Item 9)

1. In `src/lib/pdf/pdfExporter.ts`, add and export:
   - `createOffscreenContainer(): HTMLDivElement` (fixed-position, opacity 0, zIndex −9999)
   - `fitToA4(contentElement: HTMLElement): void` (uses `A4_WIDTH`/`A4_HEIGHT` from `@/lib/pdf/types`)
   - `exportDishesPdf(dishes, menuId, language, getDishHtml)` per spec signature; body lifted from `AdminExportDialog.tsx`, replacing the inline `buildDishHtml` call with `getDishHtml(dish, i, total)`.
2. In `AdminExportDialog.tsx`:
   - Update import to: `import { exportToPdf, exportToJpg, captureCanvas, createOffscreenContainer, fitToA4, exportDishesPdf } from "@/lib/pdf/pdfExporter";`
   - Remove the now-duplicated function bodies.
   - In `handleExport`, call `exportDishesPdf(menuData.dishes, menuId, inputData.language, (dish, i, total) => buildDishHtml({ dish, dishIndex: i, totalDishes: total, language: inputData.language }))`.
3. Verify: `npx tsc --noEmit && npm run build`. Manual smoke: open dialog, export PDF / JPG / JSON in both `dishes` and `menu` scopes, change template selector.

---

## Final Verification

```bash
npx tsc --noEmit
npm run lint
npm run format:check
npm run test
npm run build
find src -name '*.tsx' -o -name '*.ts' | xargs wc -l | sort -rn | head -20
ls src/lib/pdfTemplates.ts src/lib/pdfVisualElements.ts 2>/dev/null && echo FAIL || echo OK
grep -q 'vite-cache' .gitignore || echo "Add .vite-cache-v4/ to .gitignore"
```

Housekeeping (per spec success criteria, not a feature change):
- Add `.vite-cache-v4/` to `.gitignore` if missing; `git rm -r --cached .vite-cache-v4/` if necessary.
- Trim root `tsconfig.json` so its `compilerOptions` does not duplicate keys already set in `tsconfig.app.json` (root keeps only `references` + project-level config).

Success: zero lint warnings, zero tsc errors, all tests green, no `src/` file > 300 LOC outside `src/components/ui/sidebar.tsx` and `src/integrations/supabase/types.ts`, both legacy PDF files gone, CI runs `format:check`.
