# Park export

The Export Parks command captures the completed city without regenerating it. It uses the same directory picker and ZIP fallback as Export Plazas. One PDF page and an individual SVG capture each park with identical metric crops and three panels for pre-furniture ground, final furniture and navigation diagnostics.

The JSON includes each park boundary, area and bounds, path surfaces, centerlines, entrances, facilities, destinations, nearby buildings, crossings, semantic surfaces, vegetation, furniture physical and occupied footprints, robot clearance footprints and actual robot center surfaces. Planner records retain their original schema, including Cells Voronoi seeds, original and contracted islands, native edges and gate candidates where available. Final clearance is taken directly from the existing authoritative city validator.

The diagnostics file includes recorded planner decisions, omissions, coverage, vegetation counts and rejection summaries, access results, path components and city validation. Candidate-level placement traces that were never recorded are explicitly unavailable. Exports do not synthesize rejection events or rerun generation.

The coordinate origin is the city upper-left, x increases right and y increases down. Geometry is in meters. The metadata contains seed, world dimensions, source revision, generation stage inputs (including park probabilities), robot configuration and schema version. Native park regions lacking a dedicated planner record are labeled Native warped tensor; derived metrics and geometry remain available.

Generation references: mini-park-algorithms.md and vegetation.md. Earlier standalone large-park export remains available in its original checkpoints.


# Mini-park algorithms

This checkpoint extends Activity Programming, leaving the city road engine, ordinary plazas, circular civic plazas, prior checkpoints, and the separate Park Laboratory available. It operates on the mini-park reserve produced by the existing semantic ground stage. All coordinates, widths, and areas use metres or square metres in the city's existing x/y coordinate system.

## Methodology

The three independently authored planners draw on published methodologies. They are adaptations for compact urban robot-accessible parks, not reproductions of the upstream game mods or papers.

