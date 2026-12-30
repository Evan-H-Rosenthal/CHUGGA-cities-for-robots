# TASK-009 - Intersection and crosswalk signals

At junction 1 in seed 1622297815, the old layout gave one driver a light before the junction and another across it. [The revised junction](../../Workspace/TASK-009/signals.png) has four arms and one head for that lane. The [five-city review](../../Workspace/TASK-009/metrics.csv) still finds unserved locations. The owner decides how to handle them and the access changes. The corridor default and baseline are unchanged.

**Review decision.** The checks pass for placed equipment. Safe sites are still missing. Keep this checkpoint optional pending the owner's exception, clearance and coverage review. [Open counts and control points](../../Workspace/TASK-009/metrics.csv).

## Incomplete work and decisions

The two final cities still need safe sites for 78 incoming lanes and 201 ordinary crossing ends. Four ambiguous crossings account for another 16 ends. The owner must decide whether to authorize a wider placement search or changes to the curb and crossing layouts. The access review also remains open because one city gained a disconnected robot region. Static sightline checks need independent review. The Auditor verifies the candidate before the owner decides acceptance and default promotion.

## Scope and controls

[Approval](../tasks/TASK-009.md). Local code a90f6da641c170e7d34984f909feebc973923bdb, based on 853d6c0a5a24b9f2246f1d9012d22fa08a4a3f08. Select **Intersection and Crosswalk Signals**. Stage 2 Export Roads writes chugga-road-export/2 with the provisional signalPlan, support and head IDs, landing aims and diagnostic locations. Stage 5 recomputes against real walking strips and obstacles. After clearance, re-export to compare supports at matching stage targets. The street export remains provisional. The robot clearance stage separately evaluates actual ground.

The [planner](../../src/engine/roads/signal-plan.js) consumes exposed incoming lanes, including short and turn-only lanes. Connectors and outgoing-only legs add no demand. It projects the actual lane centers onto one perpendicular arm beyond the junction, tests mast and housing separation, then tries curb anchors with [street furniture](../../src/engine/furnishings/furniture.js). Stable score, distance, coordinate and input order break ties. Additional supports can displace other furniture. Robot rules, movement permissions, road geometry, crossings and pins are unchanged.

- [Mount assumptions](TASK-008.md) in meters. Base diameter and curb offset 0.30, vehicle bottom 4.87, arm underside 6.13, end allowance 0.30, reach at most 12. Street placement protects landings and a 1.5 long passing strip at least 1.25 wide or the buffered robot diagonal if larger. Review dimensions are estimates.
- Two pedestrian displays can share a post at 1.85 and 2.55. They face the opposite waiting probe. The [final inspection](../../src/engine/roads/signal-inspection.js) covers static plan-view sightlines and clearances. Three-dimensional visibility still needs field review. Failed searches record the demand and location. No unsafe fallback was authorized.
- [Saved original](../../Workspace/baselines/task009-before-20261229174439/1622297815/duplicate.json) at 138.040, 669.582, lane 1.3-in1, poles 1 and 2. [Driver projections](../../Workspace/TASK-009/vehicle.svg), [opposite-curb projections at 0.64 m](../../Workspace/TASK-009/opposite.svg) and [isolated map overlay](../../Workspace/TASK-009/signals.png) use actual output. The first attempt had 14 interior arm conflicts in that city. The corrected run had none. [Edge](../../Workspace/TASK-009/browser.png) also ran seed 42 through stage 2 and received the road file set in memory. Its provisional JSON had 2,133 posts and 25 diagnostics. [Browser log](../../Workspace/TASK-009/headless-trace.log).

## What changed in the reference cities

Each pair is corridor then signal. Each incoming lane and actual curb end contributes demand independently of assigned heads. Repeats count assignments beyond the first. Near counts supports on the approach side. Off axis counts displacements over 0.01 mm. Old pedestrian coverage uses explicit end links only. It does not prove legacy poles carried correctly aimed displays.

| Seed and stage | Incoming | Repeats | Missing | Near | Off axis | All ends | Uncovered | Supports |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 540810844 road export | 1825 | 317 / 0 | 598 / 48 | 616 / 0 | 116 / 0 | 2422 | 1195 / 27 | 1317 / 2539 |
| 540810844 final | 1825 | 305 / 0 | 599 / 57 | 630 / 0 | 115 / 0 | 2388 | 1190 / 157 | 1299 / 2435 |
| 1622297815 road export | 1227 | 280 / 0 | 379 / 34 | 507 / 0 | 100 / 0 | 1708 | 835 / 2 | 915 / 1782 |
| 2378081591 road export | 1687 | 327 / 0 | 464 / 53 | 653 / 0 | 289 / 0 | 2212 | 1053 / 3 | 1217 / 2294 |
| 2830733702 road export | 1724 | 354 / 0 | 549 / 83 | 623 / 0 | 130 / 0 | 2234 | 1090 / 5 | 1232 / 2320 |
| 2869955579 road export | 987 | 191 / 0 | 284 / 21 | 383 / 0 | 128 / 0 | 1302 | 641 / 7 | 705 / 1358 |
| 2869955579 final | 987 | 184 / 0 | 275 / 21 | 393 / 0 | 127 / 0 | 1286 | 639 / 60 | 700 / 1327 |

