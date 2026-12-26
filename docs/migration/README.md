# Eatae migration off Lovable

| File | What it is | Read by |
| --- | --- | --- |
| `00-migration-brief.md` | Goal, rules, gates, known risks | Everyone |
| `01-parallel-execution-plan.md` | Agents, waves, branches, PR flow | Orchestrator |
| `02-work-packages.md` | One task card per package | Orchestrator, workers, verifier |
| `03-verification.md` | Verifier protocol and external review | Orchestrator, verifier |
| `04-owner-runbook.md` | Setup, approvals, cutover, rollback | Owner |
| `05-decisions.md` | Decisions and open questions | Everyone |
| `STATUS.md` | Current state of each package | Orchestrator writes |
| `reports/` | Worker and verifier reports | Orchestrator, owner |
| `reference/` | Lovable audit reports, unedited | As needed |

**Precedence:** brief, then plan, then work packages. Code and live evidence outrank the audit reports.

**Outside this folder:** `.agents/rules/migration.md` and `.agents/agents/` must sit at the repository root so Antigravity loads them.

**Never in the repository:** database exports, storage copies, secret values. These stay in `/Users/shiapeng/Downloads/_eatae/migration-off-lovable/`.
