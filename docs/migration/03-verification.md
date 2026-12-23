# Verification

## Verifier protocol

1. Read the brief, the package card and the pull request diff. Do not read `reports/` or any worker explanation beyond the pull request description.
2. Check out the pull request in a separate worktree.
3. Confirm only owned paths changed.
4. Run the card's acceptance checks yourself. A claimed result does not count.
5. Try to break it: wrong user, missing token, repeated request, empty database.
6. Search the diff for secrets, live-mode settings and old project references.
7. Do not edit code or push.

## Verdict format

```text
PR / package:
Verdict: PASS | FAIL | BLOCKED
Commit checked:
Acceptance checks: item, command, result
Findings: severity (blocker, major, minor), file and line, how to reproduce
Not verified, and why:
```

Any blocker or major finding means FAIL. A check that could not run means BLOCKED, not PASS.

## Orchestrator review (internal critic)

- Does the change meet the brief, not just the card?
- Did it widen access, weaken a test or add an unplanned dependency?
- Does it conflict with another package in this wave?
- Are risk statuses backed by evidence?

A new commit after PASS needs a new verification.

## External review package (before cutover)

Save as `reports/external-review.md`:

1. What changed, with pull request links
2. Evidence for each "Done means" item
3. Schema, policy and grant diff
4. Security negative tests
5. Status of R1 to R14
6. Everything untested
7. Monthly cost estimate
8. Cutover and rollback steps
