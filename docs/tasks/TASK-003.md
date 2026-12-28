# TASK-003 — Make generation stages easier to follow and test

**Status: In progress**

**Owner approval 2026-12-27** - "I now approve you to implement TASK-003. You have permission to commit locally."

**Next action** - Developer captures checkpoint outputs before extraction and validates the candidate.

## In plain English

If a bench blocks a doorway, we should be able to find where the doorway was chosen, where the bench was placed and where the robot's route was checked. Today those steps share information through functions nested inside one another. That makes it hard to tell what a change might affect.

Give each step a clear starting point and a list of what it needs and produces. The same settings should still give you the same city. Older versions in the menu should still work.

## Scope and guidance

- Inventory the dependencies of buildings, ground and furniture in the [semantic pipeline](../../src/city/semantics/index.js). Include mutable geometry, seeded choices, spatial indexes, previews and callbacks.
- Extract those three stages one at a time into named modules with explicit arguments and results. Pass only the dependencies each needs. Keep the existing public entry points, worker messages, session reuse, random draw order, precision and optional park sequencing.
- Update the [architecture map](../architecture.md) with links to each of the six stages, its inputs, outputs, dependent results and nearest tests. Include the optional park step where applicable.
- Defer bulk moves, performance tuning and new replay infrastructure. Preserve algorithms, settings, checkpoints, exports and UI behavior.

## Acceptance and validation

1. Before editing, record a small deterministic case for each of the 13 menu checkpoints. Document seed, supported dimensions and overrides. Exercise each through its normal entry point to completion. Compare meaningful results before and after, including road and building counts and available access checks. Investigate existing failures separately. Smoke-test park lab navigation.
2. Add focused tests for each extracted boundary and downstream invalidation. Changing street spacing retains terrain and makes streets onward stale. Changing only a clearance input preserves stages that do not consume it. Compare reruns with fresh sessions using the same final inputs.
3. Iterate with focused tests. On the clean candidate run the full suite, production build and [pinned replay](../baseline.md) once. Require all five input sets and 30 outputs to match. Check previews and stale indicators in the browser.
4. Developer links the candidate revision, commands, checkpoint results and replay location. Auditor checks the dependencies, reruns focused tests and verifies saved evidence. Owner decides acceptance and revisits [TASK-004](TASK-004.md) and [TASK-005](TASK-005.md).
