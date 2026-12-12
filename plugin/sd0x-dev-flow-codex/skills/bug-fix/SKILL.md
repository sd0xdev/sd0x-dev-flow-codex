---
name: bug-fix
description: "Diagnose and correct a concrete bug with regression evidence. Preserve unrelated user changes."
---

# Fix a Bug

Restore the intended invariant using a reproduction or concrete counterexample and a supported root cause. Trace enough of the real execution path to distinguish the cause from its visible symptom.

Apply the correction needed for the accepted behavior while preserving unrelated user changes and repository conventions. Avoid speculative cleanup or unrelated features. Add or strengthen behavior-focused regression coverage when feasible; otherwise state the concrete limitation and substitute evidence.

Choose checks for the affected behavior. Use the read-only `$review-agent` for independent inspection when requested or when risk warrants it. Reassess after fixes without an automatic review loop. Report the evidence and any gaps.

Report the root cause, changed behavior, regression evidence, executed checks and material residual risk. Claim gate completion only from current runtime-recorded evidence.

<!-- sd0x-routing-contract:v1 unit=bug-fix/default -->
```json
{
  "positive_triggers": [
    "Correct the invoice rounding regression and add a test that proves the root cause.",
    "Fix the failing request parser after reproducing the error and tracing its execution path.",
    "Resolve this production behavior discrepancy with the narrowest tested code change."
  ],
  "negative_boundaries": [
    "Diagnose why the parser fails but do not change any files.",
    "Implement a new invoice discount feature from the approved specification.",
    "Review the current diff without modifying production code."
  ]
}
```

<!-- sd0x-v5-native-guidance -->
Before using feature documents, load the documentation topic through the installed native contract reader with the expected plugin version. Resolve the feature through its owning resolver, validate the complete context shape, and distinguish scan failure from confirmed absence. Report Corpus scan: complete or unknown; recover unknown scans before making exhaustive claims. Repository-relative source-set paths already include the feature directory. The legacy canonical alias is role-blind and is not an authority selector.

Read exact feature intent when known and cite conflicting invariants before changing behavior. Preserve user intent. Established user instructions determine scope; the intent artifact must not be silently rewritten.
