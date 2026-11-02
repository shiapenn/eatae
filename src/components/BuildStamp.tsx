/**
 * ## Modification Guide
 * Design: semantic utility tokens; keep the stamp visible during recovery.
 * Logic: update the identifier when collecting a new regression evidence set.
 * Data: source identifier, not a claim about the published deployment.
 */
export const BUILD_STAMP = "Eatae · 20261030-phase10-v1";
export const PAGE_LOADING_STAMP = "account-pages-v1";

export function BuildStamp() {
  return (
    <output
      data-testid="build-stamp"
      data-page-loading-version={PAGE_LOADING_STAMP}
      className="fixed bottom-0 right-0 z-[10000] bg-background text-muted-foreground border border-border px-2 py-1 text-xs pointer-events-none"
    >
      {BUILD_STAMP}
    </output>
  );
}
