# Model-led workflow — doctor/claude

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Completed
> **Priority**: P1
> **Depends On**: [Previous durable owner](./2026-09-30-local-runner-doctor-claude-revision.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

## Background

The [0.6 workflow](../../model-led-workflow/2-tech-spec.md) separates everyday development from explicit certification. This replacement owns only `doctor/claude`; its previous owner and durable evidence remain historical records. Preserve routing and authorization boundaries.

## Acceptance Criteria

- [x] Describe opt-in formal review diagnostics separately from ordinary work.
- [x] Direct users with stale guidance to a scoped migration.

## Related Files and Validation

- `plugin/sd0x-dev-flow-codex/skills/doctor/SKILL.md`
- `test/doctor-claude-routing.test.js`
- `test/doctor-claude-workflow.test.js`

Inspect the unit-specific changed instructions and preserved boundaries. Canonical preflight runs this unit's registered routing and supplemental tests. These checks support Candidate Complete; independent AC acceptance and fingerprint-bound review and verification are recorded separately through the runtime.

## Progress

| Phase | Status | Note |
|---|---|---|
| Development | Complete | Native payload `59fa740ed2d4483a0801a7010003cd115141627006870ff394967f117f3e2585`. |
| Testing | Complete | Routing and static checks passed. Preflight `854ed9fd7b9dddca69926a842bde816c0d2dee9d4d3061bf64aca46f4ab7fc2f`. Final audit `34153c5f9a50c011b095ddd4831d800313fe16bb0ee054aba996afe659b96d4f` passed. |
| Acceptance | Complete | Independent AC verification and runtime-owned durable closure bind this owner. |
