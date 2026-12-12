# Model-led workflow — refactor/default

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Completed
> **Priority**: P1
> **Depends On**: [Previous durable owner](./2026-10-03-refactor-default-v5-native-delivery.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

## Background

The [0.6 workflow](../../model-led-workflow/2-tech-spec.md) separates everyday development from explicit certification. This replacement owns only `refactor/default`; its previous owner and durable evidence remain historical records. Preserve routing and authorization boundaries.

## Acceptance Criteria

- [x] Select checks for the behavior affected by refactor work.
- [x] Call for read-only review-agent input when requested or warranted without automatic repetition.

## Related Files and Validation

- `plugin/sd0x-dev-flow-codex/skills/refactor/SKILL.md`
- `test/refactor-default-routing.test.js`

Inspect the unit-specific changed instructions and preserved boundaries. Canonical preflight runs this unit's registered routing and supplemental tests. These checks support Candidate Complete; independent AC acceptance and fingerprint-bound review and verification are recorded separately through the runtime.

## Progress

| Phase | Status | Note |
|---|---|---|
| Development | Complete | Native payload `27a4317c2510e44f23b1cef51bc4cf858fc47c69b3d9338955c0266977b1acf1`. |
| Testing | Complete | Routing and static checks passed. Preflight `ea28b1c5321e271689a45e3a27b354eb13f8b1c718e0fd1f1ae989ee95a97bc4`. Final audit `2c6239074d246b94d7aae52a3c2d6c0bc3ff838ce6fb3ce31af01c6e2a9357a5` passed. |
| Acceptance | Complete | Independent AC verification and runtime-owned durable closure bind this owner. |
