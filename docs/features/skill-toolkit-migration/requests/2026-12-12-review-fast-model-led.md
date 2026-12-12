# Model-led workflow — review/fast

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Completed
> **Priority**: P1
> **Depends On**: [Previous durable owner](./2026-11-01-review-fast-desktop-compatibility.md); [review/default](./2026-12-12-review-default-model-led.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

## Background

The [0.6 workflow](../../model-led-workflow/2-tech-spec.md) separates everyday development from explicit certification. This replacement owns only `review/fast`; its previous owner and durable evidence remain historical records. Preserve routing and authorization boundaries.

## Acceptance Criteria

- [x] Offer scoped read-only review-agent reports by default, including the fast review surface.
- [x] Reserve the gate protocol for explicit certification and keep report results separate.

## Related Files and Validation

- `plugin/sd0x-dev-flow-codex/skills/review/SKILL.md`
- `plugin/sd0x-dev-flow-codex/skills/review/references/default.md`
- `plugin/sd0x-dev-flow-codex/skills/review/references/review-theory.md`
- `test/review-fast-routing.test.js`

Inspect the unit-specific changed instructions and preserved boundaries. Canonical preflight runs this unit's registered routing and supplemental tests. These checks support Candidate Complete; independent AC acceptance and fingerprint-bound review and verification are recorded separately through the runtime.

## Progress

| Phase | Status | Note |
|---|---|---|
| Development | Complete | Native payload `d7328506dd94294f80376688e33a929030b93c2405e6f6b1def8730b7b5a3f73`. |
| Testing | Complete | Routing and static checks passed. Preflight `e74fab506f708c02e0bb4c8e69cded860c1f85dfd5120c5b5a27220feb984d41`. Final audit `ecf49c7967533c022ebca564115e0a3eeff85b000fb8e4d1cfd486c55306457d` passed. |
| Acceptance | Complete | Independent AC verification and runtime-owned durable closure bind this owner. |
