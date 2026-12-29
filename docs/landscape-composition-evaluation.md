# Landscape Composition experimental checkpoint

The new default **Upstream Civic Centers · Landscape Composition** is a separate ordinary large park experiment. Landscape Rooms and Large Park Architecture remain selectable. The same park reserves, metric path widths, gate selection, road graph, perimeter sidewalks, semantic ground and final robot clearance stages are used. Mini-parks and circular civic centers retain their prior generation behavior.

## Independent reviews and verified causes

The two supplied reviews, *CHUGGA large parks technical and visual review* and *CHUGGA-ChatGPT-large-parks-technical-review*, agree about parcel-shaped landscapes, repetitive pathways, leftover water and uncoordinated facility allocation. Their quantitative targets are experimental guidance.

Source inspection verified the following:

- In `landscape-rooms.js`, `partitionLandscapeRooms` recursively cuts the largest available polygon and assigns program roles. The facilities are eligible only within a single assigned room.
- `loopRing` and `landscapeLoop` in `landscape-paths.js` use negative buffers of the meadow or woodland room, including the smaller fallback offset. Pond paths similarly buffer the pond. The room polygon directly determines the geometry of the repeated rings.
- In `landscape-park-planner.js`, the room spine and gate approaches are installed before the facilities are evaluated. The apron must lie inside its own room, avoid the installed path area and hub, and have a route to the earlier network. The `pond` catalogue only supplies three preset sizes. This accounts for the `room-fit` and `reserved-room-circulation` rejection events.
- The legacy router permits valid direct paths or a single geometric guide, and smooths actual bends. It has no compositional field, canopy or view-sequence term. No whole-plan alternatives are scored.

The baseline harness read the actual seven browser exports from the project Exports directory. These correspond exactly to the review's 14 parks. The additional exported seed 3172368418 was outside the reviewed set. Using common 3 m samples and a 2.5–12 m parallel-neighbor band, the harness reproduced 28 constant-offset meadow/woodland loops, a median path density of 600.9 m/ha and median near-parallel share of 27.5%. This independently supports the reviews.

## Composition pipeline

1. Read the physical park boundary, long axis, approximate aspect ratio, gate locations and distance to edges. Rasterize the site at an adaptive 1.6–3 m grid.
2. Select up to three seeded, site-weighted composition candidates. Each uses a single smooth scalar field shared between water, canopy, clearings and route preference. The field is dimensionless and does not represent physical height, slope or drainage.
3. Establish landscape-defining water from low-field cells near a connected seed, biased along the principal park axis. Rank cells by field value and metric distance to that seed, then vectorize the selected region as row runs, smooth the contour with buffering and use the largest connected component. Test alternative water budgets if required to retain mutually reachable entry probes. A lake-centered concept is rejected if no coherent water body or accessible overlook fits; civic water can be small and ornamental. Water exists before facility or path reservations.
4. Shape lawns and canopy masses by field value, interior depth, distance to gates and concept. Great meadows favor one dominant clearing, woodland favors multiple glades and a large canopy mass, elongated valley sequences favor linked clearings, and compact parks preserve a simple green. Canopy is a planar landscape layer, deliberately independent of ground-level obstacle and robot clearance geometry. No individual tree objects are created.
5. Fit one or two activity centers only where there is suitable capacity. Align facilities from the existing metric catalogue with a shared forecourt, reserve their footprints and accessible approaches, and test that all gates remain accessible. Optional facilities may be omitted or replaced by a smaller compatible use. The center is an explicit polygon referenced by its installed facilities, all of which face a common gathering space. One-function centers are permissible.
6. Establish a major crossing between the most separated gates. Civic plans use a formal alignment where feasible and connect the civic forecourt; lake plans use a shoreline focus; valley sequences favor the central sequence; woodland and great meadow routes use field-responsive costs. Connect remaining gates to the actual network. For major circulation, use eight-heading least-cost search on an adaptive metric grid, with positive lengths, turn cost, meadow intrusion, field variation, canopy and shoreline preference. Validate its fitted splines and actual buffered footprint. Formal direct routes remain valid. Fall back to the existing constrained geometry router if the grid realization fails.
7. Link the previously placed activity centers, shared approaches and shoreline overlooks to the network. Investigate additional landscape walks from actual canopy and shoreline transition points. These require two separated connections to the existing network and reject candidates that repeat a nearby corridor. In woodland, a warped orientation field supplies a locally varying line direction with heading persistence and goal attraction; it is a simplified tensor-guided integrator, with heading-cost fallback for robot-width rambling paths. Optional pedestrian-only narrow explorations must also reconnect. No ring is constructed by offsetting a room boundary and no loop is mandatory.
8. Build complete semantic surfaces, restrictions, robot center clearance and the noded graph. Reject candidates with inaccessible gates, destinations or building delivery points, fragmented networks, invalid overlays or unsupported graph edges. Use geometry operation failures as candidate rejections and record them. Compare complete valid candidates by dominant landscape continuity, open landscape, suitable path density, redundant parallel segments, route variety and activity-center relationships. All scoring terms use installed geometry. A compact green without unnecessary facilities is a recovery composition if all preferred concepts fail.

