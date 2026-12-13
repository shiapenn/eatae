# Release Runbook

- **Updated:** 2026-12-13
- **Scope:** Merging verified PRs to `main` and deploying frontend, database, and Edge Function changes to production.

## How Changes Reach Production

- **Git sync (`main`):** Merging a PR into `main` syncs code to Lovable. It does **not** publish the frontend, deploy Edge Functions, or run database migrations.
- **Frontend:** The owner clicks **Publish** in the Lovable editor. Do not use Lovable chat to publish.
- **Database:** The owner runs reviewed SQL in Lovable's SQL editor and commits the matching migration file in the PR. Reverse SQL must be written and reviewed **before** running the forward SQL.
- **Edge Functions:** Only when Edge Function code or `supabase/config.toml` changes, send **one** batched deploy request per release naming the merged commit SHA and exact function list.

## Release Sequence (Owner)

1. **Merge verified PRs only:** Merge only PRs with a `PASS` verdict on the current head SHA. Always use a **merge commit** (never force-push, rebase, or squash commits already on `main`).
2. **Merge one PR at a time:** If the next PR conflicts or its base moved in the same files, update and re-verify it before merging.
3. **Run database SQL (if any):** Execute the reviewed SQL in Lovable's SQL editor. Confirm reverse SQL is already written before running forward SQL.
4. **Deploy Edge Functions (only if Edge code or `supabase/config.toml` changed):** Send **one** batched request covering all affected functions and naming the merged commit SHA:
   > Deploy only these Edge Functions from commit `<SHA>`: `<list>`. Do not edit code, run SQL, or publish.
5. **Publish frontend:** Click **Publish** in the Lovable editor.
6. **Run post-release smoke tests:**
   - [ ] Guest, unshared menu: centered "Menu not found" page (no `L-` error reference, no retry).
   - [ ] Guest, shared menu: overview loads cleanly.
   - [ ] Free owner, unpaid menus (all three reported): PDF export is gated.
   - [ ] Paid owner: PDF export works.
   - [ ] `/menu` in a fresh private window, signed in: loads on the first try, 5 times in a row.
   - [ ] (WP-6) Share a menu, open as guest, stop sharing, open again as guest (receives 404).

### Release Batching Guidance

- Ship frontend-only stabilization PRs (e.g., WP-1 and WP-2) without waiting for backend gates (such as Gate A).
- Batch backend/Edge changes (e.g., WP-3 and WP-4) into a single backend release and a single Edge Function deploy request.
- UI that depends on a new SQL migration (such as WP-6) must not be published before its SQL has been applied.

## Rollback Procedure

- **Frontend / Edge Functions:** Revert via a **new PR** against `main` (never force-push or rewrite `main`). Merge with a merge commit, then click **Publish** for frontend changes and/or send a single Edge Function deploy request naming the revert commit SHA.
- **Database:** Every forward SQL change must have its own **reverse SQL** written and reviewed before the forward SQL is executed. To roll back a schema or data change, run the corresponding reverse SQL in Lovable's SQL editor.
