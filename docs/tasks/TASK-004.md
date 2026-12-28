# TASK-004 — Make local generation experiments fast

**Status: Approved and Implemented**

**Approval 2026-12-27** - Owner wrote "I now approve you to implement TASK-004. You have permission to commit locally." Using the proposed median limits of 10 s per focused case and 30 s for the neighborhood.

**Next action** - [Independent review](../audits/TASK-004.md) passed. Owner decides acceptance.

## In plain English

Checking a blocked sidewalk used to require either finding the right test or generating an entire city. Three small cases now show what happens when one measurement changes. A saved neighborhood repeats road and robot checks on the same streets.

All four commands finished in under one second on this workstation. The neighborhood matched the source city on 37 checks. The independent repeat passed. Owner acceptance remains open.

## Scope and guidance

- Review the stage boundaries delivered by TASK-003. Reuse the existing road conflict tests and plaza replay approach where practical.
- Supply three small, repeatable examples covering a road overlap, a furniture placement beside a walking route and robot access through a narrow opening. Include expected outcomes and one input change that flips each outcome.
- Provide a representative neighborhood replay with inspectable geometry and diagnostics. Record seed, settings, source revision, bounds and surrounding inputs. Compare the interior with its source city once. Document how roads and paths crossing the boundary are handled.
- Keep small examples and their origins in Git. Establish how future bulk runs under Exports stay local while retaining the existing TASK-002 evidence. Preserve tracked artifacts and Git history.
- Defer citywide optimization, parallelism, GPU work, algorithm fixes and historical export cleanup.

## Acceptance and validation

1. Measure the starting workflow before optimizing. On the same workstation and Node version, time three sequential runs per example from command start through usable results. Report all times, median, cache state and one-time preparation separately.
2. Proposed median targets are under 10 seconds per focused example and under 30 seconds for the neighborhood. Confirm targets at approval. Each repeat must work without rebuilding a full city. If a target is missed, identify the slowest operation and return to the owner for a scope decision.
3. Demonstrate each failure and its passing counterpart. Repeated runs must agree. Link commands and expected results from the [architecture map](../architecture.md).
4. Run affected tests and builds. Follow [baseline replay](../baseline.md) for production pipeline changes. Developer reports timings, commands and candidate revision. Auditor independently repeats the examples and checks evidence. Owner decides acceptance.
