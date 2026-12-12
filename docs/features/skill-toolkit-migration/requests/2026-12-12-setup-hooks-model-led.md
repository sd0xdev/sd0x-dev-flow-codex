# Model-led workflow — setup/hooks

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Completed
> **Priority**: P1
> **Depends On**: [Previous durable owner](./2026-10-03-setup-hooks-v5-native-delivery.md); [setup/default](./2026-12-12-setup-default-model-led.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

## Background

The [0.6 workflow](../../model-led-workflow/2-tech-spec.md) separates everyday development from explicit certification. This replacement owns only `setup/hooks`; its previous owner and durable evidence remain historical records. Preserve routing and authorization boundaries.

## Acceptance Criteria

- [x] Preserve the hooks setup mode and user-owned content.
- [x] Explain migration through the managed guidance block and new task.

## Related Files and Validation

- `plugin/sd0x-dev-flow-codex/skills/setup/SKILL.md`
- `test/setup-hooks-routing.test.js`
- `test/setup-hooks-workflow.test.js`

Inspect the unit-specific changed instructions and preserved boundaries. Canonical preflight runs this unit's registered routing and supplemental tests. These checks support Candidate Complete; independent AC acceptance and fingerprint-bound review and verification are recorded separately through the runtime.

## Progress

| Phase | Status | Note |
|---|---|---|
| Development | Complete | Native payload `afbdaf44f8b11f2938012f786908b8b9868211180b8097903bd8870dafd171f8`. |
| Testing | Complete | Routing and static checks passed. Preflight `1bfd6861c37ff390d5cca3c143ed12a1ba39a657f9bc86c5090a61793333447a`. Final audit `58e4872af25626198ad135121636c000f1d97ba82b5b7eb3a7bc8eed0e921ea7` passed. |
| Acceptance | Complete | Independent AC verification and runtime-owned durable closure bind this owner. |
