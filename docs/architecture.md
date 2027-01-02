# Current city architecture

The default Road Corridor Conflicts checkpoint generates a seeded metric city. Coordinates start at the upper left, with x increasing right and y down. Road station measures distance along the directed source line. Offsets can be asymmetric. Compare roads across versions by location, approaches and geometry because junction numbers can change.

| Boundary | Current owner |
| --- | --- |
| Checkpoint order and inherited features | [Checkpoint registry](../src/engine/pipeline/checkpoints.js) |
| Staged generator arguments for the worker and pinned runner | [Stage settings](../src/engine/pipeline/generation-settings.js) |
| Experiment rendering and separate park lab | [Application entry](../src/main.jsx) |
| Stage controls, defaults, stale results, map and exports | [Staged experiment](../src/app/LinearGenerationExperiment.jsx), [shared map](../src/app/MapGeneratorExperiment.jsx) |
| Session lifetime, progress, stage inputs, diagnostics and export messages | [Generation worker](../src/workers/linear-generation.worker.js) |
| Seeded tensor field, water, street tracing, blocks and subdivision | [Vendored adapter](../vendor/mapgenerator/src/headless.ts) |
| Street orchestration and final access | [Semantic pipeline](../src/engine/pipeline/stages/index.js), [clearance](../src/engine/validation/clearance.js) |
| Overlay precision, indexing and serialization | [Semantic geometry](../src/engine/geometry/geometry.js) |

## Find a rule and run its check

Start at the [bootstrap](../src/main.jsx). The [menu](../src/engine/pipeline/checkpoints.js) resolves features inherited from earlier versions before the [controls](../src/app/LinearGenerationExperiment.jsx) send a request. The [staged worker](../src/workers/linear-generation.worker.js) owns session state. It calls the [stage entry points](../src/engine/pipeline/stages/index.js) and sends snapshots to the [map](../src/app/MapGeneratorExperiment.jsx) and [overlays](../src/viewer/). In early versions the [generator worker](../src/workers/mapgenerator.worker.js) creates the city. The map forwards it to the [analysis worker](../src/workers/semantics.worker.js). Run `npm run build` then `npm run preview` to inspect either route. [Checkpoint tests](../test/checkpoints.test.js) cover the menu and [integration tests](../test/integration/) exercise the adapter.

Start in the project root. Run `node scripts/build/build-mapgenerator.mjs` to prepare the [engine](../scripts/build/build-mapgenerator.mjs). Run `node --test test/pedestrian-semantics.test.js` for the street preview through final assembly, `node --test test/large-park-architecture.test.js` for the optional stage and `node --test test/generation-settings.test.js test/stage-signatures.test.js` for inputs and reuse.

