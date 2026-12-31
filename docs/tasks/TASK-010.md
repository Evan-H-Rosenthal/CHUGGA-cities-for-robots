# TASK-010 — Complete intersection equipment

**Status: Mostly Implemented, remains open for refinement.** — Parts 1–4 implemented. Part 5 stopped at the seed-42 coverage mismatch.

**Next action:** [Auditor review](../audits/TASK-010.md) recommends optional human testing only. Owner decides disposition of coverage failures before further generation. No default change or acceptance.

**Owner instruction 2026-12-26** — “Final stage in Task 010 before auditing: Please implement Part 5.”

**Owner instruction 2026-12-30** — “We will be working on Task 010 now. Please work on implementation of Part 1.”

**Owner instruction 2026-12-30** — “Please work on implementation of Part 2.”

**Part 3 handoff** — Local code 9e586df. See the [focused results](../reports/TASK-010.md#part-3).

**Part 2 handoff** — Local code a4c5ac9. See the [report](../reports/TASK-010.md#part-2).

**Part 1 handoff** — Code revision `047587c97c93b313ff1dc684273899dede58f727`. The [implementation report](../reports/TASK-010.md#part-1--define-signal-demand) records the focused tests and build. Directional demand is available for later placement and inspection work.

**Owner approval 2026-12-29** — “I propose we go forward on Task 10 with whatever light pole and crossing light dimensions make the most sense.” Owner delegates mounting dimensions. Approval covers the optional checkpoint differences described below.

**Next action:** Auditor examines the saved seed-42 mismatch before further city runs. Owner decides any necessary scope or placement changes. See the [Part 5 findings](../reports/TASK-010.md#part-5--verification-stopped-at-coverage-mismatch) and [TASK-011](TASK-011.md) for the proposed matching assets.

## Shared mounting dimensions

Use meters. Retain the [measured hardware](../reports/TASK-008.md#batch-e---signals) as the physical envelope. Use a 0.30 m diameter base, arm underside 6.13 m, vehicle housing bottom 4.87 m, pedestrian housing bottom 2.20 m above grade including brackets. Use the ordered heights in item 3 for separate radial brackets. Record the actual bottom and facing per head. Keep the 0.55 m outer projection distinct from the face center. Export the support axis as the mounting reference. Ground-only pedestrian supports end 0.10 m above the highest housing. Store these dimensions once in a small engine constants module and test the values against the report. No Blender dependency.

Drivers need one clear light for their lane. People need a walk light looking back at them from the other curb. A single corner post can serve two streets. At a scramble, where people also cross diagonally, it can serve three directions. Count the lights from the routes people actually use and inspect the result on the map. The owner decides acceptance after verification.

**Sol recommended** for the overall task because placement changes physical obstacles and several consumers identify a light by its crossing end alone. Use the cheaper model indicated for each numbered assignment. One task, one final review. Continue between assignments without further approvals inside approved scope.

## Starting agreement

Start from a9bdc64f780236b599da059b648a58ae87b566ee including the [retained planner](../../src/engine/roads/signal-plan.js). [TASK-009](TASK-009.md) stops here. Keep its incoming-lane logic and duplicate prevention. The [last comparison](../reports/TASK-009.md) moved 44 displays without serving another end or saving a pole. Replace the repeated layout trials with one deterministic corner selection. Do not resume the old passes.

Approval of this proposal authorizes moving signal bases, arms and heads, reusing lamps, changing the optional checkpoint's signal records, overlays, resulting furniture and measured access. Keep Intersection and Crosswalk Signals opt-in. Preserve the default, historical checkpoints, pins, road geometry, crossings, lane permissions, robot settings and clearance calculations. No new city format, meshes, timing, phases, road redesign or crossbars. No perception modeling, ray guarantees, exhaustive search or additional acceptance gates.

**Coverage rule for approval:** every exposed incoming travel lane at a controlled junction and every generated crossing direction must be served. No outgoing-only lanes, parking or internal connectors. Preserve short and turn-only incoming lanes. A blocked site remains an explicit failure. If legal ground is absent or the existing arm cannot reach, save one reproducer and ask the owner for disposition. A warning cannot count as coverage. Never invent a sidewalk, silently discard demand or start another development cycle.

## Evidence behind the design

The [FHWA 11th edition, revised Part 4, §4I.03](https://mutcd.fhwa.dot.gov/pdfs/11th_Editionr1/part4r1.pdf#page=77) specifies a 7–10 ft housing bottom including brackets and visibility from the start of the crossing. Use 2.20 m bottom clearance for the first display. The [NYC manual](https://www.nycstreetdesign.info/node/599) describes the M-2A mast and S-1A pedestrian support. The [NYC drawing index](https://home4.nyc.gov/html/dot/downloads/pdf/nyc-dot-traffic-signal-standard-drawings.pdf#page=2) identifies SE-001 for vehicle and pedestrian mounts. Its page 64 detail was not independently readable here. [NACTO](https://nacto.org/publication/urban-street-design-guide/intersection-design-elements/crosswalks-and-crossings/conventional-crosswalks/) favors compact crossings that follow walking routes.

Shared corners reflect owner observations. The one-head-per-lane convention, lights at isolated crossings, three scramble heads, distances and scoring below are simulation choices. This is a placement model for CHUGGA v0.1. Regulatory certification and actual camera performance remain outside it.

## Implementation order

### 1. Define demand independently of available poles — Luna-ready

The mapping is fixed. In [planSignals](../../src/engine/roads/signal-plan.js) extract a pure exported function for generating pedestrian targets. Use the existing [crossing geometry](../../src/engine/pedestrian/links.js) and [directed approaches](../../src/engine/roads/intersection-traffic.js). Preserve input order and IDs. Units are meters, map x right and y down.

For each two-ended crossing emit 0→1 and 1→0, including isolated and uncontrolled crossings. Each separately mapped divided segment keeps its own ID. For a four-end scramble use the existing cyclic order. At each i emit destinations (i+1)%4, (i+3)%4 and (i+2)%4, in that order. This produces eight lateral and four diagonal faces. Do not add crossings or change walking routes. For missing probes, coincident points, malformed rings or unknown multi-end layouts preserve the input, emit a specific diagnostic and escalate.

Each head key is crossingId:endIndex:targetEndIndex. The first index is the mounting bank. Retain curb and waiting on that bank, target the destination probe and label ordinary, lateral or diagonal. Use a separate junction ID plus incoming lane ID for vehicles. Compare required keys with actual assignments as sets, counting duplicates separately. Add tests in [signal tests](../../test/signal-plan.test.js) for two, twelve, reversed winding, divided segments and malformed inputs. Use synthetic expected pairs independent of the helper. Run node --test test/signal-plan.test.js with a name filter before wiring the new counts.

### 2. Keep vehicle coverage and prepare reusable supports — Terra recommended

The installer and vehicle layout share mutable placement state. In [placeStreetFurniture](../../src/engine/furnishings/furniture.js) retain the existing vehicle-first order. In vehicleOptions keep the incoming lane projections, far boundary, travel-facing geometry, lane spacing, end allowance, perpendicular arm, 12 m reach and clashes. Replace the proximity-only score bonus with a tie preference for the most compatible local pedestrian directions (maximum two or three at a scramble), then original score, coordinates and approach ID. Use existing coarse options first and detailed once on failure. Commit once. One assembly per incoming approach, one head per lane, even if the receiving side narrows. No near-side substitutions. Include T, one-way, unequal, compound and skew tests. On an empty search preserve the failing approach and reasons.

Streetlights currently appear after planning. Keep the original seeded traversal. Commit vehicle posts first. Before decoration reserve a checked fallback site for each corner requiring a new base using item 3. During the existing furniture loop collect streetlight proposals without drawing extra random numbers. Accept compatible lamp sites only if they pass ordinary lamp checks and preserve the reserved bypass and all served directions. Use the lamp instead of the reservation when it can serve the entire group. Keep the reservation until that decision. Commit remaining dedicated posts once. In signalsOnly mode skip lamps. Do not change historical branches. Escalate if registration requires undoing committed furniture.

Add tests using a real lamp footprint and mast, an incompatible lamp and an outgoing-only leg. Verify the reused lamp keeps its furniture ID and appears once in occupied ground. Run node --test test/signal-plan.test.js test/road-refinement.test.js.

### 3. Replace repeated searches with one corner choice — Sol recommended

Use GPT-6.2 Sol Medium. The current layout still retries entire groups. Replace that search while preserving the [Part 2](../reports/TASK-010.md#part-2) fixed-site lamp takeover, stable IDs and bypass. Keep the existing layOutPedestrianSignals entry point. Use Part 1 directional keys for assignment and preserve each destination through lamp reuse. Check that three scramble directions on one post survive finalization. Leave consumer migration to item 4.

Use [layOutPedestrianSignals](../../src/engine/roads/pedestrian-signal-layout.js), cornerSites, sites, probe and install. Remove the repeated finish and reconsider loops. Keep a single deterministic traversal. Group by junction and landing. For ordinary ends use sameCorner with the existing 4.90 m pairing bound and distinct crossings. Pick the nearest compatible ungrouped partner, ties by crossing ID and end. Never group opposite ends of one ordinary crossing. Each scramble corner owns exactly its three targets and one support, preferably a vehicle pole. Do not put a second scramble corner on that pole.

    For each corner in stable junction, crossing and end order:
        collect nearby masts and lamps once, using a local spatial index
        try a single existing support for the whole corner
        otherwise try existing supports separately for ordinary ends
        for remaining directions try one shared new base, then ordinary singles
        commit each successful support once, mark exact keys served
        report any remaining demands once with the failed physical check

Use a 3.5 m curb search radius, limited to the same sidewalk landing. Use the curb-to-opposite-probe unit vector for each face. Require the base on the waiting bank, closer to its own curb than the opposite one, outside pavement and crossing strip. Prefer sites near both landings. Rank by most served directions, vehicle post then lamp then dedicated, smallest maximum curb distance, sum of distances, then stable post ID or x,y. For new sites try the existing coarse samples and offset corners, then detailed samples once on failure. No citywide scans per corner, speculative full layouts or backtracking. Reuse cached candidates within the corner. Keep 0.30 m dedicated bases and existing physical ground, obstacle, bypass and robot checks. Keep independent facing, offset the head 0.55 m along its facing from the axis. Use housing bottoms 2.20, 2.98 and 3.76 m in stable direction order with the [existing dimensions](../reports/TASK-008.md). Verify collars fit the support, including a sufficiently tall standalone post. Preserve housing separation and vehicle arm clearance.

Remove pedestrian placement vetoes based only on the old 2D visibility ray, 0.94 aiming threshold, 1.65 m depth ceiling or robot viewpoint. Keep physical collisions distinct. Retain existing inexpensive sightline notes only as advisory. Never feed an advisory into missing counts, magenta markers or placement retries. Preserve vehicle checks. Test a skew corner, two shared perpendicular displays, a nearby obstructed ray with usable ground, an isolated standalone pair of posts, blocked bypass and a four-corner scramble with four supports and twelve heads. Run node --test test/signal-plan.test.js. Replace obsolete visibility and scramble expectations explicitly and explain the differences.

### 4. Make the map and exports agree — Terra recommended

Use GPT-6.1 Terra. Several consumers currently treat a crossing end as one display. Trace one corner with three destinations through selection, comparison and serialization. Use the actual Part 3 record shape. Escalate any need to change historical schemas.

The following consumers need the same IDs. Update [inspection](../../src/engine/roads/signal-inspection.js), [overlay and inspector](../../src/viewer/IntersectionTrafficOverlay.jsx), [road graphics](../../src/exporters/roads/road-export.js), [worker](../../src/workers/linear-generation.worker.js) and both [provisional](../../src/engine/pipeline/stages/index.js) and [final](../../src/engine/pipeline/stages/furniture-stage.js) callers. Keep trafficSignals vehicle-only. Use signalPlan version 2 and increment the optional road schema to /3. Preserve older checkpoint schemas. Include host kind, furniture ID, arm and head coordinates, facing, bottom height, target index and reason for failures. Use the directional key in comparisons, React keys and selection. Keep linked lamp hosts in the provisional/final distinction.

Count physical ends separately from required directions. An end is complete only when all its directions are served. Expose required and assigned directional counts, unique supports by role, and unserved keys. Distinguish missing hardware from installed conflicts and optional advice. Show the selected head's line to the opposite waiting point. Test a scramble missing just the diagonal (11/12 heads, 3/4 complete corners), lamp reuse, older records and a provisional-to-final comparison. Run node --test test/signal-plan.test.js test/checkpoints.test.js and npm run build. Verify the inspector and exported JSON on one representative case.

### 5. Verify the agreed result and stop — Luna-ready

Use GPT-6 Luna for the prescribed checks. Verify runner availability, flags and evidence paths before launching expensive runs. Stop at the first unexpected mismatch with the exact command and failing key. Refer diagnosis to the Auditor before spending usage on repeats.

Use the [saved input](../reports/TASK-009.md#pass-b2b--reconsider-pedestrian-supports) once for seed 42, 1000 × 750, final Clearance, stored robot and settings. Check junctions 14, 85, 118, 123, 160, 169, 263 and 264 by position and ID. Include one ordinary corner and one scramble in a compact annotated sheet. Count demand from source lanes and crossing ends independently. Compare posts, unserved directions, duplicates and robot access with the saved city. Record timing separately. Use focused tests during editing. Skip repeated city searches and browser galleries.

On one clean candidate run npm test, npm run build and the [baseline commands](../baseline.md) once in pin order with a fresh Workspace directory. Require five unchanged historical input sets and all 30 matching outputs. For the optional checkpoint run the same five road seeds and two full cases once using the existing local TASK-009 replay runner with the new flag and unchanged inputs. Check availability before spending time. If missing, request the saved script. Record exact commands and revision. Preserve directed movements, terrain, road and crossing geometry. Require zero duplicate, reversed, merged, missing or near-side vehicle assignments, zero missing or repeated pedestrian directions, no physical conflicts or newly blocked destinations. Include counts for every seed. A failed required case remains open for owner decision. Do not replace pins or promote defaults.

Developer links one short report. Auditor independently checks the candidate, saved counts and representative directions. Owner decides acceptance. Stop when these checks pass. Put optional refinements in the report. Escalate material design changes, unsupported layouts or infeasible placements once with IDs, coordinates and the failed rule. No further subdivisions or speculative fixes.
Owner decision 2026-12-30 — Part 2 uses fixed reserved bases. A scheduled lamp may take over the nearest compatible reservation within 2.45 m on the same landing, ties by post ID. Preserve bypasses and all displays. Otherwise retain the reservation and try ordinary placement. This supersedes alternative lamp site collection.

Owner instruction 2026-12-30 — “Please proceed with implementing Part 3. Use the focused fixtures and saved evidence, and stop before the expensive full-city runs.”

Owner instruction — Implement Part 4. Code revision e311b87. See the [Part 4 report](../reports/TASK-010.md#part-4).

Part 5 verification candidate `88c31430250dc308cdecfb94a906449b0e49a778` contains the Part 4 code and this authorization record. The historical pin matched all 30 outputs. The saved seed-42 replay still missed 19 vehicle lanes and 28 pedestrian directions, including 26 directions previously served. Stop here for Auditor diagnosis. The five optional checkpoint seed runs remain unrun. No pins or defaults changed.

