# TASK-003 — Make generation stages easier to follow and test

**Status: In review**

**Owner approval 2026-12-27** - "I now approve you to implement TASK-003. You have permission to commit locally."

**Next action** - Auditor checks local code `5daaa43d2fce1bd2eb42e883b96e5018b9817ea9` and [implementation evidence](../reports/TASK-003.md), runs focused tests and verifies saved outputs. Owner decides acceptance and revisits [TASK-004](TASK-004.md) and [TASK-005](TASK-005.md). No open blockers.

## In plain English

When a bench blocks a doorway, a developer needs to trace how the city chose the doorway, placed the bench and checked the route. Those steps used to share data through nested functions, making the effects of a change hard to predict.

Buildings, ground and furniture now have separate starting points and documented inputs. All 13 menu versions reproduced the small test city for their settings, and all 30 reference outputs matched. Independent review and owner acceptance remain open.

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