No new duplicate assignments, merged lane heads, near-side placements, reversed vehicle faces or lateral alignment errors. [Independent recount](../../Workspace/TASK-009/assess.py) checks ID ownership, capacity and projected housing conflicts. Four scramble records with 16 ends need a separate design decision. The remaining gaps identify failed searches. This does not prove that no other arrangement would fit. [Review list with IDs and positions](../../Workspace/TASK-009/review-needed.json).

Driveway and walking limits can change the final landing sites. The 540810844 replay changed 20 supports on common targets and 2869955579 changed seven. For an explanation of each moved support, group revisions by lane or end and verify target coordinates before comparing post centers.. Compare [inspection data](../../Workspace/TASK-009/candidate.json) and [per-case road and furniture files](../../Workspace/baselines/task009v3/).

Across five provisional files the corridor checkpoint missed 2,274 of 7,450 incoming lanes. The new option missed 239 across 167 approaches. Repeated assignments fell from 1,469 to zero, and near-side assignments from 2,782 to zero. Of 9,878 requested pedestrian ends, 28 ordinary ends lacked safe sites and 16 belonged to the four deferred crossings.

Across both final layouts the new option covered 2,734 of 2,812 incoming lanes, up from 1,938. The 78 remaining lanes are on 54 approaches. Of 3,674 crossing ends, 201 ordinary ends were unserved and 16 deferred. [Review records](../../Workspace/TASK-009/review-needed.json) list affected demand and locations. Neither final inspection raised static arm or sightline warnings. Keep the stage counts separate because they overlap.

## Robot access

| Seed | Walking area delta | Robot center delta | Robot components | Unreachable crossings | Changed crossing / park / building flags |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2869955579 | -40.24 | -409.85 | 56 / 56 | 4 / 4 | 0 / 0 / 0 |
| 540810844 | -76.90 | -732.30 | 59 / 60 | 12 / 12 | 0 / 0 / 0 |

Both full cities retained the same crossing, park entrance and building access flags by ID, with zero invalid polygons or overlaps. [Access data](../../Workspace/TASK-009/task009v3-access.json). A component is a connected region where the robot center can fit. The extra region on 540810844 and the area reductions need owner review.

## Reproduce

Node 22.14.0 on Windows, lockfile dependencies, defaults, 1,000 by 750. [Original 30 outputs](../../Workspace/TASK-009/reference-check.log) and [clean candidate 30 outputs](../../Workspace/TASK-009/verified.log) matched the pin. Two clean full replays from task009verified and three road replays from task009candidate form the verified set. I interrupted an extra replay of 2869955579 while closing test sessions. Its partial folder is excluded. The isolated full run for that seed matched every expected hash. The opt-in [runner](../../Workspace/TASK-009/replay.mjs) used the same order. First differences are the furniture pass for full cases and export for road-only cases. Terrain, street inputs, buildings, ground, crossings, pavement, lane layout and routing matched wherever present. [Comparison](../../Workspace/TASK-009/inputs-final.log).

~~~powershell
$cases=(Get-Content docs/baseline-v1.json -Raw | ConvertFrom-Json).cases.PSObject.Properties.Name
foreach ($seed in $cases) { node scripts/baseline/pin-baseline.mjs $seed TASK009ordinary }
node scripts/baseline/check-baseline.mjs docs/baseline-v1.json Workspace/baselines/TASK009ordinary
foreach ($seed in $cases) { node Workspace/TASK-009/replay.mjs $seed TASK009signals }
node --test test/signal-plan.test.js
node --test --test-concurrency=2 (rg --files test | Where-Object { $_ -match '\.test\.(js|mjs)$' })
npm run build
~~~

[Focused tests](../../test/signal-plan.test.js) cover missing sites, shared supports, two-way, one-way, T, skew, compound, short, unequal, turn-only, isolated and impossible cases. [182 tests passed](../../Workspace/TASK-009/tests-final.log). The [production build](../../Workspace/TASK-009/production-final.log) passed with a chunk size warning. Some seeds logged the geometry-library short segment warning on both versions. The independent Auditor checks the assignments, unresolved cases and robot access. The owner retains acceptance and any change of default.

Local Workspace artifacts stay out of Git. Use fresh output names and the clean review revision for replay. The reference and remote are unchanged.

The second opt-in run of 1622297815 matched all four stage hashes and 2869955579 matched all nine. Both came from the clean implementation revision. [Demand checks](../../Workspace/TASK-009/assess.py) use the exposed inputs and count exceptions independently. The [summary](../../Workspace/TASK-009/summary-final.log) and [access recount](../../Workspace/TASK-009/access-final.log) report both full runs.
