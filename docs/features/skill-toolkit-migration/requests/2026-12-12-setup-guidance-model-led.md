# Model-led workflow — setup/guidance

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Completed
> **Priority**: P1
> **Depends On**: [Previous durable owner](./2026-10-03-setup-guidance-v5-native-delivery.md); [setup/default](./2026-12-12-setup-default-model-led.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

## Background

The [0.6 workflow](../../model-led-workflow/2-tech-spec.md) separates everyday development from explicit certification. This replacement owns only `setup/guidance`; its previous owner and durable evidence remain historical records. Preserve routing and authorization boundaries.

## Acceptance Criteria

- [x] Preserve the guidance setup mode and user-owned content.
- [x] Explain migration through the managed guidance block and new task.

## Related Files and Validation

- `plugin/sd0x-dev-flow-codex/skills/setup/SKILL.md`
- `test/setup-guidance-routing.test.js`
- `test/setup-guidance-workflow.test.js`

Inspect the unit-specific changed instructions and preserved boundaries. Canonical preflight runs this unit's registered routing and supplemental tests. These checks support Candidate Complete; independent AC acceptance and fingerprint-bound review and verification are recorded separately through the runtime.

## Progress

| Phase | Status | Note |
|---|---|---|
| Development | Complete | Native payload `afbdaf44f8b11f2938012f786908b8b9868211180b8097903bd8870dafd171f8`. |
| Testing | Complete | Routing and static checks passed. Preflight `241cf8fbb792d9bd846e23f4728a68862afa7b63fc32e7748d95fdfd48d2a8b0`. Final audit `3d1b37d8cf7b3cbf0d83dfab0cf4d2dadd69e517a4f55bbcef6191eb669c9ec6` passed. |
| Acceptance | Complete | Independent AC verification and runtime-owned durable closure bind this owner. |
