---
name: refactor
description: "Improve a named structural concern while preserving behavior and checking compatibility."
---

# Refactor with Behavioral Proof

Improve one named structural concern while preserving externally observable behavior.

## Protocol

1. Validate the repository-relative target and inspect its callers, dependencies, tests, and guidance.
2. State the structural problem, affected boundary, behavior invariants, excluded cleanup, and rollback point.
3. Establish a focused baseline with the repository's existing checks. If the baseline fails, separate that evidence from any proposed refactor.
4. Choose coherent edit batches that preserve compatibility surfaces and avoid new product behavior.
5. Focused checks are appropriate when they discriminate regressions in the chosen batch, reuse valid baseline evidence, and validate affected integrations proportionately.
6. Inspect the final diff for hidden behavior change, dependency expansion, test weakening, or unrelated churn.
7. Choose checks for the affected behavior. Use the read-only review-agent skill for independent inspection when requested or when risk warrants it. Reassess after fixes without an automatic review loop. Report the evidence and any gaps.

## Result

Report the structural concern, preserved invariants, changed boundaries, baseline/post-change evidence, and any unverified behavior.

## Pack handoff

This canonical skill is distributed from the core plugin. Its legacy development-pack payload remains immutable migration provenance and is not a runtime routing surface.

<!-- sd0x-routing-contract:v1 unit=refactor/default -->
```json
{
  "positive_triggers": [
    "Refactor the billing module structure while preserving all external behavior.",
    "Restructure these related files around one responsibility with baseline and regression checks.",
    "Transform this implementation to remove coupling without adding features."
  ],
  "negative_boundaries": [
    "Fix the incorrect billing result and add a regression test.",
    "Implement a new billing workflow from the approved specification.",
    "Simplify this one small function by removing incidental nesting."
  ]
}
```

<!-- sd0x-v5-native-guidance -->
An explicit --mode reference-stability selects a bounded pointer conversion: 1–5 enumerated files and no --auto. Measure eligible prose/comment pointers per file before editing; the native advisory planner identifies candidates, while embedded code regions require explicit inspection. Convert only bare numeric pointers to a heading, symbol, named test or configuration key in the same referenced subject. Retain a numeric hint only beside a semantic anchor. Exclude executable strings, directives, assertions, fixtures, snapshots, generated report formats, request/ADR/review history and acceptance evidence. Do not combine this pass with restructuring or unrelated prose cleanup. Report per-file before/after counts and unresolved pointers; edits reopen the outer configured review and deterministic verification gates. This mode performs no Git mutation or automatic checkpoint.