- **ParkManager neighborhood green** builds a bounded visibility roadmap from perpendicular gate approaches, a broad interior anchor and spaced interior samples. Seeded curved connections are checked against the inset park polygon. A minimum-cost connecting tree, pruning of unused branches, parallel-path rejection and an optional complete coverage loop create the circulation network. The loop must form a usable landscape island. Lawns remain open with occasional groups of shade trees and a pond where a sufficient interior lawn lies near a path. This draws on the hybrid roadmap, terminal connection, coverage loop and path separation ideas of [ParkManager](https://github.com/tomkpunkt/ParkManager), with CHUGGA's polygon operations and a simpler sampled roadmap instead of the mod's triangulation, Unity geometry or game entities. No ParkManager source has been copied into this checkpoint.
- **ProbableTrain Modified woodland retreat** locates a broad interior point by testing clearance from park boundaries, then reserves a circular or square plaza before constructing paths. A local line field blends the destination-aligned tensor with a seeded noise-rotated direction using double-angle tensor components. Bounded integration yields smoothly displaced approaches ending at the plaza boundary. Alternative lower-curvature routes and the existing constrained polygon router handle awkward sites. Redundant near-parallel approaches join the existing network when possible. This is an independent compact-site adaptation of [ProbableTrain's tensor-field and streamline methodology](https://github.com/ProbableTrain/MapGenerator/blob/master/docs/algorithmoverview.md); it uses destination-constrained integration instead of the native citywide separation and streamline seed loop. The plaza contains a focal sculpture/fountain, coordinated perimeter furniture and optional dining or vendor space. The remaining landscape is planted as woodland.
- **Cells activity garden** follows Michael Vasiljevs's [Procedural Modelling of Park Layouts (2018)](https://www.cg.tuwien.ac.at/research/publications/2018/VASILJEVS-2018-PMPL/) smoothed cellular subdivision principle. Spaced seeded sites generate Voronoi polygons by successive bisector clipping. Original polygons are clipped to the park and retained, while the uncut polygons are contracted 1.5 m, smoothed, then clipped. The resulting inter-island space is the pedestrian network. Original internal edges and their boundary intersections determine gate candidates, with no shortcut through an island. The largest geometrically feasible cells may contain one restaurant, one playground, one food court or decorative landscape; planting and open lawn remain valid. Restaurants have an actual restricted building footprint, a paved terrace, a door and a pickup point. Playgrounds have restricted surfaces and an adjacent dropoff. Vendor candidates are derived from original internal Voronoi vertices and contracted island edges; larger assets are attempted before small carts, with occupied queue and separate approach geometry. The facility assignment, metric occupancy constraints and site-specific program are CHUGGA adaptations.

## Stages and connectivity

The planners run during construction of the mini-park ground model. Stage 4 previews the completed ground, path surfaces and facilities. Stage 5 includes mini-park furniture and trees as typed furniture records. Stage 6 applies the same citywide pedestrian clearance validator to the finished traversable union and reports gate and destination accessibility.

Neighbor detection tests a short inter-park connection against one road centerline and pavement, with a transverse approach constraint. Connected components use a single eligible style, with independent seeds per park. A candidate Cells style must have viable original boundary contacts for every group member. Entrance selection prefers existing planned pedestrian-crossing landings and separates gates in both Euclidean and perimeter distance. The final diagnostics attach a crossing ID only when the actual crossing and entrance share a robot-connected component. No new midblock crossing is added on the basis of park proximity.

The standard path width is 2.6 m, with widened gate transitions clipped to the park and sidewalk. Mini-park fences are removed using the existing small-park reserve mask; large parks and other fences follow the existing pipeline. Grass, water, playgrounds, buildings, fixture solids and occupied use envelopes remain blocked. The shared `retainRoutes` geometry validation is used for furniture, and the authoritative city clearance stage evaluates all park access points with the configured robot dimensions. If the robot settings are edited after ground generation, rerun the affected steps for a plan tailored to those dimensions. The final diagnostic may expose sites with insufficient clearance and does not assert inaccessible destinations are valid.

## Furniture and geometry export

- Furniture uses the existing metric catalogue and rectangle geometry. Benches follow path tangents or plaza perimeter alignment, with paved 2.8 m by 2 m seating recesses where feasible. Occupied seating and table envelopes are retained. Lamps and bins are aligned with circulation; dining is arranged in repeated rows with aisles.
- The tree model records trunk diameter, height, canopy dimensions and base height, asset type, collision circle and seed. Trunks are checked against pedestrian space, activity areas and other obstacles. Canopy overlap is allowed.
- `miniParkPlans` in the geometry JSON contains park IDs, selected algorithm, neighbor group, geometry, path geometry and centerlines, original and contracted Voronoi cells/edges/vertices, gate thresholds and approach probes, plaza and recess geometry, facilities, pickup/dropoff destinations, and omissions. At stage 5 the shared `streetFurniture` array includes each mini-park furniture record with a stable ID, source mini-park ID, metric position, orientation, physical and occupied footprints, operating geometry where applicable, and tree metadata. Final clearance exports actual robot center surfaces and accessibility flags.
- The map reuses the shared furniture legend and shows facility surfaces separately. The mini-park diagnostics panel reports style, area, entrance counts and destination accessibility.

## Evaluation

The repeatable benchmark is `node scripts/benchmark-mini-parks.mjs <output-directory> 42 100 1220169039 13`. It generates full 500 m × 500 m cities through clearance, exports JSON containing park programs and fixtures plus authoritative validation, and writes an SVG contact sheet per seed. Synthetic regression tests cover all three styles, deterministic geometry, original Cells gate contacts, tree collision, navigation and shared neighbor styles. The experiment uses no composite aesthetic score.

### Observed 500 × 500 m city results

| Seed | Mini-parks | Styles | Robot-accessible entrances | Robot-accessible destinations | Parallel path pairs |
| --- | ---: | --- | ---: | ---: | ---: |
| 42 | 1 | Woodland retreat | 4/4 | 4/4 | 0 |
| 100 | 3 | Cells | 11/11 | 20/20 | 0 |
| 1220169039 | 4 | Woodland retreat, Cells | 12/12 | 23/23 | 0 |
| 13 | 1 | Neighborhood green | 4/4 | 2/2 | 0 |

All four cities reported zero invalid semantic polygons and zero overlapping semantic surfaces. The adjacent woodland parks in seed 1220169039 shared their style and both linked to validated crossing 181. The sampled parks ranged from approximately 549 to 1,836 m². The SVG plans and structured data are available in the local `Exports/MiniParkAlgorithmsFinal` directory. The tests cover these sampled configurations; further seeds and manually edited geometries may uncover additional edge cases.

### Limitations

The roadmap and constrained field are simplified adaptations, particularly for irregular narrow sites. Entrances or facilities may be omitted when the geometry cannot support access. Neighbor coordination uses the closest transverse road and eligible crossing landings; it does not force a crossing or a symmetric entrance across an unsafe road. The Cells contract-and-smooth algorithm retains its topology, but facility population uses a small planar grammar rather than the thesis's complete grammar framework. The current contact sheets are plan views and do not model detailed playground equipment or 3D assets.

The existing LGPL ProbableTrain engine and notices remain in place. The Park Laboratory's independent external research engines remain separate.


# Shared vegetation

The Mini-park algorithms checkpoint uses a metric tree record for park, street, plaza and median planting. Earlier city checkpoints keep their existing paved furniture generation and rendering.

- `src/city/semantics/tree-model.js` stores the five configurable archetype ranges, linked seeded maturity, modest proportional variation, oriented crown polygons, separate trunk collision geometry, canopy base height and asset metadata.
- `src/city/semantics/vegetation.js` provides variable-radius rejection/Poisson scatter, grove-biased sampling, arc-length linear rows and inset perimeter rows. Spacing uses the sum of canopy radii multiplied by density, with a separate minimum trunk gap. The target is a clipped union of canopy footprints. Coverage is a soft stopping target, and restricted sites may fall short.
- Woodland parks use dense broad-canopy and coniferous planting on non-plaza landscape; neighborhood greens use grove-biased broad/ornamental planting; Cells parks plant designated tree islands, with small ornamental palettes on small islands. Large park lawns receive the neighborhood planting treatment without changing their path graph.
- Street and plaza furniture planners retain already validated well locations and spacing. The shared model supplies elevated columnar street trees and broad plaza trees with separate crown/trunk geometry. Median planting retains its existing locations and uses a consistent columnar palette. This preserves the previous street/plaza placement algorithms and avoids regenerating circulation.
- Low crowns are rejected where they would intersect protected pedestrian ground below 2.5 m or vehicle pavement below 4.5 m. Trunks must remain in permitted planting ground, clear of protected areas. These are initial geometric design parameters; the model does not simulate individual branches or vehicle heights dynamically.
- The mini-park probability sliders are relative weights, normalized among the geometrically eligible styles within each neighboring-park group. If no positively weighted style fits, the neighborhood-green fallback is used. Changing weights invalidates the building/entrance stage and subsequent results.
- The geometry JSON contains the shared tree records, vegetation diagnostics for mini-parks and large parks, and median tree records. The UI displays per-park coverage, counts, archetypes, trunk diameter ranges and rejection totals. Coverage is measured over landscape, with whole-park coverage also recorded for mini-parks.

The model is geometric and two-dimensional. Canopy polygons are visual and semantic metadata; only trunks, approved planting wells, and other physical restrictions affect the ground clearance model. Low foliage crossing a navigable volume is prevented at placement time. Original named tree aliases remain available for existing callers.
