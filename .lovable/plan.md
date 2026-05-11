## Goal

Upgrade the PDF visual layer to **v02**: split patterns (SVG tiles) from textures (pre-rendered base64 PNG noise) so paper/silk/stone/etc. no longer render as a visible "wallpaper grid" under html2canvas, and so cloud/wave/lotus motifs become geometrically symmetric.

The two public exports (`getInlinePatternSvg`, `getInlineTextureSvg`) keep their current call signatures, so `menuTemplate.ts` and all dialogs need **no changes**.

## Files


| Action          | Path                                      | Purpose                                                                                                                           |
| --------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Replace         | `src/lib/pdf/visualSvg.ts`                | New v02 implementation: split pattern/texture systems, fixed cloud/wave/lotus, PNG-based textures with `mix-blend-mode: multiply` |
| Add             | `scripts/generateTexturePng.ts`           | Offline noise (fBm + Worley) → seamless 128×128 greyscale PNGs → base64 data URIs                                                 |
| Add (generated) | `src/lib/pdf/texturePngData.generated.ts` | Output of the script; committed to repo so runtime/CI have no script dependency                                                   |
| Add devDeps     | `package.json`                            | `sharp`, `@types/node`, plus `generate:textures` and `prebuild` npm scripts                                                       |


`menuTemplate.ts`, `pdfExporter.ts`, `templates.ts`, `renderSpec.ts`, design-token files, both export dialogs — **untouched**.

## Implementation Steps

1. **Write `scripts/generateTexturePng.ts**` verbatim from the upload — pure Node script, uses `sharp` to encode greyscale PNGs, deterministic noise so output is reproducible across machines.
2. **Install build-time deps**: `bun add -d sharp @types/node`.
3. **Run the script once** to materialise `src/lib/pdf/texturePngData.generated.ts` (real base64 PNGs, not placeholders), then commit.
4. **Replace `src/lib/pdf/visualSvg.ts**` with the v02 version. Wire it to import from the generated file:
  ```ts
   import { TEXTURE_PNG_DATA } from "@/lib/pdf/texturePngData.generated";
  ```
   (Drop the 1×1 placeholder block from the upload.)
5. **Add npm scripts** so anyone editing `TEXTURE_CONFIGS` can regenerate:
  ```json
   "generate:textures": "tsx scripts/generateTexturePng.ts"
  ```
   (Use `tsx` since the project already runs Vite/TS; avoids ts-node ESM friction.)
6. **Verify**: existing vitest suite (`menuTemplate.test.ts`, `renderSpec.test.ts`, etc.) must still pass — public API is unchanged. Then visually QA the PDF export from `ExportPdfDialog` for two seasons (one paper-textured, one silk-textured) and confirm:
  - No visible repeating grid on textures.
  - Cloud/wave/lotus patterns render symmetrically.
  - Opacity tuning constants (`BASE_OPACITY_*`, `TEXTURE_OPACITY_*`) produce subtle, non-distracting overlays.

## Design Token Contract

No changes to `src/data/design-tokens/patterns.ts` or `textures.ts`. The PatternId / TextureId enums remain the source of truth; `visualSvg.ts` continues to be the only renderer that consumes them.

## Risks & Mitigations

- `**sharp` install**: native module; on first install it pulls a prebuilt binary. If sandbox install fails, fall back to `pngjs` (pure JS) — same output shape.
- **Generated file size**: 7 textures × ~6–10 KB base64 each ≈ 50–70 KB added to bundle. Acceptable; loaded only on PDF export path.
- **html2canvas + `mix-blend-mode: multiply**`: supported in current html2canvas; if rasterization drops the blend mode in any template, we fall back to plain `opacity` (one-line edit in the texture div).

## Open Question

The upload notes the script as `npx ts-node --esm`. The project doesn't ship ts-node. I'll use `tsx` instead (zero-config, already common in Vite stacks) unless you prefer `ts-node` added explicitly.

## Review

The plan is solid and faithful to the architecture. A few targeted suggestions:

**Step 3 — Run script before replacing the file.** The plan runs the generator first, then swaps `visualSvg.ts`. Good order — don't reverse it, since the generated file needs to exist before the import is wired in.

`tsx` **choice is correct.** No notes.

**One missing step: gitignore decision.** The plan says "commit the generated file" but doesn't note that `texturePngData.generated.ts` should be explicitly *excluded* from `.gitignore` (generated files are often gitignored by convention). Worth a one-liner: `# do not ignore — committed intentionally` comment near the entry if one exists.

`mix-blend-mode` **fallback is understated.** The plan calls it "one-line edit" but the real risk is subtler: html2canvas drops `mix-blend-mode` silently when the element is inside a stacking context with `transform` or `will-change`. The menu page container uses `position: relative` which is safe, but worth explicitly verifying during QA by inspecting whether the texture `<div>` renders darker than the base background (not identical to it).

**QA scope is slightly thin.** Two seasons is the minimum. The visually highest-risk combinations are: dark variant + frost (high-contrast Worley on a dark background) and light variant + silk (lowest opacity, easiest to disappear entirely). Add those two to the QA checklist.

Everything else — scope containment, risk register, the `pngjs` fallback — is well-considered. No structural objections.