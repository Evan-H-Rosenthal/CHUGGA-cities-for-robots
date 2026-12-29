# CHUGGA succession guide

Start here for development or independent review. This describes the local main branch at **06bb31b**, before this documentation commit. The new default, **Road Corridor Conflicts**, has automated evidence and **awaits owner visual testing**. Road Surface Integrity is the comparison checkpoint. No manual acceptance has been recorded.

## Transferring the project

At handoff, local main was two commits ahead of the local origin/main tracking reference (42817b3). A clone of that remote alone can miss both the surface and corridor work. Check the revision before comparing results. The generated Exports folder is untracked. Preserve the five original extracted road directories, the Surface reference set and the verified corridor results separately if moving projects. Keep each generation's output in its own directory. Avoid staging Exports wholesale.

For separate repositories or threads, use the same source commit, lockfile, vendor tree and immutable input exports. Git worktrees share history but do not carry ignored dependencies or untracked exports. Each checkout needs its own install and local regression inputs. Record the actual Git hash with every review. A dropdown checkpoint shares current code and dependencies. For historical byte-level comparisons use the corresponding commit.

## Architecture and ownership

The application generates deterministic 2D metric environments for sidewalk delivery robots. The visual map, pedestrian walking surface, robot-center clearance and directed traffic graph answer different questions. A visually connected pavement union can hide roads that have no graph connection. Vehicle movements are candidates, with no vehicle dynamics or certified signal phases.

| Start here | Responsibility |
| --- | --- |
| [src/main.jsx](src/main.jsx) | Ordered checkpoint registry, default and inherited feature flags. Park Circulation Lab loads separately. |
| [LinearGenerationExperiment.jsx](src/LinearGenerationExperiment.jsx) | Stage controls, parameters, overlays, selection and export requests. Earlier single-generation variants use MapGeneratorExperiment. |
| [linear-generation.worker.js](src/city/linear-generation.worker.js) | Seeded session, cached stages, invalidation, progress, export provenance and files. A fresh worker has no prior stage state. |
| [Native engine](vendor/mapgenerator/src/headless.ts) | Vendored ProbableTrain tensor generator, terrain, streamlines, street graph, blocks and subdivision. Edit source and rebuild the engine. |
| [Semantic pipeline](src/city/semantics/index.js) | createPedestrianStages orchestrates the street, parcel, ground and furnishing closures. buildPedestrianSemantics evaluates clearance and connectivity. |
| [Geometry](src/city/semantics/geometry.js) | JSTS geometry, polygon clipping, precision fallbacks, local queries and spatial indexing. Use the existing coordinate and serialization helpers. |
| [MapGeneratorExperiment.jsx](src/MapGeneratorExperiment.jsx) | Shared rendering, including physical roads and diagnostic layers. Renderer changes alone cannot repair simulation geometry. |
| [Road exports](src/city/road-export.js) and [corridor atlas](src/city/corridor-atlas.js) | SVG, PNG and local metric diagnostic tiles. The worker assembles the structured data. |

Coordinates are metres from the top left, x right and y down. Station is travelled distance along a directed source polyline. Signed lateral offsets include asymmetric parking. Use profile IDs and station intervals within a generation. Junction indices can change after edits. For cross-version comparisons match by position, approaches and geometry. Seed alone is insufficient. Retain stageInputs, world dimensions, profile settings, robot parameters, source revision and dirty state.

## Current generation order

1. **Terrain** initializes tensor fields, land, water, civic reservations and park sites.
2. **Streets and large park paths** traces streets, applies radial and waterfront adjustments, assigns seeded profiles and locally refines the road graph. The latest checkpoint measures separate corridors, evaluates edits and hands the revised centerlines to parcel extraction. It then rebuilds physical pavement, lane sections, turning pockets, parking and medians. Stage 2 road export computes provisional crossings and signals using dry roadside strips. It does not require buildings.
3. **Buildings** subdivides blocks, fits footprints against the actual street corridors, assigns uses and entrances and evaluates vacant land and mini-park choices.
4. **Ground** resolves pedestrian areas, park access, plazas, courtyards, crossings and driveways. Sidewalk widths depend on available space. Water, fenced land and obstacles have separate semantics.
5. **Furniture** places obstacles, street and plaza equipment, vegetation, stops and traffic controls. Occupied-use envelopes and low foliage can affect access. Visible elevated canopy alone does not make a ground obstacle.
6. **Clearance** evaluates buffered robot access, connected components, destinations and surface validation. Recheck final crossings and signal associations here. Provisional road export cannot establish final pedestrian accessibility.

Regenerating an earlier stage invalidates later results. Road changes belong before parcel extraction and downstream allocation. The city pipeline still rebuilds whole dependent stages. Manual designation of an individual block and neighborhood-only regeneration remain pending. A disconnected local edit can also change global reachability.

## Checkpoint map

The dropdown is authoritative. Original generator, Metric streets, Expanded Street Configuration and Linear Generation Steps cover native geometry through staged generation. The individual and composed plaza variants precede Upstream Civic Centers, then Rooms, Rails & Bays, Activity Programming and Mini-park algorithms. The park laboratory is independent. Retired large-park experiments have documentation in docs. The current city uses native large-park paths with tree cover and simple furnishings.

| Comparison point | What to isolate |
| --- | --- |
| Road Network Refinement, 89ca94f and 42817b3 | Local graph cleanup, real approach identification, compound controllers and exposed lane association. [Geometry](docs/road-network-refinement.md) and [routing](docs/road-routing-refinement.md) |
| Road Surface Integrity, f070bed | Closed-ring bands, terminal cleanup and actual pavement validation. [Regression](docs/road-surface-integrity.md) |
| Road Corridor Conflicts, 06bb31b | Pre-union sweeps, same-class and self checks, sidewalk space and limited local changes. [Detector and decisions](docs/road-corridor-conflicts.md) |

