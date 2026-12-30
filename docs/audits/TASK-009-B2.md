# TASK-009 — Seed 42 after shared corners

The saved street map has lights at all eight named junctions. The app can change placements when sidewalks and furniture arrive. We need the matching view to explain the owner's pink dots. The owner decides whether to authorize moving arms and testing an extension.

Reviewed 7b64dc1 at a5ac0ca0efbc1f1129292c22bf9b8254c8dfc7d2 against the [Pass B report](../reports/TASK-009.md). Local evidence under Workspace/TASK-009, roads-42 folder ending 19-53-05-461Z, roads.json. Provisional plan, 2075 posts and 81 double pedestrian mounts agree with the report. Export revision metadata alone cannot establish a clean candidate.

Minimal reproduction in Node: parse roads.json. For each intersectionTraffic ID find crossings whose junction coordinates match its at within 0.001 m. Join signalPlan.pedestrianHeads by crossingId and endIndex and diagnostics by crossingId or context.junctionId. All listed ordinary ends have assignments. No diagnostic matched these eight junctions. The three ordinary no-safe-landing records instead refer to junctions 136 and 249. Confirm stage and coordinates before explaining the owner's marks.

| Junction | Crossing IDs | Observation |
| --- | --- | --- |
| 123 | 467–470 | 467 and 470 use separate supports. |
| 85 | 338–340 | Mast 270 has no pedestrian display. Verify approach by direction. |
| 118 | 450–453 | 450 and 453 use separate supports. |
| 264 | 929–932 | 929 and 931 use separate supports. |
| 14 | 103–106 | 104 uses supports 42 and 1296. |
| 169 | 622–625 | 623 uses supports 587 and 1754. |
| 263 | 925–928 | 926 uses supports 941 and 1990. |
| 160 | 592–595 | 593 uses supports 551 and 1730. |

Medium priority. Existing mast selection rewards proximity before testing mount feasibility. The first sharing pass consumes ends before dedicated pairs are considered. A better shared site may exist. No claim of physical feasibility yet. No city regeneration or browser verification in this review.
