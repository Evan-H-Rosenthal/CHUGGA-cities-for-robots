# Large Park Architecture — experimental checkpoint

## Integration and dependencies

The latest selectable checkpoint, `large-park-architecture-v1`, retains Activity Programming for ordinary plazas, the circular civic grammar and mini-park generation. It adds an independent park stage after streets and before buildings. Previous checkpoints still use their six-stage pipeline. Changing the park widths or robot configuration invalidates Step 3 onward. Rerunning the park stage consumes the same immutable street geometry and replaces the stage's in-memory park plans; later stages reconcile those plans against the final sidewalk, fence, crossing and clearance surfaces.

The ProbableTrain engine still calculates its historical local tensor streamlines during street generation, which keeps the street graph and seeded upstream behavior consistent. For the new ordinary large parks, their interior traces are suppressed in the Step 2 preview and omitted from the final park network. The original radial civic paths and small-park paths use the existing `parkNetwork` integration. The new planner works with the dry large-park components after subtracting water, carriageways, the coast setback and civic disks. The existing 2.4 m park perimeter sidewalk determines the preliminary fenced interior. Islands or dry pieces on opposite sides of a city river are planned independently, with city bridge connectivity handled by the existing road-bridge system.

## Method

Source: `src/engine/parks/large-park-planner.js` and `index.js`. All coordinates are planar meters. The planner uses the existing JSTS polygon functions, seeded random generator and obstacle-aware lattice route finder, along with the existing semantic surface and clearance evaluator.

1. Site analysis derives area, perimeter, approximate local width, the dominant real boundary axis, usable interior, existing street frontage and candidate gates. Gate candidates are sampled on the boundary, tested against the preliminary sidewalk ring and carriageway, scored for road proximity, nearby intersections, frontage hierarchy and separation. Up to nine well-spaced gates are selected per dry component. Gate transitions cross the future fence and preserve an internal approach and sidewalk landing. Actual sidewalk reconciliation occurs once the downstream geometry exists; omitted or unmatched gates are reported.
2. A seeded park program chooses among recreational, cultural, landscape, gathering and balanced activities, with size and frontage influencing the eligibility mix. Each program has a bounded facility catalogue and priorities. Sites are sampled on a metric lattice, aligned to the dominant park axis, ranked by the distance to a relevant destination or entrance and a seeded tie term. Facilities are accepted with boundary clearance, 2.5 m spacing between allocated regions, entrance/destination keepouts and an allocation limit of 36% of park area. The candidate's restricted footprint is removed from the primary-path clearance polygon; all existing gates and facility access points must still belong to one remaining component. The catalogue records failed fit, spacing, landscape-budget and connectivity checks with aggregate counts and up to three sampled rejected polygons per facility attempt family.
3. The main route tree first joins gates and a suitable central gathering point using the shortest feasible pair between connected and unconnected terminals. Obstacles and local clearance define the continuous routing domain. Straight paths receive gentle, validated bows where they fit; obstructed paths use the existing lattice route search and a quadratic corner-cutting pass accepted only when the continuous domain covers the new line. Facility connectors preferentially join an existing path at a projected junction. A sufficiently wide interior section of a major route can become a promenade, with narrower approaches left at gates. The nominal path widths are 5.0 m promenade, 3.8 m primary, 2.7 m secondary, 2.2 m facility connector, and 1.2 m scenic trail; widths are adjustable and robot-carrying paths are enlarged if needed to accommodate the configured circumradius and buffer. Narrow optional scenic paths are marked pedestrian-only and excluded from the robot traversal surface.
4. Secondary links are considered only where the actual noded backbone produces a significant detour (more than 1.45 times the direct distance plus 12 m); no more than two are added. A buffer-overlap check suppresses redundant routes. Optional pond circuits follow an offset shoreline, with a short connector to a validated scenic destination. A rare bridge proposal requires a material gate-to-gate detour, a 4–20 m single water span, dry clearance at both landings and no other obstacle collision. The bridge has an explicit deck and metric centerline; only its deck can cross the pond. Roads and actual river bridges remain separate systems.
5. Lawns are the remaining contiguous land after walkable paths, paved gathering areas and restricted facilities. Buildings, sports surfaces, playgrounds and water are separate semantic polygons. The lawn is non-traversable for the default robot. Facility allocation regions reserve exterior space around use areas; a connected perimeter walk is added around courts and playgrounds where the complete buffered ring fits. Furnishing and landscaping inside those regions are future stages. The path graph is noded by geometry union plus a 3 mm endpoint-to-line reconciliation for floating-point T-junctions. A graph component count and uncovered-line audit are exported alongside continuous clearance validation. Building and facility interaction poses are evaluated against actual clearance components through park gates at Step 7, and gate centerlines themselves must fit the corresponding clearance domain. Every graph edge is also checked against the reconciled physical path surface.

### Facility catalogue (metric footprint dimensions)

