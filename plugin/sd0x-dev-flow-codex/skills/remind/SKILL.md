---
name: remind
description: "Summarize worktree evidence on request without starting a review or verification loop."
---

# Inspect Worktree Evidence

The allowlisted bundled entrypoint below performs the read-only status inspection. Summarize relevant observations in plain language. Never dispatch a reviewer or start checks from a status request.

## Bounded runtime

Resolve `<plugin-root>` as two directories above this skill's installed directory, from the current `SKILL.md` location. The runner inherits `CODEX_HOME` and `CODEX_THREAD_ID` from the current Codex shell. The runner returns JSON with `exit_code`, `stdout`, and `stderr`; parse the script's JSON from `stdout` and respect failures.

`node "<plugin-root>/scripts/runtime/runner.js" '{"entrypoint":"remind/status.js","cwd":"<repository-root>","args":[]}'`

The default observation has `next_action: none`. A pending record means no current pass is recorded. It creates no task obligation. Other conversations may own changes in this worktree.
For explicit certification questions only, explain the observed status. A review-in-progress needs a terminal result and review-findings-remain means the original subject has findings. Never reset evidence without authorization.

<!-- sd0x-routing-contract:v1 unit=remind/default -->
```json
{
  "positive_triggers": [
    "Apply the canonical remind workflow and report its evidence.",
    "Help me run the remind workflow for this repository.",
    "I need the canonical remind procedure with its safety boundaries."
  ],
  "negative_boundaries": [
    "Do not run remind; only execute deterministic repository verification.",
    "Only assess test coverage, acceptance criteria, flakiness, and verification gaps.",
    "Only review the current code changes for correctness and defects."
  ]
}
```