| Question | Follow the implementation | Nearest check |
| --- | --- | --- |
| Why was this corridor repaired? | [Street stage](../src/engine/pipeline/stages/index.js) compares [pavement conflicts](../src/engine/roads/corridor-conflicts.js) before and after `repairCorridors` in [repairs](../src/engine/roads/corridor-repairs.js). Follow [traffic](../src/engine/roads/intersection-traffic.js) separately for directed movements. | [Corridor tests](../test/corridor-conflicts.test.js) and the road case below |
| Who does each signal face? | The optional signal checkpoint uses the same [demand and support planner](src/engine/roads/signal-plan.js) on provisional curbs and final pedestrian ground. [Street furniture](src/engine/furnishings/furniture.js) validates and registers sites. [Mount inspection](../src/engine/roads/signal-inspection.js) reports conflicts and stage differences. | [Signal tests](../test/signal-plan.test.js) |
| Where is a building entrance chosen? | [Building stage](../src/engine/pipeline/stages/building-stage.js) calls `planBuildingEntrances` in [buildings](../src/engine/parcels/buildings.js). The [ground stage](../src/engine/pipeline/stages/ground-stage.js) calls `recheckBuildingEntrances` after walking surfaces change. | [Building and ground tests](../test/pedestrian-semantics.test.js) via the stage command above |
| What fits beside a bench? | [Furniture stage](../src/engine/pipeline/stages/furniture-stage.js) uses [street placement](../src/engine/furnishings/furniture.js) for size, spacing and the walking strip. [Special park furniture](../src/engine/parks/native-park-furniture.js) has its own sites. | [Paired placement](../test/task004-replay.test.js) via the bench case below |
| Can the robot reach that door? | Follow [walking links](../src/engine/pedestrian/links.js), [robot dimensions](../src/engine/pedestrian/robot.js), then `evaluateClearance` in [validation](../src/engine/validation/clearance.js). Check the connected component after shrinking usable space for the robot. | [Access tests](../test/task004-replay.test.js) via opening and neighborhood below |
| Which planner supplied a park or plaza? | Use the [park planners](../src/engine/parks/) and [plaza planners](../src/engine/plazas/) selected by the checkpoint. The [upstream park format](../src/contracts/parks/) connects park comparisons. | [Park](../test/parks/) and [plaza](../test/plazas/) checks via `node --test "test/parks/*.test.js" "test/plazas/*.test.js"` |
| How are features exported? | The staged worker packages [road drawings](../src/exporters/roads/), [park records and diagrams](../src/exporters/parks/) and [plaza data and sheets](../src/exporters/plazas/). [Overlay code](../src/viewer/) displays them. | [Export tests](../test/exports/) via `node --test "test/exports/*.test.js" test/road-refinement.test.js` |
| How do I read a saved city? | [City contract](../src/contracts/city-example/city-file.mjs) exposes `readCity` and `writeCity` for the [offline example](TASK-005.md). | [City round trip](../test/task005-city-file.test.js) via `node --test test/task005-city-file.test.js` |

## Generation checkpoints

The [staged controls](../src/app/LinearGenerationExperiment.jsx) compare saved [stage settings](../src/engine/pipeline/stage-signatures.js) in order. The first difference makes that stage and everything after it out of date. The [worker](../src/workers/linear-generation.worker.js) retains earlier sessions and discards later results when a stage reruns. The original single-run checkpoints use the same semantic stages through [derivePedestrianGeometry](../src/engine/pipeline/stages/index.js).

| Stage and owner | Reads | Produces and supplies downstream | Closest checks |
| --- | --- | --- | --- |
| 1 [Terrain](../vendor/mapgenerator/src/headless.ts) | Seed, world size, tensor and water settings | Terrain preview and native session with seeded state for street tracing | [Stage settings](../test/generation-settings.test.js) |
| 2 [Streets](../src/engine/pipeline/stages/index.js) | Native street graph, spacing, profiles, inherited features and optional parcel refinement callback | Pavement, street lines, road width lookup, block and park records. Provisional road export uses dry roadside strips. Retain this graph for parcel subdivision. | [Street preview](../test/pedestrian-semantics.test.js) |
| Optional [large parks](../src/engine/parks/large-park-planner.js) after streets | Park land, nearby profiles and junctions, seed, widths, robot and selected planner | Plans required before buildings in park mode. Buildings reconciles facilities with final obstacles. Subsequent stage numbers increase by one. | [Park sequencing](../test/large-park-architecture.test.js) |
| 3 [Buildings](../src/engine/pipeline/stages/building-stage.js) | Native footprints and holes, block records, water and street geometry, park plans, city seed, mini-park robot and probabilities | Fitted footprints, indexed frontages, parking proposals, park paths and initial entrance and use plans. Preview describes preliminary doors. Ground resolves conflicts. | [Footprint replacement](../test/pedestrian-semantics.test.js) |
| 4 [Ground](../src/engine/pipeline/stages/ground-stage.js) | Entrance plans, building and park exclusions, curb and width queries, parking, water and street profiles | Rechecked doors, resolved plazas, walking surfaces, driveway crossings, bridges and junctions. Preview reports empty furniture. Furniture uses the same ground description. | [Ground replay](../test/pedestrian-semantics.test.js) |
| 5 [Furniture](../src/engine/pipeline/stages/furniture-stage.js) | Ground layers, park and plaza records, seed, road and junction geometry, activity choices and robot dimensions | Occupied surfaces, fixtures, signals, validation and live geometry for access checks. Rebuilds native path indexes for each placement run. | [Furniture progress](../test/pedestrian-semantics.test.js) |
| 6 [Clearance](../src/engine/validation/clearance.js) | Furnished walking geometry, entrances, crossings and robot footprint plus margin | Robot-center components, reachable destinations and validation. [Final assembly](../src/engine/pipeline/stages/index.js) attaches park checks. | [Clearance replay](../test/pedestrian-semantics.test.js) |

