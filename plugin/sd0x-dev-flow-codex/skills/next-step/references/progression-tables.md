# Progression Tables

These tables are advisory after the current fingerprint and runtime gate state are known.

## Code or Configuration Change

| Current evidence | Next action |
|---|---|
| Scope or requirements unclear | Requirements or technical-spec workflow |
| Implementation incomplete | Continue the active feature-dev, bug-fix, or refactor work |
| Implementation complete, tests missing | Add the acceptance-criteria and regression tests |
| Significant uncertainty or cross-module risk | Consider a scoped read-only review-agent report |
| Checks fail | Investigate, fix and retest the affected behavior |
| Required behavior demonstrated | Report actual results and relevant limitations |
| Explicit certification requested | Use review --certify followed by verify --certify for code changes |

## Documentation-Only Change

Check changed claims and links. Consider independent review when risk warrants it.

## Test Sufficiency Question

| Request | Next action |
|---|---|
| Coverage, AC traceability, flakiness, or verification-gap assessment | Explicit non-gating `$sd0x-dev-flow-codex:test-review` handoff |
| Repository correctness gate | Primary review, not test-review |
| Deterministic command evidence | Default verify runs independently |

## Investigation

| Need | Suggested workflow |
|---|---|
| Understand code structure | `$sd0x-dev-flow-codex:code-explore` |
| Trace history | `$sd0x-dev-flow-codex:git-investigate` |
| Analyze an issue | `$sd0x-dev-flow-codex:issue-analyze` |
| Assess feasibility or architecture | Feasibility-study or architecture-advice |

No table entry dispatches its suggestion automatically.