| Facility | Variants and access |
|---|---|
| Small kiosk court | 24 × 18 or 14 × 11 m paved public gathering; potential vendor pickup and furnishing region |
| Large restaurant court | 42 × 30 or 32 × 24 m paved public nexus with a pure commercial building and separate door approach |
| Basketball | 29 × 16 m playing area with exterior access apron |
| Tennis | 24 × 11 m playing area with exterior access apron |
| Multipurpose sports | 32 × 22 or 25 × 17 m |
| Playground | 24 × 20 or 15 × 12 m restricted play surface, exterior interaction region |
| Restroom | 10 × 7 or 7 × 5 m building |
| Maintenance | 12 × 8 or 8 × 6 m service building with future maintenance/charging semantics |
| Cultural destination | 36 × 25, 25 × 18 or 15 × 12 m building |
| Pond | 38 × 27, 25 × 19 or 17 × 13 m nominal ellipse, with smooth low-frequency radial variations |

The program and available geometry determine which categories are installed. Sports or playground footprints include potential fence linework, while their exterior access is pedestrian ground. Restaurant court interiors are walkable apart from the building footprint. Current facilities have semantic entrance and delivery positions; no detailed equipment, tables, trees or park furnishings are generated.

## Tree representation

`tree-model.js` defines small ornamental, upright street, mature spreading street and large park archetypes. Each has independent metric height, trunk collision diameter, canopy dimensions and shape, canopy base height, planting bed and permanent ground restriction, asset variant and deterministic variation seed. A canopy does not implicitly obstruct ground traversal. `legacyPlazaTree` is an opt-in adapter for existing tree metadata. The existing plaza generator uses its original representation and no tree distribution or 3D mesh generation is performed.

## Export and diagnostics

Step 3 displays the planned park layout and optional route/interaction or rejected-candidate overlays. **Export Large Parks** creates `large-park-architecture.json` and a two-panel vector `large-park-contact-sheet.svg` in a chosen folder, or downloads a ZIP where the directory picker is unavailable. After Step 7, these include reconciled entrance and robot-access information. The JSON contains the seed, metric settings, program, boundaries, facility footprints and orientations, access poses, path hierarchy, graph, reserved regions, candidate outcomes and measured statistics. The ordinary plaza export also contains the park JSON and vector sheet. The shared color palette and actual metric geometry drive the live map and SVG diagnostic sheets. Step 3's clearance is preliminary, while Step 7 evaluates the actual combined city walking geometry.

## Evaluation

The benchmark generates the established 1000 × 750 m development seed through Step 3 and three 500 × 500 m cities through all seven stages. Each repeats Step 3 on the same street checkpoint and compares the exact serialized plans. All four street pavement comparisons against Activity Programming are identical. Seed 42 also replays the original ground pipeline and verifies identical mini-park path records. The ordinary park results are below.

| Seed / world | Large parks | Facilities | Gates | Promenade length | Gate or destination failures | Graph components |
|---|---:|---:|---:|---:|---:|---|
| 1220169039 / 1000 × 750 m (Step 3) | 2 | 8 | 9 | 100.5 m | 0 preliminary | 1 per park |
| 42 / 500 × 500 m (Step 7) | 2 | 8 | 11 | 114 m | 0 final | 1 per park |
| 100 / 500 × 500 m (Step 7) | 2 | 18 | 15 | 141 m | 0 final | 1 per park |
| 300 / 500 × 500 m (Step 7) | 1 | 9 | 7 | 70.5 m | 0 final | 1 per park |

All seven plans replayed identically, had zero incompatible facility/path overlaps and zero uncovered graph edges. Across the three complete cities, all 33 newly planned park entrances retain pedestrian and robot access, and all 35 facility destinations and building delivery targets retain robot access. The final physical path mask covers all 186 graph edges across these five parks. Citywide surface validation reports zero invalid or overlapping semantic polygons in these three cities. The existing citywide diagnostics still include some legacy park entrance or crossing issues. The largest lawn component represents roughly 22–91% of lawn area, depending on park geometry and network. Average park-stage runtime, measured across two replays per city, ranged from about 0.46 to 2.69 seconds. The new programs include gathering, balanced, cultural and recreational parks. Landscape programs are also available. No rare pond bridge occurred in these four seeds; a controlled synthetic bridge test verifies the deck and landing construction and rejection of obstructed or unnecessary spans. The largest development seed was validated at the new park checkpoint, with final clearance tested on the three smaller complete cities.

Benchmark outputs include full park plans, validation and SVG contact sheets in `Workspace/Large-Park-Architecture-Evaluation`. To reproduce:

```sh
node scripts/benchmark/benchmark-large-parks.mjs "Workspace/Large-Park-Architecture-Evaluation" 1220169039 1000 750 park-only
node scripts/benchmark/benchmark-large-parks.mjs "Workspace/Large-Park-Architecture-Evaluation" 42 500 500 full
node scripts/benchmark/benchmark-large-parks.mjs "Workspace/Large-Park-Architecture-Evaluation" 100 500 500 full
node scripts/benchmark/benchmark-large-parks.mjs "Workspace/Large-Park-Architecture-Evaluation" 300 500 500 full
```

Synthetic tests exercise rectangular and irregular parks, narrow sites, determinism, facility collisions, graph topology, metric bridge landings, tree metadata and the independent generation dependency. Detailed furniture, tree distribution, terrain elevation, simulation behavior and architectural meshes are outside this checkpoint's scope.