Stages share live geometry in meters. [Stage geometry](../src/engine/geometry/stage-geometry.js) uses the existing overlay tolerances. Buildings copies street issues, ground copies parking records before adjusting crossings, and furniture copies the surface map before subtracting occupied areas. Each ground run owns its lazy geometry description. Progress callbacks belong to the current invocation. Keep seeded placement calls in their original order.

[Invalidation tests](../test/stage-signatures.test.js) cover street spacing and robot changes. A robot edit starts at clearance in the original staged version, at furniture for activity plazas, at buildings for mini-parks and at the park step for large park architecture. The [worker](../src/workers/linear-generation.worker.js) keeps each stage's public messages and the [runner](../scripts/baseline/pin-baseline.mjs) stores the reference results.

Keep the renderer, physical surfaces, pedestrian connections, robot components and directed vehicle movements independently testable. Candidate turns still need simulation-level validation. For a future Blender consumer, retain metric coordinates and feature provenance across exports.

## Moving between layouts

- Under the former `src/city/semantics/`, follow the stage table for orchestration. For other files look under `src/engine/<domain>/` by filename. [Geometry](../src/engine/geometry/geometry.js) reads metric coordinate pairs, reduces overlay precision to millimeters and indexes shapes. [Stage geometry](../src/engine/geometry/stage-geometry.js) handles bounded regions. [Street vectors](../src/engine/geometry/street-vectors.js) use points with x and y fields and supply the seeded random function used by placement. [Lot clipping](../src/engine/geometry/lot-geometry.js) serves the earlier city, urban and agent studies. [Urban geometry](../src/engine/geometry/urban-geometry.js) still supplies map hit testing. Preserve their individual units and tolerances. Run [geometry and pipeline checks](../test/pedestrian-semantics.test.js) and [urban checks](../test/experiments/urban-streets.test.js) with `npm test`.
- Former top-level React files now live in [app](../src/app/) and [viewer](../src/viewer/). Find worker URLs in their callers and implementations in [workers](../src/workers/). The [park lab](../src/app/ParkCirculationLab.jsx) loads on demand and uses [local park code](../experiments/park-lab/) through its [worker](../src/workers/park-circulation-lab.worker.js). Test Generate in the [lab](park-circulation-lab.md) and run [park tests](../test/parks/park-generation.test.js). The [original streets](../experiments/streets/), [city](../experiments/city/), [agents](../experiments/agents/) and [urban studies](../experiments/urban/) share helpers with the viewer, including [street hierarchy](../src/engine/roads/street-hierarchy.js) and [commercial labels](../experiments/city/commercial.js). Run `node scripts/benchmark/benchmark-agent.mjs 1` and `node scripts/benchmark/benchmark-urban.mjs` alongside [study tests](../test/experiments/).
- Use [build and lab setup](../scripts/build/), [benchmarks](../scripts/benchmark/), [audits](../scripts/audit/), [routing and local replays](../scripts/replay/), [city capture](../scripts/examples/) and [baseline tools](../scripts/baseline/). Older script paths forward arguments. The [local commands](../scripts/replay/local-cases/) replace `scripts/task004/`. The [reader](../src/contracts/city-example/city-file.mjs) and [capture](../scripts/examples/capture-city-example.mjs) replace `scripts/task005/`. In old inline commands replace `test/fixtures/TASK-005/city.json` with [the city example](../test/fixtures/city-example/city.json). [Stage inputs](../test/fixtures/pipeline/) and [local cases](../test/fixtures/local-replay/) replace the other numbered fixtures.
- [Tests](../test/) group studies, exports, integration, parks and plazas. Directly cited test files retain their root paths for earlier single-file invocations. Node discovers JavaScript in this tree, so forwarding tests would run suites twice. Check report commands and compare discovered names again before moving these entry points.
- The old profiles, geometry, plaza settings, robot settings and semantic index under [city](../src/city/) forward imports for archived menu and capture scripts. Use the engine paths above in new code. Some archived analyses inspect the actual source text. Run them at the revision cited in the report. For the old worker link use [the staged worker](../src/workers/linear-generation.worker.js). For previous fixture links see [stage inputs](../test/fixtures/pipeline/generation-settings.json), [the block](../test/fixtures/local-replay/block.json) and [the city](../test/fixtures/city-example/city.json).
- Four guides are embedded in worker exports, so their original file references stay with the exported text. The [plaza dataset](../src/exporters/plazas/plaza-dataset.js) and [mini-park benchmark](../scripts/benchmark/benchmark-mini-parks.mjs) now live with their respective domains. Read former semantic plaza paths under [plazas](../src/engine/plazas/), vegetation under [furnishings](../src/engine/furnishings/) and park planners under [parks](../src/engine/parks/). Check exported documentation bytes before revising them.