The strategies differ in landscape allocation, organizing destinations, path alignment and optional exploratory circulation. They share the gate and clearance machinery to maintain consistent physical geometry. The candidate evaluation is bounded and seeded. It is not a landscape optimization solver or a hydrological simulation.

## Evaluation approach and limitations

The seven reviewed seeds 1497451307, 1727481571, 1831541653, 2024900355, 208120727, 2395759561 and 2438851758 were regenerated at their original 1000 × 750 m settings. The old and new park planners receive the same regenerated street geometry and reserve boundaries; both export at Step 3. Regeneration overlaps the original browser park boundaries by approximately 95.5–100% by area. The two groups therefore have exactly matched regenerated boundaries, while some source exports reflect slight geometry differences. The source export had 81 gates; the paired regenerated set has 80.

| Metric | Original browser export | Regenerated Landscape Rooms | Landscape Composition |
| --- | ---: | ---: | ---: |
| Median path density (m/ha) | 601 | 593 | 295 |
| Median near-parallel path sample share | 27.5% | 23.8% | 0.0% |
| Median path surface share | 15.9% | 16.1% | 10.3% |
| Median major paths within 12 m of boundary | 36.6% | 36.6% | 36.2% |
| Constant-offset meadow/woodland loops | 28 | 28 | 0 |
| Independent interior cycle rank (total) | 22 | 10 | 18 |
| Installed facilities and water destinations | 38 | 39 | 26 |
| Accessible gates | 81/81 | 80/80 | 80/80 |
| Accessible destinations | 38/38 | 39/39 | 26/26 |
| Water coverage where present | 0.9–5.6% | 0.9–2.8% | 2.2–21.9% |
| Canopy coverage (median) | unavailable | unavailable | 42.0% |

Selected concepts: six lake-centered, three great meadows, three woodland ramble and two civic destination. The elongated valley and compact green strategies were also available where eligible; the reference set selected no winning valley or compact concept. Narrow small parks instead sometimes choose restrained woodland clearings. There are four explicitly connected landscape stroll circuits and one narrow scenic trail in the seven-seed sample. The previous generator had more named loops because it created one for every meadow and woodland. The new layout preserves meaningful alternative routes when supported by the geometry, but scenic path richness, concept balance and activity center programming remain opportunities for refinement. Several parks retain only a modest single activity center; four facilities belong to multi-facility centers in this sample. Lower density is a measured consequence of whole-plan selection and restricted path installation, not proof of superior experience.

Visual review of four largest paired parks shows larger water bodies and clearings, and paths no longer trace the landscape partition lines. Threshold-vectorized contours can still show small raster artifacts. The largest lake candidates can resemble elongated basins, especially in rectangular parks. The median boundary-proximity measure changed little, and some meadows have long edge routes as deliberate preservation of their interiors. Water-crossing bridges, physical terrain and detailed vegetation are outside this prototype. These are relevant next evaluation questions, not hard targets to force in the current implementation.

The complete park-stage comparison was deterministic on all seven reference seeds. The pre-validation candidate rejection trace also records occasional geometry-operation failures (for example, a collapsed LineString in a woodland candidate); these candidate failures did not prevent a safe selected composition.

