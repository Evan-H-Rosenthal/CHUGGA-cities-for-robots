# Road Surface Integrity

The new checkpoint inherits the Road Network Refinement street graph, seeded profiles, compound junctions and traffic assignment. Earlier checkpoints retain the original band function.

The original offset routine already used adjacent cyclic normals. The flat-cap line sweep still put coincident terminals on the same ring. A valid closed ring now uses two signed polygon offsets, with the smaller polygon subtracted from the larger. Winding determines the sign. This same construction drives pavement, setback corridors and complete loop lane bands. A non-simple ring uses overlap past the seam instead. Open roads retain flat ends, bounded offsets and continuous round joins. The existing width profiles keep the outside edges constant through parking and turning-lane conversions. Markings are clipped against each profile and its junction masks.

Before profile finalization, compare a minor terminal with the receiving street's footprint. Only short exposed tails below 85% of their width qualify, with limits on total length, remaining road, nearby water, park protection, world boundaries and adjacency. For a short lower-priority whole branch, both endpoints must meet the same higher-order centerline. A second connection or an enclosed island in the combined corridors vetoes removal. Surface holes are never painted over. This conservative check leaves multi-route and ambiguous slivers available for inspection.

Enable Road diagnostics after stage two. Pink geometry indicates surface findings. Export Roads includes the measurements under roadRefinement.surface and in the diagnostic JSON and SVG. Width checks use the smaller lateral reach of a road, 90% clearance and 3 cm numerical tolerance. Mid-segment samples test centerline containment every 2 m or less. The closure test compares the in-bounds disk against final pavement and flags missing areas above 0.0001 m². Open flat caps can legitimately reduce available clearance close to endpoints. Acute boundary points below 14 degrees and narrow pavement holes with no 3 m core or less than 18 m² require review. These tests cannot infer every destination, legal refuge or traffic island from stage-two geometry.

## Saved road regression

Run with extracted reference directories in Exports after building the generator.

```sh
node scripts/benchmark/benchmark-road-refinement.mjs Workspace/Surface --surface 540810844 1622297815 2378081591 2830733702 2869955579
node scripts/audit/verify-road-surfaces.mjs Workspace/Surface
```

The second command checks serialized geometry against the prior export, rewrites the diagnostics and returns a failing status on seam loss or an increased centerline component count. The first run used the saved settings and the second pass remeasured the finished polygons.

| Seed | Loops | Missing m² after | Components before → after | Cap review | Sharp boundary | Island review |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 540810844 | 1 | 0 | 1 → 1 | 2 | 5 | 3 |
| 1622297815 | 2 | 0 | 2 → 2 | 3 | 0 | 0 |
| 2378081591 | 2 | 0 | 1 → 1 | 7 | 3 | 1 |
| 2830733702 | 1 | 0 | 1 → 1 | 3 | 1 | 2 |
| 2869955579 | 2 | 0 | 3 → 3 | 7 | 2 | 2 |

All eight saved seams previously missed 0.36973 m² each using 32 segments per quadrant. Five additional overshoots qualified for removal. The revised terminal and island guards were also exercised in isolation. The final polygon checks found no unsupported edge, interior narrowing away from terminal caps, centerline exit or exposed lane centerline vertex outside pavement.

Geometric components do not certify directed vehicle reachability. The saved control and two other maps had differences in incoming route subdivision despite equal total centerline lengths. The saved traffic graph and revised graph therefore differ in lane-section counts. The largest strongly connected lane component fell from 1425 to 1365 sections on 1622297815, 1921 to 1911 on 2830733702 and 2094 to 2077 on 540810844. It increased on the other two. These changes require further routing review before treating the networks as vehicle-ready.
