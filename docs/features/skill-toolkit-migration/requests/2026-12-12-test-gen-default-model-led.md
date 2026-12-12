# Model-led workflow — test-gen/default

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Completed
> **Priority**: P1
> **Depends On**: [Previous durable owner](./2026-09-06-model-trust-test-gen-default-revision.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

## Background

The [0.6 workflow](../../model-led-workflow/2-tech-spec.md) separates everyday development from explicit certification. This replacement owns only `test-gen/default`; its previous owner and durable evidence remain historical records. Preserve routing and authorization boundaries.

## Acceptance Criteria

- [x] Select checks for the behavior affected by test-gen work.
- [x] Call for read-only review-agent input when requested or warranted without automatic repetition.

## Related Files and Validation

- `plugin/sd0x-dev-flow-codex/skills/test-gen/SKILL.md`
- `test/test-gen-default-routing.test.js`

Inspect the unit-specific changed instructions and preserved boundaries. Canonical preflight runs this unit's registered routing and supplemental tests. These checks support Candidate Complete; independent AC acceptance and fingerprint-bound review and verification are recorded separately through the runtime.

## Progress

| Phase | Status | Note |
|---|---|---|
| Development | Complete | Native payload `bfce6be132d0961d4964fd6d1b0a2e25ae50242c302b17f9614f8e4a286ac180`. |
| Testing | Complete | Routing and static checks passed. Preflight `e376454b1e097752b3be0c6ead27df28b58a83cbfaea83538a37a3b8994cd6df`. Final audit `59d13f8e3aa074601c8b0cafde5b4604c7b6d9fb80c28e66197f8e586374c8f8` passed. |
| Acceptance | Complete | Independent AC verification and runtime-owned durable closure bind this owner. |