The new planner is computationally heavier: the seven reference cities took approximately 25–81 seconds each for park planning, under concurrent benchmarking on this workstation, compared with approximately 1–5 seconds for the paired legacy planner. Candidate generation, metric polygon fitting and repeated geometric validation dominate. No rendering occurs during benchmark generation.

## Additional unseen cities and synthetic geometry

Six additional city seeds were evaluated at 500 × 500 m and 750 × 600 m. Two generated no ordinary large park reserves, which is a valid outcome of the unchanged city algorithm. The other four generated seven large parks.

| Seed | World (m) | Parks | Accessible gates at Step 7 | Accessible destinations at Step 7 |
| --- | --- | ---: | ---: | ---: |
| 76189493 | 500 × 500 | 0 | — | — |
| 802137 | 500 × 500 | 3 | 16/16 | 5/5 |
| 49301472 | 500 × 500 | 1 | 5/5 | 2/2 |
| 172204 | 500 × 500 | 0 | — | — |
| 63812751 | 750 × 600 | 1 | 8/8 | 3/3 |
| 89100427 | 750 × 600 | 2 | 8/8 | 1/1 |

All six unseen cities completed Step 7. The seven large parks retained 37/37 accessible entrances and 11/11 accessible destinations, with no uncovered graph edges, disconnected gates, inaccessible building delivery points, invalid city polygons or overlapping semantic surfaces. Mini-park path geometry was identical to the old checkpoint in each of the six cities. The park-stage plans replayed deterministically on all thirteen city seeds.

Four synthetic park fixtures (strip, triangle, concave and large) also pass the local graph, geometry and access checks. These fixtures use a synthetic perimeter sidewalk and surrounding road frontage and are exported separately from the city datasets. The full automated suite passed 88/88 tests, including replay and compact-park cases; the production build passed.

## Diagnostic exports

The new large park JSON is schema `chugga-large-parks/3`, experiment version `landscape-composition-v1`. Coordinates remain meters, x right and y down. New fields include composition strategy, dimensionless field parameters, canopy/open lawn/clearing/water polygons, activity centers and associated facilities, generated routes with optional search counts, selected candidate, rejected candidates and score components. The existing semantic surface and graph fields remain authoritative. The contact sheet displays the same geometry and scale as the live map, including canopy mass, open lawn, meadow core, activity centers and route/clearance overlays.

The diagnostic harness computes length and density by hierarchy, unioned surface coverage, boundary proximity, nearby parallel path samples, offset-loop spread, lawn and canopy mass continuity, water coverage, canopy/meadow path length via samples at at most 3 m spacing, canopy transition counts, facility distribution, activity center relationships and actual robot clearance. The near-parallel measure is an arc-length sample proxy and excludes nearby samples along a continuous path. Candidate rejection traces preserve geometry or access failures without artificially increasing coverage. Final city geometry is verified through the existing Step 7 pipeline on the additional seeds.

## Reproduce

Run from the repository root with the seven original exports available.

```sh
node scripts/benchmark/benchmark-landscape-composition.mjs Workspace/Landscape-Composition-Evaluation all baseline-only
node scripts/benchmark/benchmark-landscape-composition.mjs Workspace/Landscape-Composition-Evaluation all reference
node scripts/benchmark/benchmark-landscape-composition.mjs Workspace/Landscape-Composition-Evaluation all unseen-full
node scripts/benchmark/benchmark-landscape-composition.mjs Workspace/Landscape-Composition-Evaluation all synthetic
node scripts/benchmark/benchmark-landscape-composition.mjs Workspace/Landscape-Composition-Evaluation all summary
```

The benchmark regenerates both planners on common streets, compares an independent second run of the new park stage, and writes programmatic plans and SVG contact sheets by seed. Additional seeds proceed through final city clearance. Synthetic narrow, triangular, concave and large park layouts are also exported.

Implementation modules: `src/engine/parks/landscape-composition-field.js`, `landscape-composition-routing.js`, `landscape-composition-planner.js`, `landscape-composition-diagnostics.js`. Tests: `test/landscape-composition.test.js`.
