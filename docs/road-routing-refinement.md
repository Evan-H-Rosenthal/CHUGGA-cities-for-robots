# Routing continuity in Road Network Refinement

The checkpoint still uses its existing centerline and residual-fragment repair. This update changes how the resulting intersections are organized and how traffic lanes attach to them.

## Cause and repair

Previously, a short stop-line setback and an uncovered lane sample shared a single usability flag. Either condition could clear both lane arrays, even when the lane continued outside the intersection mask. The planner now searches the available length of each real approach for actual exposed lane geometry. The search is bounded by the next approach or the route endpoint and preserves lane direction and lane-section identity. Paint and signal mounting still require sufficient room. Movement curves are independently tested against pavement, medians and parking. A short approach can therefore be routable even when no stop line fits.

## Compound intersections

A pair can share one controller when its width-based envelopes overlap and a single short, direct centerline connector links the nodes. The process consumes the two internal approaches and retains the external approaches at their original road stations. The combined envelope masks lane paint, medians and parking around the connector. Crossings are considered only on external arms and roadside poles must sit outside the compound envelope. Parallel connectors and indirect connections stay separate to preserve possible traffic islands. This pass makes no changes to the road centerlines or parcel boundaries.

Junction movement classification still uses relative approach bearings and existing turn permissions. Candidate paths are geometrically feasible under the current centerline test. Timing, swept-vehicle envelopes and conflict-free signal phases remain future work.

## Export and regression

Road export diagnostics distinguish lane-less junctions from junctions without a geometrically valid movement, and include the empty approaches with their reasons, valid movement counts and directed lane-graph metrics. Graph nodes represent exposed lane centerline pieces. Edges represent matching section continuations or valid intersection movements. Strongly connected components measure mutual reachability under that directed model.

```sh
node scripts/replay/replay-road-routing.mjs Workspace/RoadRoutingEvaluation
```

The replay compares all six recent stage-two exports on their exact saved roads and lane cross-sections, and reconstructs the traffic layout, masks and provisional crossings. This isolates routing and junction organization from city regeneration. It does not replay the furniture or physical signal-pole planner. Each seed's diagnostic JSON records the source export and maps the two cited reference junctions back to the resulting controller by coordinates. The SVG traces the compound envelopes over the street network. A small outward-angle difference is still counted in the legacy bearing-pair metric even when the roads are distinct, as can happen at two external portals of a compound junction.

| Seed | Empty approaches | Lane-less junctions | No valid movement | Valid movements | Largest directed component | Valid movements at cited pair |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 152630715 | 436 → 34 | 28 → 0 | 60 → 0 | 1955 → 3583 | 305 → 1916 | 11 |
| 1788529936 | 424 → 58 | 40 → 3 | 76 → 6 | 1509 → 2917 | 77 → 1617 | 11 |
| 2373505765 | 265 → 20 | 22 → 0 | 36 → 2 | 1238 → 2199 | 50 → 1260 | 14 |
| 2765743710 | 326 → 26 | 16 → 0 | 48 → 1 | 1333 → 2560 | 213 → 1253 | 19 |
| 2966184137 | 398 → 26 | 8 → 1 | 48 → 1 | 1310 → 2884 | 34 → 1477 | 14 |
| 681448586 | 392 → 34 | 39 → 0 | 73 → 2 | 1794 → 3082 | 146 → 1564 | 4 |
