# Landscape Rooms experimental checkpoint

The new default checkpoint, **Upstream Civic Centers · Landscape Rooms**, replaces only the ordinary large-park planning stage of the preceding Large Park Architecture experiment. It uses the same street reserves, entry-point machinery, metric path settings and downstream semantic surface pipeline. Mini-parks, radial civic parks, streets, buildings outside the parks and the other selectable checkpoints retain their existing implementations.

## Regression evidence

Five browser exports in `Workspace/CHUGGA-large-parks-*` contain eleven parks at 1000 × 750 m. The seeds are 2491458252, 2984294238, 3885250531, 3927137062 and 4182789191. Four exports were made after Step 3 and one after Step 7. `scripts/benchmark/benchmark-landscape-rooms.mjs` reads the actual exported structured geometry and recomputes comparable metrics. It also regenerates both planners using identical street geometry, settings and seeds. The regenerated boundaries overlap the original export boundaries by 98.7–100% by area; paired regenerated boundaries and pavement match exactly. A second invocation of the new park stage matches its first serialized result for each seed.

| Metric (per-park mean unless stated) | Original exports | Regenerated legacy | Landscape Rooms |
| --- | ---: | ---: | ---: |
| Primary/promenade length within 12 m of park edge | 68.9% | 73.4% | 35.6% |
| All path length within 12 m of park edge | 49.5% | 50.4% | 37.6% |
| Path length with chord ratio ≤ 1.015 | 63.7% | 68.8% | 19.3% |
| Largest lawn as a fraction of total lawn | 51.1% | 53.5% | 23.0% |
| Total path surface / park area | 15.0% | 15.1% | 16.8% |
| Installed facilities, total | 77 | 77 | 51 |
| Parks containing scenic paths | 4/11 | 6/11 | 11/11 |
| Explicit two-access interior landscape circuits | unavailable | unavailable | 31 |
| Accessible entrances, total | 74 | 74 | 74 |
| Accessible installed destinations, total | 77 | 77 | 51 |

The legacy algorithm establishes a tree of direct terminal-to-terminal routes and fits facilities before adding optional scenic paths. This favors nearby gates and the relatively narrow available strips between facilities. A low path-area ratio alone therefore concealed a large perimeter bias. The original data also contains connected parks with only straight routes or isolated scenic features. The room-first approach reduces that bias substantially while keeping the overall path footprint modest. The explicit circuit count requires two distinct attachment locations and at least 20 m of centerline beyond a 10 m boundary band. Legacy records contain no equivalent named circuit records; the common independent graph-cycle metrics are also exported for both planners.

## Previously unseen seeds and full clearance

Five additional 500 × 500 m cities were regenerated through Step 7, compared with the legacy street and park stages, and subjected to the full semantic and robot-clearance validation.

| Seed | Parks | Rooms | Interior loops | Accessible entrances | Accessible destinations |
| --- | ---: | ---: | ---: | ---: | ---: |
| 98731 | 3 | 11 | 5 | 16/16 | 7/7 |
| 612905 | 0 | 0 | 0 | — | — |
| 203109 | 0 | 0 | 0 | — | — |
| 234875 | 2 | 9 | 5 | 13/13 | 8/8 |
| 65107 | 3 | 11 | 8 | 16/16 | 6/6 |

All eight parks have one connected graph, all graph edges covered by final path surfaces, all gates reconciled, and every installed destination and building delivery point accessible. The five full-city runs returned zero invalid polygons and zero overlapping surfaces, and their mini-park path records are identical to the previous checkpoint. One preliminary park surface in seed 98731 exceeded its boundary by 0.00235 m² (a millimetric overlay sliver); the composed city passed the final surface validation. All ten tested seeds reproduced their park-stage data deterministically.

## Planning sequence

