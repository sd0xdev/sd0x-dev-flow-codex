# Model-led workflow — bug-fix/default

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Completed
> **Priority**: P1
> **Depends On**: [Previous durable owner](./2026-10-03-bug-fix-default-v5-native-delivery.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

## Background

The [0.6 workflow](../../model-led-workflow/2-tech-spec.md) separates everyday development from explicit certification. This replacement owns only `bug-fix/default`; its previous owner and durable evidence remain historical records. Preserve routing and authorization boundaries.

## Acceptance Criteria

- [x] Select checks for the behavior affected by bug-fix work.
- [x] Call for read-only review-agent input when requested or warranted without automatic repetition.

## Related Files and Validation

- `plugin/sd0x-dev-flow-codex/skills/bug-fix/SKILL.md`
- `test/bug-fix-default-routing.test.js`

Inspect the unit-specific changed instructions and preserved boundaries. Canonical preflight runs this unit's registered routing and supplemental tests. These checks support Candidate Complete; independent AC acceptance and fingerprint-bound review and verification are recorded separately through the runtime.

## Progress

| Phase | Status | Note |
|---|---|---|
| Development | Complete | Native payload `135ced42114de1efcfc4b4ca78637b57c7862fba02dffadeddb3abfd7d9fa619`. |
| Testing | Complete | Routing and static checks passed. Preflight `f71feb7b1a3393e5fd5dca03b95eff8ffe6c9bc4bf94a04c21c5a1191b921c6a`. Final audit `f7b8e7733c0bfca3f8e6c2b6b72db95bd2aa08f4af827c00a364f2fd4cf4bd6d` passed. |
| Acceptance | Complete | Independent AC verification and runtime-owned durable closure bind this owner. |
