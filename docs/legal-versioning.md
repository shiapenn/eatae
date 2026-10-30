# Legal versioning

Legal wording is source-controlled, not stored in live application tables. No database migration is required.

## Add an update

1. Obtain Legal's dated source and approved languages. Change **only** documents whose effective dates actually changed.
2. Add `src/content/legal/versions/<document>/<YYYY-MM-DD>.<en|zh>.json`. Each entry has `id`, `effectiveDate`, localized `lastUpdated`, `content` and `changelog`. The registry discovers entries and sorts by effective date; “Latest” is derived and localized.
3. Copy wording verbatim. Markdown sources can use `content.markdown`; archived structured text uses `content.sections`. Never edit an old file. Preserve existing Chinese and record `unapprovedSections` plus “translation pending legal review” where no approved wording is available. Never invent translations.
4. Append the new file's SHA-256 to `version-lock.json`. Do not regenerate/change old hashes. CI compares previously committed hashes with the base revision and checks file bytes, so changing both an old file and its hash still fails.
5. Run `bun run test -- src/__tests__/legalVersions.test.tsx src/__tests__/languageProvider.test.tsx src/__tests__/languagePages.test.tsx src/__tests__/i18nCoverage.test.ts`, `bun run scripts/checkLegalVersions.ts`, and regular CI. Verify both language round trips and old version selection.

Contact links are a rendering concern: `src/config/contact.ts` is the single shared contact setting. `LegalText` renders plain email addresses and Markdown mail links with its `mailto` target without changing stored wording. Source href corrections alone may be handled explicitly with Legal approval, never disguised as content edits.

## October 30, 2026 import

Only Privacy adds October 30. Terms/Refund retain their **actual existing January 16** latest; Cookie/AI retain February 12. The uploads label the unchanged documents February 12, but January historical app wording differs materially. We do not relabel January or fabricate a February version. [Comparison](../doc/evidence/legal-language/source-comparison.md).

New English Privacy is verbatim from the upload. Chinese reuses the existing version and four supplied retention paragraphs in section 6; review is pending for changed wording in **sections 1, 2, 4, 6 and 8**. Unchanged sections **3, 5, 7, 9, 10, 11 and 12** retain existing Chinese; this is not a claim of fresh Legal approval. October date metadata is localized mechanically. No translations were invented.

## Owner questions — deliberately not corrected

- Terms §7 in both uploads says **WHATET**; the historical application says **EATAE**. Which wording should a future approved version use?
- Terms §10 says premium features “will be introduced in future updates,” although they exist.
- Refund §5 says one-time purchases are non-refundable; how should it align with the **$2.99 Menu Pass refund flow**?
- Refund §6 says **10 saved menus / 2 PDF exports per week**. Live settings `limits.free.weekly_menus=5`, `limits.free.weekly_pdfs=0`; live `get_tier_limits` returns `saved_menu_limit=-1` (unlimited) and `pdf_watermarked=false`. Stale marketing copy settings still mention 10/2 and are not authority. No settings changed.
- Should Terms or Refund receive retention wording in a separately approved, newly dated version? None was added.
