# TASK-009 - Intersection and crosswalk signals

## Pass B2b — Reconsider pedestrian supports

The planner now tries shared pedestrian supports before committing a junction's layout. The Seed 42 checkpoint retained every served end and every vehicle assignment. None of the eight reported missing displays could be added with fixed vehicle arms. The Auditor can review the comparison and the remaining placement limits before the owner decides on B2c.

Code revision `7ba2c388b46b396707ff9ebde1961341dd5afb16`. The [same-input comparison](../../Workspace/TASK-009/B2b-20261230-snapshot-checked/same-input-comparison.json) uses the city stored in the [owner's final checkpoint](../../Workspace/TASK-009/mapgenerator-checkpoint-6.json). The prior planner reproduced all 2,076 posts, 1,958 pedestrian heads, 1,472 vehicle heads and diagnostics from that checkpoint. Regenerating the city from the road export alone produced different building and support layouts, so those runs are excluded from the acceptance comparison. The saved city supplies the original geometry directly.

| Seed 42, final stage | Prior planner | B2b |
| --- | ---: | ---: |
| Posts | 2,076 | 2,076 |
| Pedestrian heads | 1,958 | 1,958 |
| Posts with two pedestrian heads | 30 | 51 |
| Vehicle posts also carrying pedestrian heads | 978 | 957 |
| No safe landing | 70 | 70 |
| Vehicle sightline warnings | 2 | 1 |

Forty-four ends changed support. No ends were lost or gained. Vehicle positions and heads, crossing geometry and access flags were unchanged. There were no duplicate heads, near-side or wrong-facing vehicle heads, or new inspection warnings. The remaining sightline warning is lane `149.2-in2`. Robot-center area changed from 94,559.073 to 94,558.460 m² as furniture moved, with no lost crossing, park entrance or building entrance access. The [instrumented replay](../../Workspace/TASK-009/B2b-20261230-trace/trace-summary.json) produced the same candidate JSON SHA-256 as the uninstrumented replay.

| Junction | Focus end | Curb x, y (m) | Missing before → after | Walking supports before → after |
| --- | --- | --- | --- | --- |
| 14 | 102/1 | 470.280, 243.265 | 1 → 1 | 6 → 6 |
| 85 | 337/0 | 353.229, 309.437 | 1 → 1 | 5 → 5 |
| 118 | 449/1 | 723.600, 240.151 | 1 → 1 | 7 → 7 |
| 123 | 463/0 | 783.821, 127.805 | 1 → 1 | 7 → 7 |
| 160 | 587/0 | 818.372, 158.804 | 1 → 1 | 7 → 7 |
| 169 | 617/1 | 491.844, 228.435 | 1 → 1 | 7 → 7 |
| 263 | 919/0 | 969.057, 157.738 | 1 → 1 | 7 → 7 |
| 264 | 922/0 | 969.639, 240.060 | 1 → 1 | 7 → 7 |

At 14 and 169 the nearby vehicle poles 56 at (469.459, 243.770) and 601 at (492.162, 229.545) fail visibility. At 118 the provisional crossings 450 and 453 correspond to final crossings 446 and 449. Their adjacent ends are included in the shared-corner search. The new shared-site trials there failed landing depth. At 263 the search included exact finite curb vertices at existing setbacks. Sixteen distinct vertex trial results failed landing depth across that junction. A trial for 919/0 and 920/0 at (968.422, 159.833), 2.189 m from the focus curb, failed visibility. At 160 a trial for 587/0 and 588/0 at (817.737, 160.899), also 2.189 m from the curb, failed visibility. The trace records other trial reasons and examples. These are sampled results and do not prove that every possible mounting position is impossible.

The installer checks ground, bypasses and obstacles without registering trial posts. The planner compares layouts and commits only the selected one. A pedestrian base is also rejected if it blocks a fixed vehicle sightline. Exact vertex setbacks use the existing mounting dimensions. No road, crossing, default, pin or vehicle-arm changes were made.

The [focused tests](../../test/signal-plan.test.js) passed 23 cases, including a previously claimed end, a movable pedestrian mast, blocked corners, opposing banks, exact vertices and vehicle sightline protection. `npm run build` passed with the existing large-chunk warning. The snapshot replay and instrumented repeat used seed 42, 1,000 × 750 m, final clearance and the saved robot settings. Full pinned verification remains deferred to combined acceptance as specified in the task. B2c requires explicit owner approval for vehicle alternatives. B2d and Passes C and D remain unimplemented.

~~~powershell
node --test test/signal-plan.test.js
npm run build
node --max-old-space-size=8192 Workspace/TASK-009/b2b-snapshot-replay.mjs prior Workspace/TASK-009/mapgenerator-checkpoint-6.json Workspace/TASK-009/CHUGGA-roads-42-2026-12-30T19-53-05-461Z/roads.json Workspace/TASK-009/B2b-fresh-prior
node --max-old-space-size=8192 Workspace/TASK-009/b2b-snapshot-replay.mjs checked Workspace/TASK-009/mapgenerator-checkpoint-6.json Workspace/TASK-009/CHUGGA-roads-42-2026-12-30T19-53-05-461Z/roads.json Workspace/TASK-009/B2b-fresh-checked
python Workspace/TASK-009/b2b-compare.py Workspace/TASK-009/B2b-fresh-prior/candidate.json Workspace/TASK-009/B2b-fresh-checked/candidate.json
~~~

The local `prior` replay uses the pre-B2b source copy. The checked replay uses the committed implementation. Bulk evidence and local replay helpers remain under `Workspace/TASK-009`.

## Pass B2a — Final-stage evidence

The saved Clearance view contains all eight reported missing walk displays. The [local fixtures](../../Workspace/TASK-009/B2-20261230-handoff/summary.json) identify each crossing end and nearby support. No placements changed in this handoff. Pass B2b is the next implementation step.

The [checkpoint](../../Workspace/TASK-009/mapgenerator-checkpoint-6.json) is seed 42, 1,000 × 750 m, stage 6, with a final signal plan and 2,076 posts. SHA-256 is 34119509fc81ade87202292adb024b73123d286e99bae384bdc90e596bbb29a9. The [provisional road export](../../Workspace/TASK-009/CHUGGA-roads-42-2026-12-30T19-53-05-461Z/roads.json) has 2,075 posts and SHA-256 9682efca99d9fb4694d96b923ccafffd3945e5e8c899866a68e204c3a497656e. Its crossing IDs and assignments cannot substitute for the final-stage ones.

| Junction | Crossing/end | Curb in meters | Served / missing ends | Poles carrying walk heads |
| --- | --- | --- | --- | --- |
| 14 | 102/1 | 470.280, 243.265 | 7 / 1 | 6 |
| 85 | 337/0 | 353.229, 309.437 | 5 / 1 | 5 |
| 118 | 449/1 | 723.600, 240.151 | 7 / 1 | 7 |
| 123 | 463/0 | 783.821, 127.805 | 7 / 1 | 7 |
| 160 | 587/0 | 818.372, 158.804 | 7 / 1 | 7 |
| 169 | 617/1 | 491.844, 228.435 | 7 / 1 | 7 |
| 263 | 919/0 | 969.057, 157.738 | 7 / 1 | 7 |
| 264 | 922/0 | 969.639, 240.060 | 7 / 1 | 7 |

The saved rejection record for 14 identifies vehicle pole 56 at 469.459, 243.770 and reports visibility. At 169 it identifies pole 601 at 492.162, 229.545 with the same reason. Neither 160 nor 263 has a pole within 2.45 m of the reported curb. Their fixtures include sampled centers, base and bypass checks, nearby furniture, walking surfaces, curb edges and landing probes.

The checkpoint does not store the original pre-placement walking ground or individual site rejection traces. The fixture checks reconstruct walking ground from final surfaces with signal bases restored, retain other final furniture, and infer bypasses from the mounting rules. At 160 and 263, each has 152 samples, 76 fail base coverage and 77 fail bypass coverage in that reconstruction. Checks can overlap. These counts cannot establish the original failure for every candidate. B2b must use the live placement checks before accepting a move.

The final plan has 1,958 pedestrian heads, 70 no-safe-landing records and four ambiguous crossings. The [focused tests](../../test/signal-plan.test.js) passed 20 cases. No generation, clearance replay or production code changes were made for this evidence pass. The checkout was a5ac0ca. Original exports remain intact.

~~~powershell
node --max-old-space-size=4096 Workspace/TASK-009/b2a-fixtures.mjs Workspace/TASK-009/mapgenerator-checkpoint-6.json Workspace/TASK-009/B2-fresh
python Workspace/TASK-009/b2a-summary.py Workspace/TASK-009/mapgenerator-checkpoint-6.json Workspace/TASK-009/CHUGGA-roads-42-2026-12-30T19-53-05-461Z/roads.json Workspace/TASK-009/B2-fresh
node --test test/signal-plan.test.js
~~~

## Pass B — Prefer shared corners

Pedestrian displays now try a suitable existing pole first. For two crossings at the same corner, the planner checks both mounting orders and prefers a site that serves both ends. It retains the single-post fallback. Vehicle arms and mounting limits remain fixed. Pass C awaits owner approval.

The [owner’s seed-42 export](../../Workspace/TASK-009/CHUGGA-roads-42-2026-12-30T19-08-20-552Z/roads.json) is a provisional 1,000 × 750 m layout. Its recorded revision is 3218bb4 with local modifications. The original file remains intact. Replanning its saved geometry on the Pass A code reproduced all original pole assignments within 0.001 m. The [checked comparison](../../Workspace/TASK-009/pass-b-checked-20261230/comparison.json) records the source hash and results for Pass B.

| Seed 42, provisional | Before | Pass B |
| --- | ---: | ---: |
| Total posts | 2,137 | 2,075 |
| Pedestrian heads | 2,039 | 2,039 |
| Shared pedestrian poles | 19 | 81 |
| Vehicle poles with pedestrian heads | 1,009 | 1,009 |

All vehicle assignments and pole positions were preserved. No pedestrian end was lost or gained. 129 ends moved to another support. Static inspection found the same two vehicle sightline warnings before and after, with zero new warnings. This check covers the saved provisional geometry and poles. Final furniture and robot access still need the combined verification.

The [local evidence](../../Workspace/TASK-009/pass-b-after-20261230/evidence.json) lists the new shared pairs. See [junction 68](../../Workspace/TASK-009/pass-b-after-20261230/junction-68.svg) and [junction 3](../../Workspace/TASK-009/pass-b-after-20261230/junction-3.svg) for before/after views. The named junctions 81, 13, 169, 135 and 10 retained their pedestrian assignments. Junction 68 gained one shared pedestrian pole. Other named views are in the same folder.

The planner records rejected nearby poles and their failed checks. Tests cover an existing mast, a blocked site, a better shared corner, wrong facing and finite curb-offset intersections. [20 focused tests passed](../../Workspace/TASK-009/pass-b-after-20261230/focused-tests.log), and the [production build passed](../../Workspace/TASK-009/pass-b-after-20261230/build.log) with the existing chunk-size warning.

Code revision 7b64dc13e15b5ce527a7e03abddf3695b452a1ce. The local comparison used the following commands with fresh output names. The scripts and bulk evidence remain in the local Workspace folder.

~~~powershell
$roads = 'Workspace/TASK-009/CHUGGA-roads-42-2026-12-30T19-08-20-552Z/roads.json'
node Workspace/TASK-009/pass-b-compare.mjs $roads Workspace/TASK-009/pass-b-new
node --test test/signal-plan.test.js
npm run build
~~~

Full-city access, the pinned suite and the remaining optional cases are deferred until the passes are combined. Passes C and D remain proposed. The owner retains acceptance and default selection.

## Pass A — Explain the markers

Pink markers now identify the specific approach, lanes or crossing end needing review. Select a marker or its entry in the traffic inspector to highlight the affected geometry. The inspector shows the generation stage, reason and whether a support exists. Placement rules remain unchanged. The owner still needs to identify the original seed-42 view before its reported markers can be reproduced.

The [exploratory seed-42 export and evidence](../../Workspace/TASK-009/seed42-2026-12-30T18-45-02-844Z/) use default 1,000 × 750 m settings, Intersection and Crosswalk Signals, and the provisional roads stage. The original owner export and settings were unavailable. [Independent ID counts](../../Workspace/TASK-009/seed42-2026-12-30T18-45-02-844Z/independent-check.json) found 1,472 of 1,491 incoming lanes and 2,039 of 2,058 crossing ends assigned, with no duplicates or unexpected IDs. These counts include ambiguous crossings in the demand.

| Junction | Explanation in the exploratory export |
| --- | --- |
| [135](../../Workspace/TASK-009/seed42-2026-12-30T18-45-02-844Z/junction-135.svg) | One missing vehicle assembly for approach 135.3. All sampled sites failed the far-side range check. Both crossings have all ends assigned. |
| [10](../../Workspace/TASK-009/seed42-2026-12-30T18-45-02-844Z/junction-10.svg) | One missing vehicle assembly for approach 10.3, covering two lanes. All sampled sites failed the far-side range check. Both crossings have all ends assigned. |
| [68](../../Workspace/TASK-009/seed42-2026-12-30T18-45-02-844Z/junction-68.svg) | No marker within 16 m. All four incoming lanes and six crossing ends are assigned. |
| [81](../../Workspace/TASK-009/seed42-2026-12-30T18-45-02-844Z/junction-81.svg) | West and south approaches are assigned. No marker within 16 m. |
| [13](../../Workspace/TASK-009/seed42-2026-12-30T18-45-02-844Z/junction-13.svg) | West and east approaches are assigned. The south approach has no incoming lanes. No marker within 16 m. |
| [169](../../Workspace/TASK-009/seed42-2026-12-30T18-45-02-844Z/junction-169.svg) | The north approach is assigned. No marker within 16 m. |

The saved [inspection inputs](../../Workspace/TASK-009/seed42-2026-12-30T18-45-02-844Z/inspection.json) contain local curb segments, sidewalk, pavement, water, posts, crossing probes and per-candidate rejection reasons for the named search areas. The provisional stage has no buildings or final furniture. Rejected alternatives at a served approach do not indicate a missing assignment. The before and after views compare marker presentation on the same exported layout.

The reported west, south, east and north markers could not be reproduced as missing assignments with these defaults. Please provide the marked screenshot or road JSON, dimensions, settings and last completed stage to identify the original cases. No marker was removed on the strength of appearance alone. Only exact served demands without an overlapping inspection warning are eligible for removal.

Pass A adds diagnostic context to the optional signal plan and titles and highlights to diagnostic SVG exports. The saved export preceded the final addition of per-lane installed fields to the context. Its placement and IDs are unchanged. Passes B–D remain proposed. Full pinned and optional city replays are deferred until the passes are combined as specified in the task.

Code revision 75b1bce160391c6183ad98c915d0429be8737e48. The [focused tests](../../test/signal-plan.test.js) passed 14 cases. The [repository test run](../../Workspace/TASK-009/seed42-2026-12-30T18-45-02-844Z/tests-repo.log) passed 188 cases and the [production build](../../Workspace/TASK-009/seed42-2026-12-30T18-45-02-844Z/build-standalone.log) passed with the existing chunk-size warning. Unrestricted `npm test` also discovered five failing test files in the archived `Workspace/TASK-009/reference` copy. The scoped run used the files under `test/` only.

~~~powershell
$tests = @(rg --files test | Where-Object { $_ -match '\.test\.(js|mjs)$' })
node --test --test-concurrency=2 @tests
~~~

~~~powershell
node --test test/signal-plan.test.js
npm test
npm run build
node Workspace/TASK-009/pass-a-replay.mjs
python Workspace/TASK-009/pass-a-evidence.py <fresh-seed42-folder>
~~~

## Previous implementation

The approved implementation is complete with the owner's requested anomaly treatment. The generator marks unresolved pole sites and flagged physical supports in magenta and explains the problem in the traffic inspector. Exports retain the anomalous status and demand IDs. Owner-directed realism exceptions remain visible.

## Owner disposition and completion

The owner instructed, “Finish the current scope and mark those traffic poles as ‘anomalous’ (in a different color in the generator).” This replaces the earlier request to eliminate every placement gap. Road and crossing layouts retain their existing geometry. An unbuilt site has a magenta marker and physicalSupport=false. A flagged installed support has status=anomalous. Markers do not imply that a pole has been physically installed. No unresolved site is silently treated as covered.

The finer search tries 0.25 m curb steps and the existing 0.19, 0.30, 0.45 and 0.65 m setbacks after the initial search fails. A real-ground regression verifies that the recovered support and bypass fit. Failed vehicle searches now report rejected candidates by reason, including the 12 m arm limit, arm conflicts and ground clearance. Coverage counts derive from incoming lanes and actual crossing ends. The inspector distinguishes complete coverage from placement review.

Current implementation ec8bc815ad4b6927817632e9d27ae01104072214 is committed locally. Placement replays ran the same generator code at e8cb9dc and its test-only successor 3ded99e. The final anomaly annotation and display change was checked separately against those saved layouts using current code. [Annotation and SVG checks](../../Workspace/TASK-009/completion/presentation.log) and [browser view](../../Workspace/TASK-009/completion/view.png) show the requested treatment.

## Final coverage and anomalies

| Seed | Stage | Incoming lanes | Anomalous missing heads | Crossing ends | Anomalous unserved ends | Installed supports |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1622297815 | roads | 1227 | 34 | 1708 | 1 | 1783 |
| 2378081591 | roads | 1687 | 50 | 2212 | 1 | 2296 |
| 2830733702 | roads | 1724 | 76 | 2234 | 4 | 2324 |
| 2869955579 | roads | 987 | 19 | 1302 | 6 | 1360 |
| 2869955579 | furniture | 987 | 19 | 1286 | 53 | 1334 |
| 540810844 | roads | 1825 | 47 | 2422 | 13 | 2553 |
| 540810844 | furniture | 1825 | 55 | 2388 | 143 | 2449 |

Across five road exports, missing vehicle heads fell from 239 to 226 and unserved ends from 44 to 25. Across the two final furniture passes, missing vehicle heads fell from 78 to 74 and unserved ends from 217 to 196. The latter includes 16 ends on the four deferred crossings, leaving 180 ordinary ends without safe supports. These are now owner-directed anomalies. Counts from different stages overlap.

All seven audited outputs have zero duplicate heads, near-side heads, wrong-facing heads, projected lane alignment errors and conflicting arms. Both final static mount inspections returned no additional warnings. [Independent audits](../../Workspace/TASK-009/completion/), [final exception locations](../../Workspace/TASK-009/completion/final-exceptions.json), and [annotated exported plans](../../Workspace/TASK-009/completion/540810844-furniture-plan.json).

## Verification and remaining review

- [All 185 tests passed](../../Workspace/TASK-009/completion/final-tests.log). The focused suite includes the finer search, actual curb setback and anomaly classification. [Production build passed](../../Workspace/TASK-009/completion/final-build.log) with its existing chunk-size advisory.
- Five road cases and both full cases ran once on the corrected placement implementation under Workspace/baselines/task009-completion. Each manifest records settings, code revision and timings. [Input and boundary comparisons](../../Workspace/TASK-009/completion/inputs.log) confirm matching terrain, streets, buildings, ground, pavement, crossings, lane layout and routing wherever applicable.
- Every crossing, park entrance and building retained its access flag by ID. Robot components stayed 56 to 56 for seed 2869955579 and 59 to 60 for seed 540810844. Robot-center areas changed by -416.63 and -745.42 m² from the default. These access differences were authorized with the opt-in checkpoint and remain recorded for review. [Access comparison](../../Workspace/TASK-009/completion/task009-completion-access.json).
- The earlier [30-output pin verification](../../Workspace/TASK-009/verified.log) remains available. That expensive default replay was not repeated in this continuation. Changes are confined to the optional signal path, anomaly presentation and tests. The new five-city check reused saved inputs for iteration and ran the affected pipeline once. No reference replacement or default promotion.
- Browser verification rendered actual exported placements with current React components, magenta anomaly markers, reasons and coverage status. [Browser log](../../Workspace/TASK-009/completion/view-events.log). SVG export checks verified the same magenta color and anomalous labels.

No implementation work remains within the owner's revised scope. Independent Auditor review and owner acceptance remain pending. Further placement or crossing redesign is future work requiring a new owner instruction. Static 2D sightlines do not establish full 3D visibility.

## Reproduction

Run from a clean implementation checkout with the pinned Node and dependencies. Preserve existing output folders and use a fresh run name.

~~~powershell
node --test test/signal-plan.test.js
node --test --test-concurrency=2 (rg --files test | Where-Object { $_ -match '\.test\.(js|mjs)$' })
npm run build
foreach ($seed in '1622297815','2378081591','2830733702','2869955579','540810844') {
    node Workspace/TASK-009/replay.mjs $seed TASK009new
}
~~~

The local [presentation check](../../Workspace/TASK-009/completion/presentation.mjs) annotates saved plans and verifies SVG output without regenerating cities.

## Original implementation evidence

The following records the earlier revision and its limitations. The completion results above supersede its coverage counts.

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
