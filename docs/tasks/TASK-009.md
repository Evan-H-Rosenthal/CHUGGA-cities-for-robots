# TASK-009 — Intersection and crosswalk signal placement

**Status: Rejected/Deferred** — Owner decision. Retain the current code and duplicate removal. Stop all remaining passes and retries. The [report](../reports/TASK-009.md) and [audit](../audits/TASK-009-B2b.md) are historical evidence. Owner reviews [TASK-010](TASK-010.md) next. All instructions below are historical.

The planner now reconsiders pedestrian supports at each corner. The saved Seed 42 city retained all served ends, although the eight reported missing displays remain unresolved with fixed vehicle arms.

**Owner approval 2026-12-30** - "Please go ahead with pass B2b." Reconsider pedestrian assignments using live placement checks. Vehicle arms remain fixed.

**Owner approval 2026-12-30** - "After auditor and manual human analysis, we've determined that we need a second go with this sub-task. Please go ahead and work on Pass B2." Follow the B2 handoffs below. Vehicle alternatives and new mounts require their stated explicit decisions.

**B2b handoff** - Code revision `7ba2c388b46b396707ff9ebde1961341dd5afb16`. The [implementation report](../reports/TASK-009.md#pass-b2b--reconsider-pedestrian-supports) links the same-input comparison and trial evidence. The saved Seed 42 city reproduced the prior plan exactly. B2b preserved coverage and access, with no new inspection warnings. The eight focus ends remain missing.

**Next action:** The Auditor reviews B2b against the [seed 42 findings](../audits/TASK-009-B2.md). The owner then decides whether to approve vehicle alternatives in B2c. B2d requires a separate mounting decision. Defer Pass C.

## Pass B2 — Choose the corner before fixing the pole

**B2a input found.** Use Workspace/TASK-009/mapgenerator-checkpoint-6.json first. Auditor confirmed seed 42, final plan, 2076 posts. All eight cases report no-safe-landing. Junction to crossing/end (zero-based): 14 → 102/1, 85 → 337/0, 118 → 449/1, 123 → 463/0, 160 → 587/0, 169 → 617/1, 263 → 919/0, 264 → 922/0. These supersede provisional IDs for this review. Skip regeneration for marker identification. Verify available obstacle inputs before replaying placement.

**Owner-confirmed reproduction:** Seed 42, Traffic view after Clearance (stage 6). Use the final furnished signal plan shown there for all eight junctions. The provisional road export supplies settings and a comparison only. Look for a saved final plan first. If unavailable, run once through clearance with the saved settings and capture the actual viewer inputs for local reuse. If markers still differ, stop and request a screenshot.

Try moving a support to the other side of the same crossing when it can serve two walking directions. Keep every driver light facing the same incoming lane and keep the robot route clear. Show why an apparent solution fails.

**Luna-ready** for B2a because it only traces saved assignments. **Terra recommended** for B2b because trial placement requires isolating mutable state. B2c is **Terra recommended** for vehicle geometry. B2d is **Sol recommended** for the new mounting design. Stop after each handoff. Use [reported replay inputs](../reports/TASK-009.md) and a fresh Workspace/TASK-009/B2 run. Preserve originals.

1. **B2a — Establish evidence.** Use the 19-53-05-461Z export in the audit. Record hash, settings and stage. Reuse the local pass-b-compare.mjs loader. Save compact fixtures for all eight junctions with approaches, curb edges, landing probes, neighboring posts, bypasses and obstacles. Compare to the owner's selected stage. If the marked sites differ, request the furnished signalPlan and matching crossings or annotated screenshots. Do not claim marker recovery on the provisional file. At 14 east and 169 north record each existing mast's rejection reason. At 263 and 160 north record failed installation checks including walking ground and bypass. Identify targets by IDs and coordinates, never color alone.
2. **B2b — Reconsider pedestrian assignments.** In [planSignals](../../src/engine/roads/signal-plan.js) before pedestrian commits, include already provisionally assigned ends in sameCorner pair enumeration. For each junction try existing compatible vehicle mounts, then shared corner sites from both sampled lists and cornerSites, then singles. Compare with the original greedy arrangement. Use a side-effect-free feasibility check extracted from [furniture placement](../../src/engine/furnishings/furniture.js). Never register trial posts. Rank by fewest missing ends, fewest new poles, most two-head posts, shortest total offset, then stable IDs and coordinates. Reject any loss of a previously served end. Commit only the winning layout. At 118 test 450 and 453 together. At 263 test exact curb vertices with existing setbacks. Preserve mount limits, two-head capacity and same-bank checks.
3. **B2c — Allow vehicle alternatives only with explicit approval.** At 123, 85 and 264 test moving one vehicle base along its far curb past the nearby crossing to the corner. Use existing detailed vehicleOptions, retaining both sides of the landing. At 85 also try the closer single-head solution. Recompute the entire arm and all lane heads. Hold other arms fixed. Compare at most eight feasible alternatives per approach including the original, ranked by compatible end count then existing score and coordinates. Apply B2b ranking, preferring unchanged masts on ties. Verify 467/470 at 123 and 931/929 at 264. Preserve lane IDs, far-side boundary, perpendicularity, reach, visibility and collision checks. Remove a redundant pedestrian post only after all its heads transfer. Escalate if no candidate fits instead of changing limits.
4. **B2d — Sidewalk crossbar feasibility only.** For 160 and similar residuals inspect the nearest same-bank control pole with spare capacity. Draw a proposed horizontal extension to a compliant display mount. Record length, mounting height, housing envelope, sightline and robot bypass. Never bridge the roadway. Preserve the anomaly. Return to owner for reach, hardware, clearance and export approval before adding any new mount type.

**Validation:** Run `node --test test/signal-plan.test.js` per pass. Add tests for a prematurely claimed end, a movable mast, a blocked corner and an opposite-bank rejection in the relevant pass. Require deterministic reruns, no lost served targets, no duplicate or near-side vehicle heads and no new inspection warnings. Show before/after IDs, coordinates, unserved counts and support counts for the eight sites and seed 42 overall. Each proposed move needs either a verified layout or a specific measured rejection. Stop on coverage or access regressions. Defer expensive combined checks to the acceptance section below. Keep defaults, historical outputs, roads, clearance, signal dimensions and scramble rules fixed.

**Owner approval 2026-12-30** - "I've exported the Roads layout for Seed 42 into the Task 009 workspace folder. You may inspect it however you wish and proceed with Pass B." Implement shared corners only. Preserve vehicle assignments, mounting rules, defaults and pins.

**Pass B review** - Code revision 7b64dc13e15b5ce527a7e03abddf3695b452a1ce. The [report](../reports/TASK-009.md#pass-b--prefer-shared-corners) compares the owner's export with the new placement. The Auditor can review the saved comparison. Owner reviews B2 first. Full-city access and pinned verification remain for the combined passes.

**Owner approval 2026-12-29** - "Please implement Task-009." Owner separately approved the opt-in checkpoint, changed supports, heads, inspection, viewer, exports and consequent furniture and access differences. Preserve defaults and pins. Cover ordinary isolated and uncontrolled crossings and each mapped two-ended divided segment. Report ambiguous divisions and multi-end scrambles for owner disposition.

**Owner continuation** - "Please finish Task 009 to its completion." The Developer may refine the placement search within the approved geometry and access rules.

**Owner approval 2026-12-30** - "Please implement Task 009: Pass A." Implement marker explanations and evidence only. Passes B-D remain proposed. The [independent findings](../audits/TASK-009.md) reviewed ec8bc815ad4b6927817632e9d27ae01104072214 at 3218bb413b17acd1e093c671a36d5d1b1aa717e1. See the [report](../reports/TASK-009.md).

**Pass A review** - Code revision 75b1bce160391c6183ad98c915d0429be8737e48. The owner supplied the road export for Pass B. The [seed-42 evidence](../reports/TASK-009.md#pass-a--explain-the-markers) records the earlier exploratory comparison.

## Proposed follow-up

When a corner can serve two crosswalks, try it before adding a single-purpose post. Explain each pink marker so someone looking at a fully equipped crossing can tell which lane or walking direction still needs attention. Give a four-corner scramble two displays per corner facing the adjacent waiting areas. Owner decides whether to authorize these changes, including expected optional-checkpoint placement, furniture and clearance differences.

**Luna-ready** for one pass per handoff using the fixed rules below. Stop after each pass with evidence. Keep the historical requirements below for final verification only.

### A — Explain the markers first

1. Use seed 42, Intersection and Crosswalk Signals. Obtain the owner's road JSON or confirm dimensions, settings and last stage. If unavailable, try defaults once and label as exploratory. Use Workspace/TASK-009/seed42-<fresh-id> for evidence. Save a single export and reuse it. Avoid full cities while iterating.
2. In [signal inspection](../../src/engine/roads/signal-inspection.js) join each diagnostic to the matching approach or crossing using junctionId or crossing.junction coordinates matched to the junction center within 0.001 m. Keep isolated crossings separate. Preserve original IDs. Group co-located markers for display only. In [overlay](../../src/viewer/IntersectionTrafficOverlay.jsx) show stage, junction, reason, lane or crossing end, installed versus missing, and highlight the affected approach or end on selection. Mirror reasons in [road diagnostics](../../src/exporters/roads/road-export.js). Keep magenta for unresolved demands.
3. Independently compare incoming lane IDs and crossing end IDs with assigned heads. For junctions 135, 10 and 68 explain every dot. Remove a stale marker only when that exact demand is demonstrably served and no inspection warning remains. For 81 west/south, 13 west/south and east, and 169 north, save local curb, post, obstacle and waiting-point inputs. Record rejection reasons by candidate. If IDs differ, request a marked screenshot or export before claiming reproduction.

### B — Prefer shared corners

In [planSignals](../../src/engine/roads/signal-plan.js), keep vehicle arms fixed. Before adding pedestrian posts, try all available existing poles at the same landing. Keep the current mount checks including 2.45 m distance, depth, facing, visibility, capacity and separation. Record the failed predicate for nearby rejected poles. Never increase reach merely to clear a flag.

For remaining ordinary ends use this order:

    For each end collect the existing coarse and detailed curb sites within 2.45 m.
    For two curb edges sharing a vertex within 0.001 m, intersect their
    parallel offsets at equal existing setbacks on both sides. Skip parallel
    lines and points outside either search disk. Require valid projections
    onto both finite edges and retain the original edge, site and setback.
    For each site test both mounting orders for nearby unserved ends.
    Rank two served ends first, then smaller maximum distance, sum of
    distances, x, y, crossing ID and end index. Try in that order.
    Recheck served IDs and run the existing install checks before committing.
    On failure try the next candidate. Keep the old single-site fallback.

Limit pairs to distinct crossings sharing a corner. Reject opposite banks, invalid ground and obstructed bypasses. Reuse the same base and housing checks. Keep tie breaks deterministic. Test a nearby existing mast, a blocked corner, a better shared corner and a close pole facing the wrong way. Require the feasible pair to share one pole. Preserve served vehicle lanes. Escalate any need to move a committed vehicle arm.

### C — Four-corner scrambles

Use the cyclic end order from [registerCrossing inputs](../../src/engine/pedestrian/links.js). For four distinct valid scramble ends emit directed targets i to (i+1) mod 4 and i to (i+3) mod 4. Aim each display at the destination probe. No diagonal heads. Permit this same-crossing pair on one pole. Use (crossingId, endIndex, targetEndIndex) throughout assignment, inspection, comparison, viewer, export and counts. Preserve ordinary two-ended behavior. Track fully served ends and directional head totals separately. A missing direction must remain individually visible. Keep malformed layouts ambiguous. Test eight unique assignments on four compatible posts, reversed input winding and a blocked direction. Escalate if adjacent routes lack physical walking support or an export version decision is needed.

### D — Coastline and verification

Keep the far-side rule. For a failed coastal approach show its travel direction and sampled sites over walking ground and water. Identify verified water exclusions separately from an exhausted search. No posts in water, near-side substitutions, new sidewalks or changed clearance rules. Bring a representative shoreline view to the owner for disposition.

Run `node --test test/signal-plan.test.js` after each pass. Add focused cases there. Compare saved local examples before and after each placement change. Stop on a lost vehicle assignment, new blocked destination, uncertain crossing identity or required rule change. Report the first failing ID. Defer expensive generation until the passes are combined. Then run `npm test`, `npm run build`, the [pinned suite](../baseline.md) and the five optional road cases plus two full cases from the [report](../reports/TASK-009.md). Verify the local replay script exists before using it. Include seed 42 before/after views and explain all named markers. Account for the existing 59 to 60 robot component change. Owner retains acceptance and default selection.

**Owner disposition** - Finish the current scope and mark the remaining traffic pole sites anomalous in a different generator color. The owner may retain these cases for realism. This authorizes reporting the remaining placement gaps as anomalies without road or crossing redesign.

## In plain English

Today a driver can see two lights assigned to the same lane, one before the intersection and another across it. Plan the whole intersection together. Drivers should see one light per incoming lane on a single arm across the junction. Pedestrians should see a walk signal across the street from either end of each crossing. A corner pole can do both jobs.

For example, a three-lane one-way road entering from the west needs one arm on the east side with three lights looking west. There is no west-side arm for imaginary westbound traffic. A pedestrian waiting on the west curb still needs a signal on the east curb, and vice versa.

## Evidence and proposed limits

Starting revision 853d6c0a5a24b9f2246f1d9012d22fa08a4a3f08. The [furniture planner](../../src/engine/furnishings/furniture.js) starts from available corners. [Mast assignment](../../src/engine/roads/intersection-traffic.js) can reuse an already served approach, accept near-side equipment and combine lanes by limiting the head index to the receiving width. These are code observations. Capture a real duplicate before editing to establish frequency and cause.

Propose a new selectable checkpoint inheriting Road Corridor Conflicts. Keep the existing default and pins until the owner separately approves changing them. Cover every incoming travel lane at controlled junctions, including short and turn-only lanes. Exclude parking, outgoing-only legs and internal connectors of a combined junction. Cover every ordinary two-ended street crosswalk, including isolated crossings. Confirm with owner how to handle multi-end scrambles, divided crossings and crossings outside controlled junctions before implementing exceptions.

## Placement rules

1. Identify incoming lanes from directed travel and junction boundaries. Plan one cantilever (a horizontal arm supported at one end) per incoming lane group. Give each lane exactly one independently positioned vehicle head facing its drivers, even when several turns are allowed. Keep distinct opposing approaches separate. Emit no vehicle assembly for an outgoing-only approach.
2. Put the upright beyond the junction in the driver's travel direction. Align its arm perpendicular to the approach's local road direction and extend it to the outermost required head plus end allowance. Use actual lane offsets, including medians and asymmetric lanes. Preserve all incoming heads when the far road narrows. For a T junction use the opposite sidewalk across the through road. Verify skewed and compound junctions against the full junction boundary.
3. Assign one pedestrian head at each crossing end facing the opposite waiting point. Prefer an existing compatible traffic post at that landing. Allow two independently aimed heads per pole for the nearest compatible crossings. Match by safe walking-side location, facing and sightline before distance. If no suitable mount remains, add a pedestrian-only pole at the unserved end. It carries no vehicle arm or head. Never borrow a post across the roadway to satisfy a missing end.
4. Check supports against ground, curb setbacks, walking bypasses, landing strips, robot clearance, obstacles and other posts. Use the [TASK-008 mounting conventions](../reports/TASK-008.md#batch-e---signals) including the 0.30 m base and independent head directions. Check housing overlap and sightlines from both ends at 0.64 m. Record any assumed mounting heights and tolerances. If no valid arrangement exists, preserve a diagnostic with IDs, location and reason. Unresolved cases require owner disposition before acceptance. Never silently substitute a near-side arm or omit a lane.

## Implementation guidance

- Plan vehicle and pedestrian needs together before committing furniture. Use stable seeded ordering and explicit tie breaks. Keep lane IDs, approach IDs, crossing ends, post IDs and head assignments traceable. Distinguish the arm direction from the direction each light faces. Avoid orphan vehicle poles and duplicate physical supports.
- Share planning rules between the provisional road export and final furniture pass. Recheck against actual crossings and obstacles after ground and placement. Distinguish changed inputs from inconsistent assignments. Update the viewer, inspection data and versioned output for the new checkpoint so both head types and their targets can be inspected. Keep old checkpoint exports intact.
- Follow the [architecture map](../architecture.md). Defer timing, phase coordination, turn permissions, new meshes, Blender integration and the final city format. Escalate changes to road geometry, crossing layout, robot rules or reference data before proceeding.

## Acceptance and handoff

1. Save a minimal failing road pair or junction from the current checkpoint under a fresh Workspace run. Record seed, settings, world size, stage, coordinates, lane IDs and before/after views. Independently count lane assignments from incoming lanes and crossing coverage from actual ends so missing posts cannot disappear from the totals.
2. Test a two-way four-arm junction, one-way through road, T, skewed and compound junctions, unequal lane counts, shared corner, missing support and isolated crossing. Check far-side position, perpendicularity, head alignment, arm reach, facing, distinct lane coverage, post capacity and deterministic reruns. Include an impossible placement and verify its diagnostic.
3. Compare the five reference road cities on both checkpoints and run the two full cases through clearance. Report duplicate, missing, near-side and wrong-direction heads, uncovered ends, added supports and access changes. Require zero unapproved exceptions. Inspect both driver and pedestrian views, including an opposite-curb view. Preserve the distinction between physical pavement, walking routes, robot access and directed lanes.
4. Run focused tests, full suite, production build, browser placement and export checks. Verify the [existing pin](../baseline.md) on a clean candidate. Keep all 30 historical outputs unchanged. Obtain explicit owner approval for expected new checkpoint differences before implementation and for any future pin replacement separately.
5. Developer records code revision, commands, evidence and exceptions. Auditor independently checks representative junctions and counts against source lanes and crossings. Owner decides acceptance and default promotion.
