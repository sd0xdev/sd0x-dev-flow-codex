# Model-led workflow — verify/fast

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Completed
> **Priority**: P1
> **Depends On**: [Previous durable owner](./2026-09-30-local-runner-verify-fast-revision.md); [verify/default](./2026-12-12-verify-default-model-led.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

## Background

The [0.6 workflow](../../model-led-workflow/2-tech-spec.md) separates everyday development from explicit certification. This replacement owns only `verify/fast`; its previous owner and durable evidence remain historical records. Preserve routing and authorization boundaries.

## Acceptance Criteria

- [x] Support independent default checks and explicit certification through the installed entrypoint.
- [x] Preserve the fast verification path and separate non-certifying checks from gate recording.

## Related Files and Validation

- `plugin/sd0x-dev-flow-codex/skills/verify/SKILL.md`
- `test/verify-fast-routing.test.js`
- `test/verify-fast-workflow.test.js`

Inspect the unit-specific changed instructions and preserved boundaries. Canonical preflight runs this unit's registered routing and supplemental tests. These checks support Candidate Complete; independent AC acceptance and fingerprint-bound review and verification are recorded separately through the runtime.

## Progress

| Phase | Status | Note |
|---|---|---|
| Development | Complete | Native payload `586fe1d4035200ce72e111b20ca6fb7e2bbe6adf26700e2dfad146c1b50d8023`. |
| Testing | Complete | Routing and static checks passed. Preflight `ace8c4b3d1ac011ccfeb8fb290fe031e9cff909db5de3ff22eddbf4caf54d23d`. Final audit `7dee67b24a358ac1fcb0ee9fe2a1c3769e577862bc8d00ad55042effc19b85e5` passed. |
| Acceptance | Complete | Independent AC verification and runtime-owned durable closure bind this owner. |
