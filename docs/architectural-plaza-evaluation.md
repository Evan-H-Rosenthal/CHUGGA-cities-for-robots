# Rooms, Rails & Bays — initial evaluation

## Experimental scope

The new checkpoint uses the independent reviews' room, shared-path, rail and bay framework, retaining CHUGGA's actual metric fixture footprints, occupied-use geometry and hard clearance validation. The previous Upstream Civic Centers checkpoint is still independently selectable. The circular civic planner is the positive control and uses the same implementation in both checkpoints.

## Seed 1220169039: controlled local comparison

The supplied export contains 195 plazas (194 ordinary, one circular civic), records a modified source tree and is not guaranteed to reproduce byte-for-byte from its Git revision. We used its actual pre-furniture polygon and surrounding context to reconstruct the local input of each ordinary site, then ran both planners against each identical reconstructed input. Existing street fixtures, building doors, curb/crossing geometry and robot dimensions are shared. Adjacent plaza furniture is excluded from both replays; clipped and independently classified input layers can differ slightly from the original full-city walk polygon. The original export furnishings are therefore a reference, while the replay pair is the controlled comparison.

| Measurement (194 ordinary sites) | Original export | Replayed previous planner | Rooms, Rails & Bays |
| --- | ---: | ---: | ---: |
| Sites with non-bollard furniture | 140 | 159 | 170 |
| Non-bollard fixtures | 574 | 660 | 884 |
| Trees | — | 194 | 254 |
| Benches | — | 238 | 496 |
| Median physical coverage | 2.26% (all sites in review) | 2.75% | 3.67% |
| Sites with lost previously reachable terminal pairs | — | 0 | 0 |
| Sites with lost previously reachable terminal centers | — | 0 | 0 |
| Local clearance component-count changes (either radius) | — | 38 | 14 |
| Median planner time | — | 0.138 s | 0.128 s |
| 95th percentile planner time | — | 0.402 s | 0.716 s |

Terminal-pair/center checks use the original exported access points and continuous polygon erosion at pedestrian and configured robot radii. Counts of components after eroding the recomputed local walk can change due to small residual components or overlay tolerances; component count alone is not equivalent to lost access. The new planner uses the production clearance validator for each installed module and additionally retains initially accessible derived terminals. Eleven sites retained one or more access reservations where route approximation did not resolve a shared network link; the audit distinguishes this from loss of reachable terminal pairs.

| Area band | Sites | Previously furnished | Architecturally furnished | Previous non-bollard fixtures | Architectural non-bollard fixtures |
| --- | ---: | ---: | ---: | ---: | ---: |
| <50 m² | 39 | 18 | 24 | 36 | 34 |
| 50–<100 m² | 64 | 53 | 57 | 142 | 147 |
| 100–<200 m² | 53 | 51 | 51 | 201 | 255 |
| ≥200 m² | 38 | 37 | 38 | 281 | 448 |

| Regression site | Previous non-bollard fixtures | Architectural fixtures | Rooms |
| --- | ---: | ---: | ---: |
| plaza-2 | 0 | 0 | 2 |
| plaza-5 | 13 | 18 | 2 |
| plaza-10 | 5 | 17 | 3 |
| plaza-11 | 10 | 8 | 1 |
| plaza-61 | 14 | 32 | 1 |
| plaza-63 | 2 | 4 | 2 |
| plaza-89 | 18 | 22 | 2 |
| plaza-104 | 5 | 7 | 2 |
| plaza-114 | 7 | 31 | 2 |
| plaza-216 | 9 | 15 | 2 |
| plaza-229 | 4 | 9 | 5 |

The new plans contain 288 rooms in the local replay. The two largest improvements among these examples are repeated frontage bays rather than independent scattered fixtures; the plaza-5 and plaza-114 diagnostic sheets show their room boundaries, paths, rail phases and gathering pockets. Twenty-four ordinary sites still have no installed non-bollard furniture, with explicit no-fit or passage decisions. The triangular plaza-2 remains a known difficult case. One selected ordinary landmark ensemble was installed. Formal mirrored-pair composition and additional landmark/activity grammars are deferred. No blind visual-rating study or robot travel-time optimization has been performed.

Reproduce the paired analysis from the supplied export:

```sh
node scripts/benchmark/benchmark-architectural-plazas.mjs "<export-folder>/plazas.json" comparison.json
```

## Generated-city checks

A separate 1000 × 750 m run using the supplied seed and recorded engine/road settings produced 188 ordinary plazas and one civic plaza on the local Node engine. This differs from the 194 ordinary sites in the original browser export, so the full-city run is an integration check, not an ID-for-ID comparison. It furnished 167 ordinary sites with 887 non-bollard fixtures (256 trees, 493 benches) across 298 rooms and 511 installed bays. All 189 plazas were robot-accessible, with zero invalid polygons and zero overlapping semantic surfaces. The city still reported eight crossings with insufficient clearance and six disconnected park entrances. Their causes were not isolated by this plaza experiment. The full-city run used the preceding anchor adapter. The final paired replay and repeated small-seed checks use the existing landmark module library directly.

| Seed (350 × 350 m) | Ordinary plazas | Furnished ordinary plazas | Civic | Installed bays | Inaccessible plazas | Invalid polygons / overlapping surfaces |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 7 | 6 | 1 | 14 | 0 | 0 / 0 |
| 42 | 21 | 19 | 1 | 55 | 0 | 0 / 0 |
| 1896344065 | 9 | 7 | 1 | 15 | 0 | 0 / 0 |

The three small-seed results were repeated after the final landmark adapter change with identical plaza, furnishing, bay and accessibility counts. The seed-100 schema-2 export contained eight valid PDF pages, including the unchanged civic layout. Synthetic regression tests cover rectangles, L/U plans, tapered/angled facades, holes and narrow passages, check room-area conservation and clearance connectivity, and verify deterministic placements and lower score terms when installed furniture is removed or incorrectly oriented. The circular test compares the old and new variants directly.