1. Choose the existing seeded park program using physical size and road exposure. Establish feasible gates and the clearance-valid interior.
2. Divide the park into one to seven rooms based on area, available width and shape. Recursively split the largest feasible region along its major or minor architectural axes. A gently bowed dividing line creates continuous shared boundaries, with both child polygons derived from one cutter. Reject disconnected or undersized subdivisions. Assign meadow, woodland, waterfront, recreation, civic garden and commercial gathering roles to rooms by program priority and suitability (interior depth, room width, area, and gate proximity). The woodland and meadow cores reserve open landscape; geometry is kept as structured metric polygons.
3. Select room anchors in accessible interior space. Construct an adjacency-weighted spanning backbone across rooms, with shared boundary guide points where useful. Connect gates into this backbone and upgrade the strongest interior alignment to a promenade. Formal direct routes remain valid.
4. Fit facilities exclusively inside suitable rooms. Use the existing facility catalogue and metric building/apron dimensions, smaller variants, buffered clearance routing, separation and an open-space budget. Courtyards have local gathering areas. Omit facilities that cannot fit with valid access; a restaurant may fall back to a smaller kiosk. Recorded rejected candidates and omission reasons identify unmet program opportunities.
5. Add meadow perimeter walks, narrow woodland scenic trails and pond shoreline circuits. Each loop is accepted as a complete arrangement only if its footprint fits and it can be attached at two spatially separated positions. Use existing constrained routing and quadratic Bézier fillets at actual route bends, testing the sampled centerline against its permitted domain. Where curves cannot fit, a valid direct or obstacle-aware alignment is retained.
6. Assemble semantic pedestrian geometry and existing obstacles, distinguish scenic pedestrian-only paths from robot routes, node the path graph and test gate and destination access. At Step 7 the existing operational clearance pipeline revalidates the park against the final city. No new trees, furniture, playground equipment or three-dimensional assets are generated.

## Diagnostics

- `rooms`: role, area, polygon, shared neighbors, representative anchor, protected core and residual landscape geometry. Room roles express planning intent; a waterfront room may remain dry when its pond does not fit. No external geographic data is used.
- `paths`: metric centerline, width, polygon, semantic hierarchy, route role, routing method for generated connections, room or facility reference and robot eligibility. `loops` identifies ring paths and their two backbone attachment coordinates.
- `facilities`, `omissions`, `rejections`: actual installed footprints, reserved aprons, accessible destinations and summarized failed candidates. Facility counts intentionally emerge from room capacity and valid fitting; a purely scenic park may have no installed service buildings.
- `layoutDiagnostics`: per-hierarchy path lengths, path surface areas and area shares, unioned path footprint, 12 m boundary proximity, chord-ratio straightness, graph cycles, named interior loops, room allocation, facility hull and nearest-neighbor distances, largest contiguous lawn, accessible gates and destinations, robot center surface and eligible centerline coverage. Per-hierarchy surface areas may overlap at junctions; the total uses the union. Robot-centerline coverage measures geometric clipping to the clearance surface; it is a complement to the entrance and destination connectivity tests.
- At Step 3 the metrics describe preliminary park clearance. At Step 7 they are recalculated with the final city clearance geometry. Robot-ineligible scenic routes remain connected pedestrian paths.

The map provides a Landscape room boundaries toggle, alongside the existing route and rejected-candidate overlays. The SVG contact sheets show each layout and matching diagnostic map, with metric scale bars and role colors. JSON schema `chugga-large-parks/2`, experiment version `landscape-rooms-v1`, uses meters, x right and y down. No existing export format is required to change when using the old experiment.

## Reproducibility

From the project root, with the five original exports available:

```sh
node scripts/benchmark/benchmark-landscape-rooms.mjs Workspace/Landscape-Rooms-Evaluation all baseline-only
node scripts/benchmark/benchmark-landscape-rooms.mjs Workspace/Landscape-Rooms-Evaluation all reference
node scripts/benchmark/benchmark-landscape-rooms.mjs Workspace/Landscape-Rooms-Evaluation all unseen-full
```

Each comparison includes the original source metrics where available, paired regenerated layouts, geometry and diagnostics, settings, exact seed, deterministic replay and separate vector contact sheets. Reference comparisons run through the dedicated large park stage. Unseen cases run through full clearance and check mini-park path equality. Browser-generated exports may differ slightly from independently regenerated Node street geometry; the comparison includes each original boundary overlap. The benchmark includes seeds which can have no ordinary park reserves, a valid outcome of the unchanged city generator.

## Limitations

The room partition is a bounded heuristic rather than a full landscape-design optimizer. Water features are metric pond footprints and shoreline paths; the new independent planner does not yet create new pedestrian bridge structures over ponds. There can be fewer recreational or commercial facilities than in the legacy planner, especially when tapered rooms or a central spine divide candidate sites. For example, seed 2984294238 has a landscape park where a pond fails the fit constraint. The interior circuit and coverage metrics describe structural improvements but cannot establish that every landscape is aesthetically successful. Open meadow cores remain part of the design. Future work can evaluate the room program fit before installation using the exported evidence.

Implementation: `landscape-rooms.js` (partition, role assignment), `landscape-paths.js` (geometry and loop routing), `landscape-park-planner.js` (staged park planning), `park-layout-diagnostics.js` (common metrics), all in `src/engine/parks/`. `test/landscape-rooms.test.js` exercises a deterministic synthetic layout, partition completeness, circulation, clearance, atomic loop connections and spline containment.
