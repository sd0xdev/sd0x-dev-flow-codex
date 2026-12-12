# Model-led workflow — verify/default

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Completed
> **Priority**: P1
> **Depends On**: [Previous durable owner](./2026-09-30-local-runner-verify-default-revision.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

## Background

The [0.6 workflow](../../model-led-workflow/2-tech-spec.md) separates everyday development from explicit certification. This replacement owns only `verify/default`; its previous owner and durable evidence remain historical records. Preserve routing and authorization boundaries.

## Acceptance Criteria

- [x] Support independent default checks and explicit certification through the installed entrypoint.
- [x] Preserve the default verification path and separate non-certifying checks from gate recording.

## Related Files and Validation

- `plugin/sd0x-dev-flow-codex/skills/verify/SKILL.md`
- `test/verify-default-routing.test.js`
- `test/verify-default-workflow.test.js`

Inspect the unit-specific changed instructions and preserved boundaries. Canonical preflight runs this unit's registered routing and supplemental tests. These checks support Candidate Complete; independent AC acceptance and fingerprint-bound review and verification are recorded separately through the runtime.

## Progress

| Phase | Status | Note |
|---|---|---|
| Development | Complete | Native payload `586fe1d4035200ce72e111b20ca6fb7e2bbe6adf26700e2dfad146c1b50d8023`. |
| Testing | Complete | Routing and static checks passed. Preflight `996d78a22cdd65aa80dac78ff95a99b892b7174017eaccde5c0db7fccfba8ab1`. Final audit `35579abfa9f6294341238e75bde53ff7dca891f3753fd1b59b19e0cda6fa382e` passed. |
| Acceptance | Complete | Independent AC verification and runtime-owned durable closure bind this owner. |
