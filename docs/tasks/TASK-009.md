# TASK-009 — Intersection and crosswalk signal placement

**Status: In progress**

**Owner approval 2026-12-29** - "Please implement Task-009." Owner separately approved the opt-in checkpoint, changed supports, heads, inspection, viewer, exports and consequent furniture and access differences. Preserve defaults and pins. Cover ordinary isolated and uncontrolled crossings and each mapped two-ended divided segment. Report ambiguous divisions and multi-end scrambles for owner disposition.

**Owner continuation** - "Please finish Task 009 to its completion." The Developer may refine the placement search within the approved geometry and access rules.

**Next action:** Independent Auditor checks local code a90f6da641c170e7d34984f909feebc973923bdb and [the Developer report](../reports/TASK-009.md). Both full runs retained crossing, park and building access flags, with less room for the robot center. The owner reviews 78 missing final vehicle heads, 201 unserved ordinary pedestrian ends, 16 deferred ends, the access deltas and any further work. [Review locations](../../Workspace/TASK-009/review-needed.json) include separate provisional and final demands. The default and reference stay pinned. No acceptance or promotion decision has been made.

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