Keep older behavior selectable. Scope new flags from main through the experiment, worker, stage inputs and semantic code. Keep width assignment stable when removing an earlier route. Preserve upstream licensing, notices and replaceability. Read [the dependency audit](docs/third-party-license-audit.md) and [engine modifications](vendor/mapgenerator/NOTICE.md) before distribution. No project-wide license change has been approved.

## Build and test from the project root

Use Node 22 and npm with the checked-in lockfile. PowerShell examples follow. Keep logs and generated review files in a fresh subdirectory of Exports. A local npm install is necessary for a fresh checkout.

~~~powershell
git status -sb
git rev-parse HEAD
node --version
npm ci
npm run dev
~~~

Open the local address Vite prints. In another terminal at the same root use the following commands as needed.

~~~powershell
npm test
node --test test/corridor-conflicts.test.js test/road-surface.test.js test/road-refinement.test.js
npm run build
npm run preview
~~~

The npm pretest hook rebuilds public/vendor/mapgenerator/engine.mjs. Predev and prebuild also prepare the browser vendor package and notices. Direct node invocations assume the engine already exists. Preview serves the built dist directory. Generated bundles are not source. The prior implementation run recorded 126 tests passing and a successful production build with a chunk-size warning. This handoff did not rerun them.

### Independent road audit

First run the isolated detector fixtures. Then scan original saved geometry without edits. Rebuild Stage 2 into a separate directory for a controlled before/after comparison. Allow several minutes. Check for duplicate dated reference folders because the benchmark selects the first matching extracted directory under Exports. Verify baselineSource in each output. The benchmark needs the original extracted road folders, including roads.json. ZIP files alone are insufficient.

~~~powershell
node scripts/scan-corridors.mjs Workspace/Surface Workspace/Audit01/Original
node scripts/benchmark-road-refinement.mjs Workspace/Audit01/Generated --corridors 540810844 1622297815 2378081591 2830733702 2869955579
node scripts/scan-corridors.mjs Workspace/Audit01/Generated Workspace/Audit01/Views
node scripts/verify-road-surfaces.mjs Workspace/Audit01/Generated
~~~

The last command updates the generated reports in place. Run it on a working copy. For a surface-only comparison use --surface in place of --corridors and another output directory. Earlier routing examples have a separate suite in road-routing-refinement.md. The original scan and the regenerated baseline differed by one patch on 2378081591. Compare the same-run before/after for repair effects. Do not mix the two baselines.

1. Open the same seed and settings in both checkpoints. Complete stages 1 and 2. Enable Road diagnostics, inspect both road edges, markings and sidewalk reservations at high zoom. Compare roads.json, road-refinement-diagnostics.json, road-diagnostics.svg and corridor-atlas.svg. Match each patch to a road pair and local station ranges. Red is pavement, amber is clearance. Distinguish valid junction pavement from unintended overlap.
2. Recheck all eight closure disks, graph components, duplicate lane roles, bearing consistency, empty approaches, junctions without valid movements and directed connectivity. Inspect actual route access across edited junctions. Passing component counts alone cannot prove mutual vehicle access.
3. Generate through clearance on changed seeds. Check old and new road positions for stale markings, crossings, poles, parcel edges, entrances, sidewalk gaps and blocked delivery destinations. Toggle furniture and clearance independently. Inspect validation counts and compare controls. Rerun the same settings and compare geometry excluding timings, timestamps and revision metadata. Test stage invalidation and a prior checkpoint after switching back.
4. Record the seed, settings, checkpoint, revision, stage, road IDs, station intervals, view location, screenshot or SVG and a minimal reproducer. State whether a defect was directly observed, inferred or only flagged. Save a failing synthetic test for a confirmed new case.

## Open findings and thread responsibilities

**Owner acceptance is pending for 06bb31b.** The five automated runs left 126 pavement patches including two self-folds and 86 clearance patches. The major improvement was approximately 241.42 m² on 540810844. Two terminal shifts improved clearance on 2869955579. Three layouts saw no automatic edits. Review remaining flags before changing thresholds. The detector tests two sidewalk reservations totaling 4.5 m. A patch can be one part of a longer conflict. Self-folds are review-only. Shared or merge exemptions need explicit geometry. No assumption of a grade separation, merge or safe traffic island follows from proximity alone.

The preceding surface pass retained 22 terminal-cap, 11 sharp boundary and 8 island review flags across the five original runs. Those are separate checks and may describe some of the same places. Directed reachability changed in prior comparisons. The six-seed routing evaluation still had four junctions without lane associations and twelve without a valid movement. Those numbers belong to that earlier dataset.

**Development thread** owns source, tests and fixes. Start by reproducing a confirmed case from the audit. Keep changes local, protect seeded generation and meaningful access, and regenerate dependent infrastructure. Never use paint clipping, enlarged exemptions or reduced widths to claim a physical fix. Preserve the prior checkpoint. Commit locally and coordinate publication with the owner.

**Audit thread** should start from a pinned commit and untouched reference exports. Work in a separate checkout or dedicated output directory, independently compare polygons and routing against visible results and return evidence with severity and reproduction details. Avoid editing the generator while establishing a baseline. The audit can proceed from saved geometry without rerunning the full city. If moving to another project, provide this guide, the exact commit, source dependencies and the local data directories together. The repository alone does not include the saved regression corpus.
