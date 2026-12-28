# Current city architecture

The default Road Corridor Conflicts checkpoint generates a seeded metric city. Coordinates start at the upper left, with x increasing right and y down. Road station measures distance along the directed source line. Offsets can be asymmetric. Compare roads across versions by location, approaches and geometry because junction numbers can change.

| Boundary | Current owner |
| --- | --- |
| Checkpoint order and inherited features | [Checkpoint registry](../src/engine/pipeline/checkpoints.js) |
| Staged generator arguments for the worker and pinned runner | [Stage settings](../src/engine/pipeline/generation-settings.js) |
| Experiment rendering and separate park lab | [Application entry](../src/main.jsx) |
| Stage controls, defaults, stale results, map and exports | [Staged experiment](../src/LinearGenerationExperiment.jsx), [shared map](../src/MapGeneratorExperiment.jsx) |
| Session lifetime, progress, stage inputs, diagnostics and export messages | [Generation worker](../src/city/linear-generation.worker.js) |
| Seeded tensor field, water, street tracing, blocks and subdivision | [Vendored adapter](../vendor/mapgenerator/src/headless.ts) |
| Street orchestration and final access | [Semantic pipeline](../src/city/semantics/index.js), [clearance](../src/city/semantics/clearance.js) |
| Overlay precision, indexing and serialization | [Semantic geometry](../src/city/semantics/geometry.js) |

## Generation checkpoints

The [experiment](../src/LinearGenerationExperiment.jsx) compares saved [stage settings](../src/engine/pipeline/stage-signatures.js) in order. The first difference makes that stage and everything after it out of date. The [worker](../src/city/linear-generation.worker.js) retains earlier sessions and discards later results when a stage reruns. The original single-run checkpoints use the same semantic stages through [derivePedestrianGeometry](../src/city/semantics/index.js).

| Stage and owner | Reads | Produces and supplies downstream | Closest checks |
| --- | --- | --- | --- |
| 1 [Terrain](../vendor/mapgenerator/src/headless.ts) | Seed, world size, tensor and water settings | Terrain preview and native session with seeded state for street tracing | [Stage settings](../test/generation-settings.test.js) |
| 2 [Streets](../src/city/semantics/index.js) | Native street graph, spacing, profiles, inherited features and optional parcel refinement callback | Pavement, street lines, road width lookup, block and park records. Provisional road export uses dry roadside strips. Retain this graph for parcel subdivision. | [Street preview](../test/pedestrian-semantics.test.js) |
| Optional [large parks](../src/city/semantics/large-park-planner.js) after streets | Park land, nearby profiles and junctions, seed, widths, robot and selected planner | Plans required before buildings in park mode. Buildings reconciles facilities with final obstacles. Subsequent stage numbers increase by one. | [Park sequencing](../test/large-park-architecture.test.js) |
| 3 [Buildings](../src/city/semantics/building-stage.js) | Native footprints and holes, block records, water and street geometry, park plans, city seed, mini-park robot and probabilities | Fitted footprints, indexed frontages, parking proposals, park paths and initial entrance and use plans. Preview describes preliminary doors. Ground resolves conflicts. | [Footprint replacement](../test/pedestrian-semantics.test.js) |
| 4 [Ground](../src/city/semantics/ground-stage.js) | Entrance plans, building and park exclusions, curb and width queries, parking, water and street profiles | Rechecked doors, resolved plazas, walking surfaces, driveway crossings, bridges and junctions. Preview reports empty furniture. Furniture uses the same ground description. | [Ground replay](../test/pedestrian-semantics.test.js) |
| 5 [Furniture](../src/city/semantics/furniture-stage.js) | Ground layers, park and plaza records, seed, road and junction geometry, activity choices and robot dimensions | Occupied surfaces, fixtures, signals, validation and live geometry for access checks. Rebuilds native path indexes for each placement run. | [Furniture progress](../test/pedestrian-semantics.test.js) |
| 6 [Clearance](../src/city/semantics/clearance.js) | Furnished walking geometry, entrances, crossings and robot footprint plus margin | Robot-center components, reachable destinations and validation. [Final assembly](../src/city/semantics/index.js) attaches park checks. | [Clearance replay](../test/pedestrian-semantics.test.js) |

Stages share live geometry in meters. [Stage geometry](../src/city/semantics/stage-geometry.js) uses the existing overlay tolerances. Buildings copies street issues, ground copies parking records before adjusting crossings, and furniture copies the surface map before subtracting occupied areas. Each ground run owns its lazy geometry description. Progress callbacks belong to the current invocation. Keep seeded placement calls in their original order.

[Invalidation tests](../test/stage-signatures.test.js) cover street spacing and robot changes. A robot edit starts at clearance in the original staged version, at furniture for activity plazas, at buildings for mini-parks and at the park step for large park architecture. The [worker](../src/city/linear-generation.worker.js) keeps each stage's public messages and the [runner](../scripts/pin-baseline.mjs) stores the reference results.

Keep the renderer, physical surfaces, pedestrian connections, robot components and directed vehicle movements independently testable. Candidate turns still need simulation-level validation. For a future Blender consumer, retain metric coordinates and feature provenance across exports.

## Local generation checks

From the repository root, run `node scripts/task004/replay.mjs` with one of these arguments. The [case guide](TASK-004.md) describes the controls, expected results, source city, map and boundary rules. [Focused checks](../test/task004-replay.test.js) exercise the same production functions.

| Command | Expected result |
| --- | --- |
| `node scripts/task004/replay.mjs road` | One pavement overlap disappears at 12 m separation. |
| `node scripts/task004/replay.mjs bench` | A 2.6 m sidewalk allows the bench and its bypass. |
| `node scripts/task004/replay.mjs opening` | A 1.5 m opening joins the two robot regions. |
| `node scripts/task004/replay.mjs neighborhood` | 18 road findings, 15 accessible crossings and one disconnected park entrance. |

## Offline city example

The [version 1 reader guide](TASK-005.md) covers a saved street and delivery example. Run `node --test test/task005-city-file.test.js` to write and reload it. The [Node tools](../scripts/task005/city-file.mjs) own this isolated example and the [capture script](../scripts/task005/capture.mjs) reads two existing snapshots. The [decision](decisions/ADR-002.md) explains why provisional movement and final access are separate. Existing worker exports keep their formats.

## Domain references

- [Native engine](probabletrain-mapgenerator.md) and [license audit](third-party-license-audit.md)
- [Network](road-network-refinement.md), [routing](road-routing-refinement.md), [surface](road-surface-integrity.md), [corridors](road-corridor-conflicts.md) and [road export](road-export.md)
- [Plaza design](plaza-furniture-algorithm.md), [activity evaluation](activity-plaza-evaluation.md), [mini-parks](mini-park-algorithms.md) and [vegetation](vegetation.md)
- [Baseline](baseline.md) and [proposed layout](audits/AUDIT-001.md#proposed-directory-structure)

Experiment documents describe their own checkpoints. Check the checkpoint registry for current availability.
