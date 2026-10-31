# Legal versioning

Legal wording is source-controlled, not stored in live application tables. No database migration is required.

## Add an update

1. Obtain Legal's dated source and approved languages. Change **only** documents whose effective dates actually changed.
2. Add `src/content/legal/versions/<document>/<YYYY-MM-DD>.r<revision>.<en|zh>.json`. Each entry has unique `id`, `effectiveDate`, positive integer `revision`, localized `lastUpdated`, `content` and `changelog`. Existing entries without a revision are r1. The registry orders by **(effective date, revision)**; “Latest” and “Superseded” are derived and localized. Only a duplicate **(date, revision)** is forbidden; an approved same-day revision is append-only, never an overwrite.
3. Copy wording verbatim. Markdown sources can use `content.markdown`; archived structured text uses `content.sections`. Never edit an old file. Preserve existing Chinese and record `unapprovedSections` plus “translation pending legal review” where no approved wording is available. Never invent translations.
4. Append the new file's SHA-256 to `version-lock.json`. Do not regenerate/change old hashes. CI compares previously committed hashes with the base revision and checks file bytes, so changing both an old file and its hash still fails.
5. Run `bun run test -- src/__tests__/legalVersions.test.tsx src/__tests__/languageProvider.test.tsx src/__tests__/languagePages.test.tsx src/__tests__/i18nCoverage.test.ts`, `bun run scripts/checkLegalVersions.ts`, and regular CI. Verify both language round trips and old version selection.

Contact links are a rendering concern: `src/config/contact.ts` is the single shared contact setting. `LegalText` renders plain email addresses and Markdown mail links with its `mailto` target without changing stored wording. Source href corrections alone may be handled explicitly with Legal approval, never disguised as content edits.

## Final October 31, 2026 import

Owner explicitly requested all five supplied documents become current, resolving the supplied summary's “AI unchanged” conflict. Added **2026-10-31 r1 EN/ZH** for Terms, Privacy, Refund, Cookie and AI (10 files). All28 earlier hashes are unchanged;38 language entries are protected. The AI English body matches February, but all7 Chinese sections differ; its supplied printed **Last Updated February12** remains unchanged, while its owner-approved import/publication version is October31. This metadata/summary inconsistency is flagged in Legal feedback rather than rewriting wording. The summary itself is source evidence, not a sixth legal page.

All12 Markdown originals (including summaries) are copied byte-for-byte under `docs/legal-drafts/2026-10-31_<original-name>.md`; no prior draft overwritten. Compare uploaded bytes and hashes before import. Section numbers/title positions and exact list counts pass for every pair; no editor notes or legacy contact target in new sources. Terms' supplied bold “Deleted menus and account deletion” label (and Chinese equivalent) is promoted to h3; Chinese Refund §4 six bullet markers become ordered markers 1–6 (wording/order preserved); final trailing newline standardized. Other wording, section levels, clause order and text are unchanged. The immutable new JSON changelog describes structure-only normalization broadly; the complete per-file details live in the import report. Full section/list/normalization evidence: `doc/evidence/legal-final-oct31/import-report.json`.

The editor-note validator now rejects parenthesized/italic text beginning `注：` or `Note:`. It does not remove operative legal clauses. Test historical October30 source against its specific archived entry, not against Latest; new final-source tests check all5 newly current versions. Preserve Privacy October30 r1 pending metadata and r2 complete source, both selectable, plus allJanuary/February archives.

Legal-only changes never alter pricing/access/quota/refund/deletion/retention behavior, deploy functions, schedule jobs or touch live data. Source/live mismatches are listed as **product change needed** in the gap checklist. Age-based export cleanup and removal of external IP/font sources were already implemented/deployed in the preceding task; no automated expiry schedule exists. Do not mislabel completed implementation as pending simply because scheduled execution remains disabled.

## October 30, 2026 import

The earlier Privacy-only import remains immutable as **2026-10-30 r1**, including its pending-translation metadata. The owner's corrected complete English/Chinese October sources now add **Terms r1, Refund r1, Privacy r2**. January Terms/Refund stay archived; Privacy r1 stays selectable as superseded. Privacy r2 uses supplied complete Chinese and has no pending marker. All 22 earlier language-file hashes remain unchanged; six new hashes are appended (28 total).

Cookie/AI keep February 12 versions unchanged. Supplied English section wording matches (document-title capitalization differs); Chinese Cookie §§1–8 and AI §§1–7 differ and are **not published** under the existing date. Legal must provide a new dated version. See [gap checklist](legal-gap-checklist.md).

Sources are saved byte-for-byte in `docs/legal-drafts/Updated_on_Oct_30_2026_{en,cn}.md`. The earlier complete Chinese upload was not stored and cannot be recovered here; `Updated_on_Oct_30_2026_cn.superseded.md` explicitly preserves a recovered published Privacy r1 snapshot, **not** a claim of original-upload fidelity.

Normalization changes only Markdown: align section/subsection heading depths, make Terms §5.6's supplied bold deletion label a visible subheading, contact lists (Terms13/Privacy12/Refund10), Refund4 numbered steps and nested-list indentation. Cookie8 normalization is comparison-only. Refund6's different Chinese item order is preserved. The Chinese Refund5 editor note is excluded from the published entry, recorded in its changelog and quoted in feedback; source draft unchanged.

## How to publish a legal update

Accept one Markdown file per document/language (or the five-document combined format used here). Example:

```sh
bun run legal:new privacy 2026-11-01 1 /tmp/privacy.en.md /tmp/privacy.zh.md
```

The script validates section numbering/title positions and exact list counts, rejects legacy `•`, retired mail targets/editor notes, writes EN/ZH **draft** JSON and a draft changelog to `docs/legal-drafts/scaffold/`, and refuses overwrite. It never updates runtime entries or locks. Review effective dates/localized labels/changelog, then copy the approved pair into `src/content/legal/versions/privacy/`. To supersede same-day r1, use revision `2` and a new id/file; do not rename/change r1.

Set `strictBilingual: true` for complete approved imports. CI checks every numbered subsection too; different item wording/order is a Legal review, not something the parser fixes. Historical pending versions are deliberately excluded from strict parity but remain hash-protected.

Append hashes for **only new files** to `src/content/legal/version-lock.json`, using SHA-256 of exact file bytes. Do not run a blanket hash update to hide an archive edit. `bun run scripts/checkLegalVersions.ts` checks file/hash parity, prior committed hashes, metadata/unique date+revision, no missing language/latest, and strict EN/ZH lists. Full CI compares `LEGAL_BASE_REF` with the prior push/PR base; even editing an old source and replacing its hash fails. Run legal/i18n tests, normal CI, and browser archives/language/persistence checks before publication.

## Owner questions — deliberately not corrected

- Corrected Terms §7 now says EATAE, §10 describes available features, and Refund §6 states current Free limits. These are supplied new-version wording, not archive edits.
- Menu Pass refund eligibility, billing retention, autosave/location/expiry claims and operational notices remain questions. Complete evidence and requested Legal decisions are in [legal-gap-checklist.md](legal-gap-checklist.md).
