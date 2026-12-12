# Model-led workflow — next-step/default

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Completed
> **Priority**: P1
> **Depends On**: [Previous durable owner](./2026-10-03-next-step-default-v5-native-delivery.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

## Background

The [0.6 workflow](../../model-led-workflow/2-tech-spec.md) separates everyday development from explicit certification. This replacement owns only `next-step/default`; its previous owner and durable evidence remain historical records. Preserve routing and authorization boundaries.

## Acceptance Criteria

- [x] Prioritize the stated objective over unrelated worktree changes.
- [x] Recommend formal checks only for applicable requirements and keep the handoff advisory.

## Related Files and Validation

- `plugin/sd0x-dev-flow-codex/skills/next-step/SKILL.md`
- `plugin/sd0x-dev-flow-codex/skills/next-step/references/progression-tables.md`
- `test/next-step-default-routing.test.js`
- `test/next-step-default-workflow.test.js`

Inspect the unit-specific changed instructions and preserved boundaries. Canonical preflight runs this unit's registered routing and supplemental tests. These checks support Candidate Complete; independent AC acceptance and fingerprint-bound review and verification are recorded separately through the runtime.

## Progress

| Phase | Status | Note |
|---|---|---|
| Development | Complete | Native payload `cd6c9f0f92f7c00bbbb38e999ebecff12c4c04932caad7f73e8197549cdc25a8`. |
| Testing | Complete | Routing and static checks passed. Preflight `ac7135a1e9c78366db2c016d88fcc8b8aebfc86003470f7f1f01a6ae29cda30a`. Final audit `0d40128051f7306d4eb9778c83de93d961ce8282b47d029831ab6df4f28f4011` passed. |
| Acceptance | Complete | Independent AC verification and runtime-owned durable closure bind this owner. |
