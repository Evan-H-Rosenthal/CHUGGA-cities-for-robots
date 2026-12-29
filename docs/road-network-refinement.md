# Road Network Refinement

This checkpoint extends Mini-park algorithms and retains the existing tensor fields, radial civic centers, water, parks and downstream city semantics. It runs during **stage 2**, before street pavement, lane sections, parcels, and any subsequent city detail. The earlier checkpoints keep their original road processing.

For the follow-up traffic routing changes and six-seed evaluation, see [Routing continuity](road-routing-refinement.md).

## Repair pass

1. Normalize native street centerlines after radial and waterfront adjustments; assign seeded street profiles to establish each intended cross-section. Profile selection uses the existing generator and the original route identities.
2. Detect geometric contacts with the existing intersection machinery. Measure each centerline by arc length; gather contacts with the corresponding segment and station. Estimate a junction's footprint with a disk whose radius is the widest approaching half-carriageway plus 1.4 m.
3. Remove short, redundant minor routes (at most 3.5 m), and trim terminal overshoots or return loops where the same receiving road is contacted again. Keep land-boundary exits, meaningful dead ends and road connections. Candidate removals must preserve road adjacency and component count.
4. Inspect nearby terminal junctions on the same receiving road. Opposing stems may join at one station; same-side stems may slide up to 8 m along the receiving centerline, provided spacing improves without reducing clearance to other nearby junctions. Keep major, main, waterfront, bridge and circular alignments fixed.
5. Where a minor road meets another road at an acute angle (8–27 degrees, or up to 40 degrees when approaching a civic ring), consider a smooth local cubic transition over at most 16 m. Preserve the rest of the road. Reject self-intersections, new unintended crossings, lost connections, and additional intrusion into protected parks or water. Never force every junction to a right angle.
6. Recompute the intersection topology from the repaired centerlines. A junction approach is a continuous route exit from a small contact disk, with a station, sign and actual outward direction. Terminal pieces contained in that disk do not create an approach. Collapse coincident directions, and retain distinct two-arm connections separately from traffic junctions.
7. Rebuild the metric road corridors, sectional lanes, turning pockets, parking, medians and crossing locations from these centerlines. Short approaches retain topology but are excluded from infrastructure that cannot fit. Traffic-signal poles and controlled lanes refer to the refined junctions. A provisional stage-two export uses dry roadside strips for crossings and signals; final locations are evaluated against pedestrian surfaces in the later stages.
8. Pass refined geometry into the vendored engine's block and building graph before parcel subdivision. The engine's native polygon extraction, footprint generation, seeded controls and water/park exclusion rules remain in use. A changed block may naturally result in different building subdivisions. The working geometry and native park paths are kept separately.

## Diagnostics

Enable **Road diagnostics** after stage 2 to see repaired portions, close junctions, estimated envelope overlaps, acute approaches, residual fragments and approach inconsistencies. Export Roads produces the normal metric network JSON and vector plan plus a diagnostic SVG and detailed JSON for this checkpoint.

The JSON includes original and revised centerline fragments and repair categories, minimum junction spacing and angles, individual defect records, route length and component statistics, and the number of distinct approaches, repeated lane roles and bearing inconsistencies in the traffic output. Indices refer to each respective graph; positions and source-route identities can be used to compare stages. Coordinates throughout are metres, x-right and y-down.

Three geometry measurements are exported:

- `before` measures the incoming network as identified by the legacy junction collector.
- `comparableBefore` measures the original centerlines with the new approach resolution. Use this to isolate effects of geometry edits.
- `after` measures the same way on the refined network. Exported traffic also has its own before/after report.

A close pair is on a shared road and separated by less than the summed envelope radii plus 4 m. Overlapping envelopes are disk approximations, so a reported overlap identifies a candidate for inspection. The approach angle threshold for diagnostics is 28 degrees. Centerline connected components use a 0.75 m contact tolerance. Bearing inconsistencies compare a local probe against the reported outward approach (30 degrees for the geometry measure, 15 degrees for traffic). The reported short traffic approaches include real arms too short to safely attach full lane and signal infrastructure.

The pass is deliberately limited to local repairs. It cannot guarantee that every intersection envelope is separated, especially where protected or conflicting approaches cannot be safely changed. It does not establish engineering sight-distance compliance, traffic capacity, or standards-compliant intersection design. Remaining candidates are reported instead of forcing an unsafe edit.

## Regression evaluation

The original Stage 2 exports supplied the seeds and settings. The new network was independently regenerated with the same settings for each seed. Each folder within `Workspace/RoadRefinementFinal` contains the final plan, diagnostic plan, road network JSON and regression report.

| Seed | Repairs | Close pairs (legacy → refined) | Envelope overlaps (legacy → refined) | Residual pieces (legacy → refined) | Components |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1788529936 | 30 | 33 → 28 | 31 → 21 | 16 → 1 | 2 → 2 |
| 2765743710 | 28 | 13 → 10 | 12 → 5 | 24 → 0 | 1 → 1 |
| 2966184137 | 24 | 11 → 9 | 6 → 2 | 18 → 0 | 2 → 2 |

With the same canonical topology extraction on both sides, estimated envelope overlaps changed from 30 to 21, 9 to 5 and 5 to 2. The total route lengths changed by less than 0.05% in all three maps. The initial isolated components in two seeds were retained.

| Seed | Duplicate traffic directions | Repeated lane roles | Traffic bearing discrepancies | Short approaches |
| --- | ---: | ---: | ---: | ---: |
| 1788529936 | 3 → 0 | 0 → 0 | 31 → 0 | 456 → 426 |
| 2765743710 | 6 → 0 | 7 → 0 | 33 → 0 | 356 → 318 |
| 2966184137 | 13 → 0 | 16 → 0 | 26 → 0 | 438 → 338 |

Specific cases from the supplied exports:

- 1788529936, junctions 135/136 were 2.92 m apart because a short return loop contacted the neighboring road twice. The repaired graph has one two-arm bend at the latter location. Citywide minimum junction spacing improved from 2.92 m to 4.57 m.
- 2765743710, junction 65 was formed from two short terminal hairpins. The false multi-arm traffic junction is gone.
- 2966184137, junction 219 now has three distinct approaches, including the genuine coastal directions. Junction 1 now also has three approaches at its original coordinates, down from seven.

Reproduce these comparisons after building the engine, using the original city road export directories in `Workspace`:

```sh
npm run prebuild
node scripts/benchmark/benchmark-road-refinement.mjs Workspace/RoadRefinementFinal 1788529936 2765743710 2966184137
```

The benchmark uses the original exported traffic records for the before comparison. The interactive checkpoint independently measures its pre-refinement network during export. The source files governing the repair and the resulting traffic are [road-refinement.js](../src/engine/roads/road-refinement.js), [road-topology.js](../src/engine/roads/road-topology.js), [links.js](../src/engine/pedestrian/links.js), [expanded-streets.js](../src/engine/roads/expanded-streets.js), [intersection-traffic.js](../src/engine/roads/intersection-traffic.js) and [headless.ts](../vendor/mapgenerator/src/headless.ts).
