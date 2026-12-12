# Model-led workflow — verify/precommit

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Completed
> **Priority**: P1
> **Depends On**: [Previous durable owner](./2026-09-30-local-runner-verify-precommit-revision.md); [verify/default](./2026-12-12-verify-default-model-led.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

## Background

The [0.6 workflow](../../model-led-workflow/2-tech-spec.md) separates everyday development from explicit certification. This replacement owns only `verify/precommit`; its previous owner and durable evidence remain historical records. Preserve routing and authorization boundaries.

## Acceptance Criteria

- [x] Support independent default checks and explicit certification through the installed entrypoint.
- [x] Preserve the precommit verification path and separate non-certifying checks from gate recording.

## Related Files and Validation

- `plugin/sd0x-dev-flow-codex/skills/verify/SKILL.md`
- `test/verify-precommit-routing.test.js`
- `test/verify-precommit-workflow.test.js`

Inspect the unit-specific changed instructions and preserved boundaries. Canonical preflight runs this unit's registered routing and supplemental tests. These checks support Candidate Complete; independent AC acceptance and fingerprint-bound review and verification are recorded separately through the runtime.

## Progress

| Phase | Status | Note |
|---|---|---|
| Development | Complete | Native payload `586fe1d4035200ce72e111b20ca6fb7e2bbe6adf26700e2dfad146c1b50d8023`. |
| Testing | Complete | Routing and static checks passed. Preflight `7bf95e4fd7fa423cf60374c3697783622d2583e5cecb2e429beaec3e4a31a111`. Final audit `4709e2536805951db0b0cdef6ed906d8590810eb7e05623768691e79e9e83a75` passed. |
| Acceptance | Complete | Independent AC verification and runtime-owned durable closure bind this owner. |
