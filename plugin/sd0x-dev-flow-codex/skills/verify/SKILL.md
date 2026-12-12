---
name: verify
description: "Run deterministic project checks independently. Explicit --certify records evidence after primary review. Fast and precommit are optional modes."
---

# Verify Repository Evidence

Default runs deterministic checks independently, before or after review. `--certify` is the only gating mode. When explicitly requested, the allowlisted bundled verifier requires the configured primary pass on the same fingerprint before recording evidence.

The bundled runtime call is:

`node "<plugin-root>/scripts/runtime/runner.js" '{"entrypoint":"verify/verify.js","cwd":"<repository-root>","args":[]}'`

Resolve `<plugin-root>` as two directories above this skill's installed directory, from the current `SKILL.md` location. The runner inherits `CODEX_HOME` and `CODEX_THREAD_ID` from the current Codex shell. Parse the runner's JSON envelope and respect its `exit_code` and `stderr`. Default and certification modes print command logs and the outcome. Fast and precommit modes return script JSON in `stdout`. Select args from the mode table below. The [bundled entrypoint](scripts/verify.js) owns ecosystem detection, command selection, execution and result recording.

| Mode | Args | Behavior |
| --- | --- | --- |
| Default | `[]` | Run project checks and report failures or fingerprint drift. No ledger write. |
| Certify | `["--mode","certify"]` | Require current configured review and record verification. |
| Fast | `["--mode","fast","--allow-fixes"]` | Fast is non-gating; available `lint:fix` then `test`. |
| Precommit | `["--mode","precommit","--allow-fixes"]` | Precommit is non-gating; available `lint:fix`, `build`, then `test`. |

Fast and precommit retain continue-all behavior through every available step after failures, report literal argv, exit codes and changed files, with no runtime gate write. They never stage, unstage, commit, push, or access gate state. Existing user authorization covering lint fixes suffices; obtain it only when absent. Without `--allow-fixes`, a detected mutating plan fails before any command runs.

Report actual commands, results and material limitations. Recheck the affected behavior after fixes. Only fresh certification requires another primary review for a changed fingerprint.

<!-- sd0x-routing-contract:v1 unit=verify/default -->
```json
{
  "positive_triggers": [
    "Apply the canonical verify workflow and report its evidence.",
    "Help me run the verify workflow for this repository.",
    "I need the canonical verify procedure with its safety boundaries."
  ],
  "negative_boundaries": [
    "Do not run verify; only execute deterministic repository verification.",
    "Only assess test coverage, acceptance criteria, flakiness, and verification gaps.",
    "Only review the current code changes for correctness and defects."
  ]
}
```

<!-- sd0x-routing-contract:v1 unit=verify/fast -->
```json
{
  "positive_triggers": [
    "Apply the canonical verify fast mode workflow and report its evidence.",
    "Help me run the verify fast mode workflow for this repository.",
    "I need the canonical verify fast mode procedure with its safety boundaries."
  ],
  "negative_boundaries": [
    "Do not run verify fast mode; only execute deterministic repository verification.",
    "Only assess test coverage, acceptance criteria, flakiness, and verification gaps.",
    "Only review the current code changes for correctness and defects."
  ]
}
```

<!-- sd0x-routing-contract:v1 unit=verify/precommit -->
```json
{
  "positive_triggers": [
    "Apply the canonical verify precommit mode workflow and report its evidence.",
    "Help me run the verify precommit mode workflow for this repository.",
    "I need the canonical verify precommit mode procedure with its safety boundaries."
  ],
  "negative_boundaries": [
    "Do not run verify precommit mode; only execute deterministic repository verification.",
    "Only assess test coverage, acceptance criteria, flakiness, and verification gaps.",
    "Only review the current code changes for correctness and defects."
  ]
}
```
