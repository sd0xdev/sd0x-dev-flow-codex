# Model-led workflow — simplify/default

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Completed
> **Priority**: P1
> **Depends On**: [Previous durable owner](./2026-09-06-model-trust-simplify-default-revision.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

## Background

The [0.6 workflow](../../model-led-workflow/2-tech-spec.md) separates everyday development from explicit certification. This replacement owns only `simplify/default`; its previous owner and durable evidence remain historical records. Preserve routing and authorization boundaries.

## Acceptance Criteria

- [x] Select checks for the behavior affected by simplify work.
- [x] Call for read-only review-agent input when requested or warranted without automatic repetition.

## Related Files and Validation

- `plugin/sd0x-dev-flow-codex/skills/simplify/SKILL.md`
- `test/simplify-default-routing.test.js`

Inspect the unit-specific changed instructions and preserved boundaries. Canonical preflight runs this unit's registered routing and supplemental tests. These checks support Candidate Complete; independent AC acceptance and fingerprint-bound review and verification are recorded separately through the runtime.

## Progress

| Phase | Status | Note |
|---|---|---|
| Development | Complete | Native payload `b6a6e24dce517461a6a02faa1e2a63cfb875c546df6a409ee89467644dd9ab43`. |
| Testing | Complete | Routing and static checks passed. Preflight `d50f338bcd520d9da27ab723a8ec892cd2078e14df0d129bc27fd3abca090a08`. Final audit `d228a82578cc946714612ce6cab5f725092785767e984e86922866f6a981252a` passed. |
| Acceptance | Complete | Independent AC verification and runtime-owned durable closure bind this owner. |
