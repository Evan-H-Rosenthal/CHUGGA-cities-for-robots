# Activity Programming — evaluation

The new default checkpoint extends Rooms, Rails & Bays using the two independent second-round technical reviews. The earlier Rooms, Rails & Bays checkpoint is still selectable. Radial civic composition, terrain, streets, buildings, parks, plaza boundaries and street furniture are shared with the earlier checkpoint. See [plaza export methodology](plaza-export-algorithm.md#activity-programming-checkpoint-schema-3) for metric asset dimensions, placement stages, scoring and schema details.

## Controlled comparison on the supplied seed

The second browser export for seed `1220169039` contains 195 plazas, including 194 ordinary sites and one civic ring, at 1000 × 750 m. The controlled comparison reconstructed each ordinary site's pre-furniture geometry, local sidewalks, adjacent buildings and doors, crossings and existing street furniture from that export. Both planners received the same reconstructed inputs; a single citywide allocation was computed across all the ordinary sites before replaying each one. This preserves the actual reviewed site shapes and IDs. Other plaza furniture was excluded from both local replays, and local clearance is limited to the site's reconstructed walking domain. This is a paired site-level experiment; its results are not a fresh browser-scale global clearance run. The supplied original furniture counts are retained as a reference.

| Measure | Supplied Rooms, Rails & Bays export | Replayed Rooms, Rails & Bays | Activity Programming |
| --- | ---: | ---: | ---: |
| Ordinary plazas | 194 | 194 | 194 |
| Plazas with non-bollard furniture | 165 | 170 | 175 |
| Non-bollard fixtures | 827 | 884 | 1139 |
| Plazas with table seating | 1 | 1 | 87 |
| Bench count | 465 | 496 | 447 |
| Tree count | 228 | 254 | 222 |
| Table sets | 1 | 1 | 108 |
| Food carts / newsstands / kiosks | 0 / 0 / 0 | 0 / 0 / 0 | 16 / 7 / 5 |
| Sculptures / fountains | 1 / 0 | 1 / 0 | 3 / 2 |
| Bins / bicycle racks / lights | 0 / 0 / 0 | 0 / 0 / 0 | 191 / 6 / 20 |
| Median physical coverage | 3.55% | 3.67% | 4.21% |
| Sites losing an initially reachable terminal pair | — | 0 | 0 |
| Sites losing an initially reachable terminal center | — | 0 | 0 |
| Local clearance component-count changes | — | 14 | 16 |
| Median per-site time | — | 0.138 s | 0.212 s |
| 95th percentile per-site time | — | 0.762 s | 1.181 s |

All 194 sites retained identical serialized room geometry and morphology (288 rooms). The prior replay installed 506 rail bays; the activity planner installed 453. Of the earlier bays, 392 match the new plan at the millimeter-rounded station center, motif and module variant. This reflects intentional changes in available rail intervals, routing and selection when introducing pads and patches. The selected activity plans include 33 destination pads, 94 social patches and 217 supporting attachments. The checks found no loss of initially reachable terminal pairs or centers at either radius. A residual-component count change alone is not a lost terminal connection; small fragments can differ after polygon erosion.

The preliminary fixed-point vendor approach check rejected all 644 otherwise geometrically valid attempted vendor modules in the browser-context replay. A metric service-side search region, intersected with both clearance domains connected to a common portal, resolved the sampling problem without removing the route, obstacle, occupied-use or terminal validation rules. The revised paired comparison achieves 28 vendors. This is why the new plans export both a connected approach region and a candidate approach point.

| Amenity goal | Requested sites | Furnished sites | Shortfall |
| --- | ---: | ---: | ---: |
| Table seating | 74 | 87 | 0 |
| Food carts | 19 | 16 | 3 |
| Newsstands | 10 | 7 | 3 |
| Kiosks | 6 | 5 | 1 |
| Sculptures | 6 | 3 | 3 |
| Fountains | 2 | 2 | 0 |

The table seating count includes all ordinary plazas with installed table sets, including suitable commercial dining. 83 of the 108 sets are compact bistro assets. The city allocator does not force missing amenities into invalid geometry. Failed allocations and rejected candidate modules are recorded in the trace. There is no second global reassignment pass in this iteration; each assigned site tries up to three complete local compositions.

## Additional full-city tests

Each 350 × 350 m test regenerates common ground once, then uses that same ground and same seed for both stages 5 and 6. The original and new variants export complete spatial JSON, trace JSON and four-panel PDFs. All city plaza boundaries and circular civic furniture footprints were identical between each comparison.

| Seed | Ordinary sites | Furnished before → after | Sites with tables before → after | Median coverage before → after | Installed bays before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| 42 | 21 | 19 → 20 | 1 → 12 | 4.04% → 4.38% | 55 → 49 |
| 100 | 7 | 6 → 6 | 0 → 3 | 3.61% → 4.05% | 14 → 11 |
| 300 | 15 | 14 → 14 | 1 → 8 | 4.65% → 5.35% | 36 → 32 |

All six generated variants report zero invalid polygons and zero overlapping semantic surfaces. The additional comparison audit checks the preceding checkpoint's accessible terminal positions and pairs against the new checkpoint's full robot-center component IDs, and separately tests pedestrian-center pairs on the exported local cropped ground. Across the three full-city pairs, 334 previously connected robot terminal pairs and 147 local pedestrian terminal pairs remain connected. All 573 previously accessible unique building entrances represented in the exported plaza contexts remain accessible. The test cities retained some pre-existing park or crossing diagnostics; their counts are exported per city. This evaluation does not establish global urban-navigation performance or human preference ratings across arbitrary seeds.

Synthetic tests additionally exercise a residential square with a complete vendor pad and public table patch, an angled site, a narrow passage, deterministic allocation under contention, and consistency of the actual live activity overlay in the PDF and JSON. They validate metric fixture dimensions, occupied-use collision constraints, coverage budgets, both robot and pedestrian access and selected module/trace links. The existing civic and architectural tests continue to run.

## Reproducing the analysis

Use the same recorded seed and engine settings as the reference export. The supplied browser geometry is retained in the site-level replay to permit ID-for-ID comparison. PDFs labeled **Paired local replay** display the actual replay furniture and architectural plan, local reconstructed clearance and the surrounding original city context. They omit neighboring plaza furniture in both variants. They are evaluation sheets, distinct from the full-city application export.

```sh
node scripts/benchmark/benchmark-architectural-plazas.mjs "<reference>/plazas.json" "<output>/1220169039-browser-context-replay.json" activity
node scripts/replay/render-activity-replay-pdfs.mjs "<reference>/plazas.json" "<output>/1220169039-browser-context-replay.json" "<output>/1220169039-local-replay"
node scripts/benchmark/benchmark-activity-plazas.mjs "<output>" "<reference>/plazas.json" 42 100 300
node scripts/audit/audit-activity-plaza-pair.mjs "<output>/42"
```

The paired full-city benchmark also accepts `1220169039`, using its recorded 1000 × 750 m world and road settings. The review evaluation used the exact exported context for that scale to avoid re-generating a potentially different city and to keep the site comparison controlled. These scripts export actual measured data and module decisions; no plaza-specific placement rules are used.
