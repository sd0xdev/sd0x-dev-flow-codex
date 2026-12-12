---
name: doctor
description: "Diagnose plugin installation, managed guidance and optional review evidence on demand."
---

# Diagnose the Plugin

The allowlisted bundled entrypoint below performs the read-only diagnosis.

## Bounded runtime

Resolve `<plugin-root>` as two directories above this skill's installed directory, from the current `SKILL.md` location. The runner inherits `CODEX_HOME` and `CODEX_THREAD_ID` from the current Codex shell. The runner returns JSON with `exit_code`, `stdout`, and `stderr`; parse the script's JSON from `stdout` and respect failures.

`node "<plugin-root>/scripts/runtime/runner.js" '{"entrypoint":"doctor/doctor.js","cwd":"<repository-root>","args":[]}'`

Default mode diagnoses installation, local reload state, managed guidance and observed worktree evidence. Missing transcript context limits formal review and does not prevent ordinary work. The legacy `doctor/claude` routing name is retained only for migration compatibility: Claude review is retired, and a legacy Claude provider fails closed with setup migration guidance. No Claude CLI or authentication check runs.

For stale managed guidance, use setup --guidance and start a fresh task. Only patch protection and explicit primary lifecycle events use hooks. If these are needed and unavailable, check /hooks trust. File presence alone never proves activation.

<!-- sd0x-routing-contract:v1 unit=doctor/claude -->
```json
{
  "positive_triggers": [
    "Apply the canonical doctor claude mode workflow and report its evidence.",
    "Help me run the doctor claude mode workflow for this repository.",
    "I need the canonical doctor claude mode procedure with its safety boundaries."
  ],
  "negative_boundaries": [
    "Do not run doctor claude mode; only execute deterministic repository verification.",
    "Only assess test coverage, acceptance criteria, flakiness, and verification gaps.",
    "Only review the current code changes for correctness and defects."
  ]
}
```
