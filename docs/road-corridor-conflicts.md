# Road Corridor Conflicts

Select the checkpoint below Road Surface Integrity and complete stage two. Use Road diagnostics for remaining red pavement patches and amber spacing flags. Export Roads includes a local SVG atlas and the before/after reports under roadRefinement.corridors in both JSON files. Measurements use metres along each directed source polyline and square metres for polygons. Original seeded profile IDs survive reindexing. A clearance polygon measures a gap between competing sidewalk reservations and contributes zero pavement overlap area.

## Detection before repair

The deterministic fixtures in test/corridor-conflicts.test.js exercise a parallel dip, asymmetric overlap with no centerline crossing, an island bounded by two branches, a real intersection, explicit sharing and merging, a self-fold, and a closed serialization seam. The detector ran separately against the saved Surface files before adding automatic edits.

The spatial index contains individual clipped swept shapes before the union. All classes participate. Ordinary openings follow the existing core and bounded contiguous pavement intersections. Compound nodes use their explicit envelopes and their own connectors. Exemptions are pair-specific and local. The optional shared/merge records accept a kind, two road IDs and an explicit GeoJSON polygon. The generator does not infer a merge from a near miss.

Nearby portions with absolute tangent dot product at least .955 are checked for the two 2.25 m sidewalk reservations. The clearance geometry is the intersection of the two reserves outside carriageways. Self checks use nonadjacent swept sections and exclude continuation around the serialization seam. Footprints under .005 square metres are below the reporting threshold. Each record contains kind, two IDs, station intervals in route order, metric polygon, area and a label point. These are patches, not counts of distinct road pairs. A flagged area still needs interpretation, especially where the dry-road graph stops at water.

## Local decisions

The pass runs after existing road refinement and before the parcel graph, pockets, final pavement and markings. It reuses the original profiles. Candidate edits include a smooth local shift away from the opposing street, carrying eligible lower-priority terminating side streets to their moved junction, moving a terminal along its original receiver, a more perpendicular entry, creating an actual T from an embedded endpoint, and removing an access-free two-ended minor detour that serves the same receiver. The latter checks for a short alternative and insufficient usable residual land. Protected rings, waterways and higher-order alignments constrain edits. Road masks and lane widths retain their previous construction. Difficult self-folds remain diagnostic only. A second independent pass measures the new pavement and the normal city pipeline rebuilds the dependent geometry.

## Reproduction

    node --test test/corridor-conflicts.test.js
    node scripts/audit/scan-corridors.mjs Workspace/Surface Workspace/CorridorOriginal
    node scripts/benchmark/benchmark-road-refinement.mjs Workspace/CorridorVerified --corridors 540810844 1622297815 2378081591 2830733702 2869955579
    node scripts/audit/scan-corridors.mjs Workspace/CorridorVerified Workspace/CorridorViews

The first scan reads the saved road exports directly. The benchmark regenerates Stage 2 using saved settings and seed. The last scan generates an SVG per remaining patch plus the before/after atlas. Counts below compare the two passes on the same regenerated input. The saved-file scan differed by one additional overlap on 2378081591. Counts include self-overlap in the pavement column.

| Seed | Pavement before → after | Clearance before → after | Overlap m² before → after |
| --- | ---: | ---: | ---: |
| 540810844 | 37 → 35 | 5 → 5 | 892.03 → 650.61 |
| 1622297815 | 25 → 25 | 18 → 18 | 582.82 → 582.82 |
| 2378081591 | 29 → 29 | 25 → 25 | 1027.22 → 1027.22 |
| 2830733702 | 20 → 20 | 26 → 26 | 469.39 → 469.39 |
| 2869955579 | 17 → 17 | 17 → 12 | 324.31 → 324.31 |

The largest repaired pair was major:1 and oneway:30 on 540810844. The roundabout was held fixed. Two side streets followed the displaced receiving street. Three terminal slides were also recorded across the five cities. Other edit types were exercised on synthetic streets. Remaining conflicts are intentionally exported, including protected alignments, two self-overlap candidates and narrow gaps where the pass could not find enough free land. These reports measure physical corridors. They do not certify vehicle routing or intersection safety.