## Local generation checks

From the repository root, run `node scripts/replay/local-cases/replay.mjs` with one of these arguments. The [case guide](TASK-004.md) describes the controls, expected results, source city, map and boundary rules. [Focused checks](../test/task004-replay.test.js) exercise the same production functions.

| Command | Expected result |
| --- | --- |
| `node scripts/replay/local-cases/replay.mjs road` | One pavement overlap disappears at 12 m separation. |
| `node scripts/replay/local-cases/replay.mjs bench` | A 2.6 m sidewalk allows the bench and its bypass. |
| `node scripts/replay/local-cases/replay.mjs opening` | A 1.5 m opening joins the two robot regions. |
| `node scripts/replay/local-cases/replay.mjs neighborhood` | 18 road findings, 15 accessible crossings and one disconnected park entrance. |

## Proposed contracts

The [terrain profile](city-format.md) defines the proposed version 0.1.0
city file. Its [profile constants](../src/contracts/city/profile.js) are
separate from the existing city example. Validation and file I/O are planned
in [TASK-012](tasks/TASK-012.md).

## Offline city example

The [version 1 reader guide](TASK-005.md) covers a saved street and delivery example. Run `node --test test/task005-city-file.test.js` to write and reload it. The [Node tools](../src/contracts/city-example/city-file.mjs) own this isolated example and the [capture script](../scripts/examples/capture-city-example.mjs) reads two existing snapshots. The [decision](decisions/ADR-002.md) explains why provisional movement and final access are separate. Existing worker exports keep their formats.

## Domain references

- [Native engine](probabletrain-mapgenerator.md) and [license audit](third-party-license-audit.md)
- [Network](road-network-refinement.md), [routing](road-routing-refinement.md), [surface](road-surface-integrity.md), [corridors](road-corridor-conflicts.md) and [road export](road-export.md)
- [Plaza design](plaza-furniture-algorithm.md), [activity evaluation](activity-plaza-evaluation.md), [mini-parks](mini-park-algorithms.md) and [vegetation](vegetation.md)
- [Baseline](baseline.md) and [original proposal](audits/AUDIT-001.md#proposed-directory-structure)

Experiment documents describe their own checkpoints. Check the checkpoint registry for current availability.
