---
name: reset
description: "Reset formal review and verification evidence under explicit user authorization, preserving worktree bytes."
---

# Reset Formal Evidence

Run this skill only under explicit user reset authorization. An earlier request
or ongoing authorization covering the current recovery is sufficient; ask only
when no such authority exists. Do not request the same permission again.

Reset discards current formal review and verification evidence while preserving working files. Corrupt bytes are quarantined. Report the quarantine path and `requires_new_round` flag when present. A new explicit review round is required only for fresh certification.

Resolve this skill's installed directory from the current `SKILL.md`, then run:

```bash
node "<this-skill-directory>/scripts/reset.js"
```

Report the returned fingerprint. Reset grants no pass and starts no review.
