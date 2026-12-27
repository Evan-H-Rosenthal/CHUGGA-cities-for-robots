# AUDIT-001 — Initial organization, algorithms and runtime

**Auditor · generator b34705e · baseline tooling f3c339f.** This is the pre-refactor review. The [current map](../architecture.md) describes deployed boundaries. The layout below is a proposal. [TASK-001](../tasks/TASK-001.md) selects the first slice.

## Organization

The checkout included 2,586 untracked export files (2.14 GiB). Of 39 roads.json files, 37 had distinct hashes. The five original browser cases recorded modified source. Selecting the first dated directory by seed can silently change the input. Keep saved geometry as detector fixtures with recorded provenance. The [fresh baseline](../baseline.md) now supplies independent generation references. Its two recordings matched on all 30 outputs. It covers a single checkpoint and bypasses browser rendering.

The semantic entry point spans about 770 lines. Nested stages capture earlier geometry and also prepare previews, validation and exports. Checkpoint options travel through the UI, worker and scripts. The road benchmark supplies previous traffic metrics while interactive export can rebuild them. These differences complicate replay and profiling. Separate configuration from execution, then expose explicit stage dependencies and preserve the session's seeded state.

The semantics folder mixes street design, access, multiple park and plaza planners and common geometry. The pedestrian semantics suite spans roughly 1,575 lines. Split tests by domain as ownership moves, keeping cross-stage cases. A static import scan found 32 JS/JSX files outside the main entry graph. Verify workers, scripts, tests and alternate entries before moving historical experiments. The current UI even imports a point predicate from the urban experiment.

## Proposed directory structure

Each line indicates a possible destination. Introduce directories as responsibilities move.

```text
src/
  app/                       React shell, controls and selection
  viewer/                    layers, diagnostics, interaction
  workers/                   messages, cancellation, storage
  engine/
    pipeline/stages/         checkpoint definitions, dependencies, stage functions
    geometry/                precision, clipping, indexes, serialization
    roads/                   topology, profiles, corridors, lanes, traffic
    parcels/                 buildings, uses, parking, doors
    pedestrian/              sidewalks, bridges, crossings, access
    plazas/                  design, programming and furnishing
    parks/                   native, mini and landscape planners
    furnishings/             shared models, reservations, vegetation
    validation/              surface, routing and clearance checks
  contracts/                 metric feature IDs, coordinate conventions, schemas
  exporters/                 structured data, diagrams and future Blender exchange
experiments/                 historical street, agent, urban and park studies
vendor/mapgenerator/         upstream source, build and notices
scripts/{build,benchmark,audit}/
test/{unit,integration,regression,fixtures}/
docs/                        working agreement links, architecture and evidence
Exports/                     local references, runs and visual reviews
```

Keep stable IDs, source relationships, level, units and axes in a future Blender contract. Preserve separate physical, walking, robot and traffic layers. Extract checkpoint definitions first, then isolate stages behind the current API. Move domain modules and experiments only after their consumers have been inventoried.

## Algorithm findings

- **Street envelopes.** Five saved verified corridor reports went from 126 to 124 inter-road pavement patches, two to two self-overlaps and 91 to 86 clearance patches. Three cities received no repairs. Patch counts can split a single conflict. The self-overlap candidates measured about 4.26 and 0.037 m². The clearance detector filters for near-parallel pairs. Inspect oblique pinches separately. Compare guarded late edits with width-aware tracing and small joint junction adjustments. Score continuous sidewalk length, lost frontage, displacement and directed access. See [corridor evaluation](../road-corridor-conflicts.md).
- **Vehicle movements.** The same provisional exports contained 1,571 junctions, 92 empty approaches, 200 isolated lanes and two junctions with zero movements. Seed 2830733702, junction 103 at (230.87, 597.82) had two unexposed approaches. Seed 540810844, junction 183 at (664.86, 599.26) had three. Trace lane clipping, controller boundaries and turn eligibility. Evaluate joint lane assignment and directed origin-to-destination routes. These observations belong to the historical exports. Reidentify by location on fresh runs.
- **Robot access.** An older mini-park seed 100 recorded eight narrow crossings, nine disconnected entrances and one robot-inaccessible path component. The vegetation run repeated those counts. Fixed landing probes and enclosing-disk erosion can reject offset paths or passages usable at restricted headings. Compare planned centerlines, any path on the eroded surface and oriented rectangular footprints. Measure deliveries from designated starts. See [fresh validation counts](../baseline.md).
- **Public spaces.** The [activity replay](../activity-plaza-evaluation.md) used 194 ordinary sites and omitted neighboring plaza fixtures. The local landscape composition summary reported repeatability and identical pavement across 13 seeds. Compare full-city and local access, rejected allocations and blinded visual ratings. Try reallocating rejected amenities only where access still passes.

## Runtime evidence

Node 22.14.0 sampling on the detected Ryzen 7 7800X3D, about 31 GiB usable RAM. The supplied CPU description differed. Saved settings, 1,000 × 750 m, seed 2869955579. Single observations with concurrent work, excluding UI painting, some previews and worker storage. These pre-pin samples guide investigation. Rerun sequentially for performance claims.

| Stage | Seconds | Candidate change and estimated saving |
| --- | ---: | --- |
| Terrain | 0.30 | Low priority |
| Native streets and profile planning | 3.36 | Time the separate preview before attributing UI delays |
| Parcels, buildings and open space | 59.89 | Stable priority queue and cached valid edges in plaza routing, 2–5 s |
| Ground | 71.72 | Reuse masks and indexes, clip local candidates |
| Furniture and validation | 197.17 | Localize exact intersections and reuse unchanged buffers. Combined ground and furniture target 54–94 s |
| Clearance | 69.76 | Index components once for gate and destination checks, 10–18 s |

Total sampled generation calls took about 402 s. Final cloning took 0.70 s and sampled process memory reached about 3.4 GB. A separate road export on 540810844 took 287 s before graphics and disk output. The stored five-city benchmark reported 58–162 s with supplied baseline traffic. Measure paired exports and cache comparison traffic by graph and settings. A repeat-export target of 25–50% depends on the cost of rebuilding the original layout.

Other candidates include incremental crown unions, local tree queries and cached fixture clearance buffers (target 15–30% within those routines). Batch UI progress and send changed layers. Use independent seeds first for multicore evaluation. The profile points to CPU polygon work. Measure a specific GPU workload before investing in one. Estimates overlap and remain unverified. A provisional goal is under five minutes for the same generation calls with equivalent output.

The original review ran 25 focused road tests. Full regression and visual acceptance are separate checks. [Open findings](../issues.md) track follow-up.
