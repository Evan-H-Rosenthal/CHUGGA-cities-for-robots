# Export metadata

Seed: 2090244369

```json
{
  "schemaVersion": "chugga-plaza-dataset/3",
  "experiment": "Upstream Civic Centers / Activity Programming",
  "experimentVersion": "rooms-rails-bays-activity-v1",
  "sourceRevision": "ad6a5beb28c74504d0c0f19af0ba57c876bfeaeb",
  "sourceModified": true,
  "seed": "2090244369",
  "world": {
    "width": 1000,
    "height": 750
  },
  "amenityAllocation": {
    "preferences": {
      "social": 38,
      "cart": 10,
      "newsstand": 5,
      "kiosk": 3,
      "fountain": 1,
      "sculpture": 3
    },
    "goals": {
      "fountain": {
        "target": 1,
        "screenedSites": 13,
        "assigned": [
          17
        ],
        "installed": [
          17
        ],
        "shortfall": 0,
        "unfulfilledAssignments": []
      },
      "sculpture": {
        "target": 3,
        "screenedSites": 25,
        "assigned": [
          6,
          14,
          30
        ],
        "installed": [
          6,
          14,
          30
        ],
        "shortfall": 0,
        "unfulfilledAssignments": []
      },
      "kiosk": {
        "target": 3,
        "screenedSites": 24,
        "assigned": [
          119,
          135,
          113
        ],
        "installed": [
          113,
          119,
          135
        ],
        "shortfall": 0,
        "unfulfilledAssignments": []
      },
      "newsstand": {
        "target": 4,
        "screenedSites": 41,
        "assigned": [
          59,
          112,
          107,
          23
        ],
        "installed": [
          23,
          59,
          107,
          112
        ],
        "shortfall": 0,
        "unfulfilledAssignments": []
      },
      "cart": {
        "target": 9,
        "screenedSites": 56,
        "assigned": [
          125,
          3,
          147,
          75,
          25,
          16,
          148,
          83,
          26
        ],
        "installed": [
          3,
          16,
          25,
          26,
          75,
          83,
          125,
          147,
          148
        ],
        "shortfall": 0,
        "unfulfilledAssignments": []
      },
      "social": {
        "target": 32,
        "screenedSites": 85,
        "assigned": [
          30,
          33,
          112,
          14,
          17,
          6,
          90,
          23,
          113,
          32,
          135,
          1,
          119,
          25,
          144,
          83,
          4,
          59,
          107,
          75,
          98,
          61,
          147,
          16,
          125,
          10,
          42,
          26,
          76,
          105,
          60,
          148
        ],
        "installed": [
          1,
          4,
          6,
          10,
          11,
          14,
          16,
          17,
          19,
          23,
          25,
          26,
          30,
          31,
          32,
          33,
          42,
          59,
          60,
          61,
          75,
          76,
          77,
          79,
          83,
          90,
          93,
          98,
          105,
          107,
          112,
          113,
          119,
          125,
          130,
          133,
          135,
          144,
          147,
          148,
          152
        ],
        "shortfall": 0,
        "unfulfilledAssignments": []
      }
    }
  },
  "visualDiagnostics": {
    "version": "rooms-rails-bays-activity-overlay/1",
    "styles": {
      "room": {
        "fill": "#7352a2",
        "fillOpacity": 0.0784313725490196,
        "stroke": "#7146a4",
        "strokeWidth": 0.28,
        "dash": [
          1.1,
          0.7
        ]
      },
      "roomLabel": {
        "fill": "#442572",
        "stroke": "#f8f5eb",
        "strokeWidth": 0.22,
        "fontSize": 0.95,
        "fontFamily": "Helvetica, Arial, sans-serif"
      },
      "gathering": {
        "fill": "#5ca46e",
        "fillOpacity": 0.26666666666666666,
        "stroke": "#3d8950",
        "strokeWidth": 0.18
      },
      "sharedPath": {
        "stroke": "#277ac4",
        "strokeWidth": 0.32
      },
      "rail": {
        "stroke": "#c76e22",
        "strokeWidth": 0.4,
        "dash": [
          0.8,
          0.3
        ]
      },
      "installedBay": {
        "fill": "#26955c",
        "fillOpacity": 0.09411764705882353,
        "stroke": "#18874b",
        "strokeWidth": 0.24
      },
      "omittedBay": {
        "fill": "#fae5de",
        "stroke": "#b54739",
        "strokeWidth": 0.15,
        "radius": 0.48
      },
      "amenityPad": {
        "fill": "#d25a86",
        "fillOpacity": 0.18,
        "stroke": "#96385f",
        "strokeWidth": 0.32,
        "dash": [
          0.7,
          0.3
        ]
      },
      "socialPatch": {
        "fill": "#e6b442",
        "fillOpacity": 0.2,
        "stroke": "#94701f",
        "strokeWidth": 0.27
      },
      "supportingAmenity": {
        "fill": "#57b2b7",
        "fillOpacity": 0.2,
        "stroke": "#237f87",
        "strokeWidth": 0.25
      },
      "amenityApproach": {
        "fill": "#f8f5eb",
        "stroke": "#96385f",
        "strokeWidth": 0.23,
        "radius": 0.38
      },
      "amenityApproachArea": {
        "fill": "#d25a86",
        "fillOpacity": 0.07,
        "stroke": "#96385f",
        "strokeWidth": 0.18,
        "dash": [
          0.4,
          0.3
        ]
      }
    },
    "panel": "04 Rooms, shared paths, rails and bays",
    "coordinateUnits": "meters",
    "scope": "Live overlay primitives from all plazas visible in each page crop; the PDF clips these to the crop.",
    "validation": {
      "ordinaryPlazas": 85,
      "civicPlazas": 1,
      "skippedPlazas": 0,
      "rooms": 128,
      "rails": 277,
      "installedBays": 210,
      "omittedBays": 168,
      "sharedPaths": 775,
      "activityPads": 20,
      "socialPatches": 45,
      "supportingAttachments": 85,
      "approachTargets": 16
    }
  },
  "effectiveEngineSettings": {
    "width": 1000,
    "height": 750,
    "smooth": false,
    "radials": 1,
    "grids": 0,
    "mainSpacing": 400,
    "majorSpacing": 120,
    "minorSpacing": 32,
    "mainTest": 200,
    "majorTest": 40,
    "minorTest": 23,
    "mainLookahead": 500,
    "majorLookahead": 200,
    "minorLookahead": 40,
    "simplifyTolerance": 0.5,
    "step": 1,
    "seedTries": 300,
    "joinangle": 0.1,
    "collideEarly": 0,
    "water": true,
    "coastNoiseSize": 30,
    "coastNoiseAngle": 20,
    "riverNoiseSize": 30,
    "riverNoiseAngle": 20,
    "riverSize": 30,
    "riverBankSize": 10,
    "bigParks": 2,
    "smallParks": 0,
    "clusterParks": false,
    "parkNoiseSize": 20,
    "parkNoiseAngle": 90,
    "minArea": 50,
    "shrinkSpacing": 4,
    "chanceNoDivide": 0.05,
    "vacantLots": 0
  },
  "stageInputs": [
    {
      "stage": 1,
      "seed": "2090244369",
      "settings": {
        "width": 1000,
        "height": 750,
        "smooth": false,
        "radials": 1,
        "grids": 0,
        "mainSpacing": 400,
        "majorSpacing": 120,
        "minorSpacing": 32,
        "mainTest": 200,
        "majorTest": 40,
        "minorTest": 23,
        "mainLookahead": 500,
        "majorLookahead": 200,
        "minorLookahead": 40,
        "simplifyTolerance": 0.5,
        "step": 1,
        "seedTries": 300,
        "joinangle": 0.1,
        "collideEarly": 0,
        "water": true,
        "coastNoiseSize": 30,
        "coastNoiseAngle": 20,
        "riverNoiseSize": 30,
        "riverNoiseAngle": 20,
        "riverSize": 30,
        "riverBankSize": 10,
        "bigParks": 2,
        "smallParks": 0,
        "clusterParks": false,
        "parkNoiseSize": 20,
        "parkNoiseAngle": 90,
        "minArea": 50,
        "shrinkSpacing": 4,
        "chanceNoDivide": 0.05,
        "vacantLots": 0
      },
      "streetSettings": {
        "localParking": 0.45,
        "avenueParking": 0.22,
        "turningFrequency": 0.65
      },
      "robot": {
        "width": 0.569,
        "length": 0.678,
        "margin": 0.15
      },
      "designedPlazas": true,
      "composedPlazas": true,
      "upstreamCivic": true,
      "architecturalPlazas": true,
      "activityPlazas": true,
      "amenitySettings": {
        "social": 38,
        "cart": 10,
        "newsstand": 5,
        "kiosk": 3,
        "fountain": 1,
        "sculpture": 3
      }
    },
    {
      "stage": 2,
      "seed": "2090244369",
      "settings": {
        "width": 1000,
        "height": 750,
        "smooth": false,
        "radials": 1,
        "grids": 0,
        "mainSpacing": 400,
        "majorSpacing": 120,
        "minorSpacing": 32,
        "mainTest": 200,
        "majorTest": 40,
        "minorTest": 23,
        "mainLookahead": 500,
        "majorLookahead": 200,
        "minorLookahead": 40,
        "simplifyTolerance": 0.5,
        "step": 1,
        "seedTries": 300,
        "joinangle": 0.1,
        "collideEarly": 0,
        "water": true,
        "coastNoiseSize": 30,
        "coastNoiseAngle": 20,
        "riverNoiseSize": 30,
        "riverNoiseAngle": 20,
        "riverSize": 30,
        "riverBankSize": 10,
        "bigParks": 2,
        "smallParks": 0,
        "clusterParks": false,
        "parkNoiseSize": 20,
        "parkNoiseAngle": 90,
        "minArea": 50,
        "shrinkSpacing": 4,
        "chanceNoDivide": 0.05,
        "vacantLots": 0
      },
      "streetSettings": {
        "localParking": 0.45,
        "avenueParking": 0.22,
        "turningFrequency": 0.65
      },
      "robot": {
        "width": 0.569,
        "length": 0.678,
        "margin": 0.15
      },
      "designedPlazas": true,
      "composedPlazas": true,
      "upstreamCivic": true,
      "architecturalPlazas": true,
      "activityPlazas": true,
      "amenitySettings": {
        "social": 38,
        "cart": 10,
        "newsstand": 5,
        "kiosk": 3,
        "fountain": 1,
        "sculpture": 3
      }
    },
    {
      "stage": 3,
      "seed": "2090244369",
      "settings": {
        "width": 1000,
        "height": 750,
        "smooth": false,
        "radials": 1,
        "grids": 0,
        "mainSpacing": 400,
        "majorSpacing": 120,
        "minorSpacing": 32,
        "mainTest": 200,
        "majorTest": 40,
        "minorTest": 23,
        "mainLookahead": 500,
        "majorLookahead": 200,
        "minorLookahead": 40,
        "simplifyTolerance": 0.5,
        "step": 1,
        "seedTries": 300,
        "joinangle": 0.1,
        "collideEarly": 0,
        "water": true,
        "coastNoiseSize": 30,
        "coastNoiseAngle": 20,
        "riverNoiseSize": 30,
        "riverNoiseAngle": 20,
        "riverSize": 30,
        "riverBankSize": 10,
        "bigParks": 2,
        "smallParks": 0,
        "clusterParks": false,
        "parkNoiseSize": 20,
        "parkNoiseAngle": 90,
        "minArea": 50,
        "shrinkSpacing": 4,
        "chanceNoDivide": 0.05,
        "vacantLots": 0
      },
      "streetSettings": {
        "localParking": 0.45,
        "avenueParking": 0.22,
        "turningFrequency": 0.65
      },
      "robot": {
        "width": 0.569,
        "length": 0.678,
        "margin": 0.15
      },
      "designedPlazas": true,
      "composedPlazas": true,
      "upstreamCivic": true,
      "architecturalPlazas": true,
      "activityPlazas": true,
      "amenitySettings": {
        "social": 38,
        "cart": 10,
        "newsstand": 5,
        "kiosk": 3,
        "fountain": 1,
        "sculpture": 3
      }
    },
    {
      "stage": 4,
      "seed": "2090244369",
      "settings": {
        "width": 1000,
        "height": 750,
        "smooth": false,
        "radials": 1,
        "grids": 0,
        "mainSpacing": 400,
        "majorSpacing": 120,
        "minorSpacing": 32,
        "mainTest": 200,
        "majorTest": 40,
        "minorTest": 23,
        "mainLookahead": 500,
        "majorLookahead": 200,
        "minorLookahead": 40,
        "simplifyTolerance": 0.5,
        "step": 1,
        "seedTries": 300,
        "joinangle": 0.1,
        "collideEarly": 0,
        "water": true,
        "coastNoiseSize": 30,
        "coastNoiseAngle": 20,
        "riverNoiseSize": 30,
        "riverNoiseAngle": 20,
        "riverSize": 30,
        "riverBankSize": 10,
        "bigParks": 2,
        "smallParks": 0,
        "clusterParks": false,
        "parkNoiseSize": 20,
        "parkNoiseAngle": 90,
        "minArea": 50,
        "shrinkSpacing": 4,
        "chanceNoDivide": 0.05,
        "vacantLots": 0
      },
      "streetSettings": {
        "localParking": 0.45,
        "avenueParking": 0.22,
        "turningFrequency": 0.65
      },
      "robot": {
        "width": 0.569,
        "length": 0.678,
        "margin": 0.15
      },
      "designedPlazas": true,
      "composedPlazas": true,
      "upstreamCivic": true,
      "architecturalPlazas": true,
      "activityPlazas": true,
      "amenitySettings": {
        "social": 38,
        "cart": 10,
        "newsstand": 5,
        "kiosk": 3,
        "fountain": 1,
        "sculpture": 3
      }
    },
    {
      "stage": 5,
      "seed": "2090244369",
      "settings": {
        "width": 1000,
        "height": 750,
        "smooth": false,
        "radials": 1,
        "grids": 0,
        "mainSpacing": 400,
        "majorSpacing": 120,
        "minorSpacing": 32,
        "mainTest": 200,
        "majorTest": 40,
        "minorTest": 23,
        "mainLookahead": 500,
        "majorLookahead": 200,
        "minorLookahead": 40,
        "simplifyTolerance": 0.5,
        "step": 1,
        "seedTries": 300,
        "joinangle": 0.1,
        "collideEarly": 0,
        "water": true,
        "coastNoiseSize": 30,
        "coastNoiseAngle": 20,
        "riverNoiseSize": 30,
        "riverNoiseAngle": 20,
        "riverSize": 30,
        "riverBankSize": 10,
        "bigParks": 2,
        "smallParks": 0,
        "clusterParks": false,
        "parkNoiseSize": 20,
        "parkNoiseAngle": 90,
        "minArea": 50,
        "shrinkSpacing": 4,
        "chanceNoDivide": 0.05,
        "vacantLots": 0
      },
      "streetSettings": {
        "localParking": 0.45,
        "avenueParking": 0.22,
        "turningFrequency": 0.65
      },
      "robot": {
        "width": 0.569,
        "length": 0.678,
        "margin": 0.15
      },
      "designedPlazas": true,
      "composedPlazas": true,
      "upstreamCivic": true,
      "architecturalPlazas": true,
      "activityPlazas": true,
      "amenitySettings": {
        "social": 38,
        "cart": 10,
        "newsstand": 5,
        "kiosk": 3,
        "fountain": 1,
        "sculpture": 3
      }
    },
    {
      "stage": 6,
      "seed": "2090244369",
      "settings": {
        "width": 1000,
        "height": 750,
        "smooth": false,
        "radials": 1,
        "grids": 0,
        "mainSpacing": 400,
        "majorSpacing": 120,
        "minorSpacing": 32,
        "mainTest": 200,
        "majorTest": 40,
        "minorTest": 23,
        "mainLookahead": 500,
        "majorLookahead": 200,
        "minorLookahead": 40,
        "simplifyTolerance": 0.5,
        "step": 1,
        "seedTries": 300,
        "joinangle": 0.1,
        "collideEarly": 0,
        "water": true,
        "coastNoiseSize": 30,
        "coastNoiseAngle": 20,
        "riverNoiseSize": 30,
        "riverNoiseAngle": 20,
        "riverSize": 30,
        "riverBankSize": 10,
        "bigParks": 2,
        "smallParks": 0,
        "clusterParks": false,
        "parkNoiseSize": 20,
        "parkNoiseAngle": 90,
        "minArea": 50,
        "shrinkSpacing": 4,
        "chanceNoDivide": 0.05,
        "vacantLots": 0
      },
      "streetSettings": {
        "localParking": 0.45,
        "avenueParking": 0.22,
        "turningFrequency": 0.65
      },
      "robot": {
        "width": 0.569,
        "length": 0.678,
        "margin": 0.15
      },
      "designedPlazas": true,
      "composedPlazas": true,
      "upstreamCivic": true,
      "architecturalPlazas": true,
      "activityPlazas": true,
      "amenitySettings": {
        "social": 38,
        "cart": 10,
        "newsstand": 5,
        "kiosk": 3,
        "fountain": 1,
        "sculpture": 3
      }
    }
  ],
  "robot": {
    "width": 0.569,
    "length": 0.678,
    "margin": 0.15,
    "requiredClearanceMeters": 1.1851242850583188
  },
  "coordinates": {
    "units": "meters",
    "areaUnits": "square meters",
    "origin": [
      0,
      0
    ],
    "x": "right on map",
    "y": "down on map",
    "orientation": "bearingRadians measured clockwise from positive x in this map coordinate system",
    "geometry": "GeoJSON in local planar metric coordinates; rings include holes. Local context geometries marked clippedToContext are clipped to the crop rectangle."
  },
  "interpretation": {
    "actual": "Generated physical boundaries, surfaces, fixtures, doors, roads and crossings.",
    "derived": "Planner zones, axes, module envelopes, reservations and robot-center clearance are derived geometry, not physical obstacles. Robot clearance footprints are occupied-use footprints buffered by the configured final robot radius.",
    "unavailable": [
      "No surveyed geographic coordinates or elevations.",
      "No numerical per-fixture score exists for boolean placement checks.",
      "Pre-candidate geometric filters are aggregated where no candidate record was constructed."
    ]
  },
  "diagnosticStorage": "origin-private-file"
}
```

# CHUGGA — plaza generation and export methodology

This document describes the Upstream Civic Centers checkpoint, including the current composed, ordinary focal and circular civic plaza planners. The metadata at the beginning of each export identifies the actual seed, generated world extent, settings at each successful checkpoint, source revision, robot configuration and export schema version.

## Generation order

1. The upstream tensor engine creates terrain and radial fields, primary roads, water and park reservations. Street centerlines are completed and reconciled, then metric lane configurations determine carriageway widths and buildable blocks.
2. The original building subdivision is fitted to the metric blocks and the habitable-footprint pass consolidates or removes unusable fragments. Entrances and building uses are computed; candidate open spaces facing entrances become plazas, and other candidates become fenced greenspace. The ground checkpoint resolves pedestrian surfaces, park paths, sidewalks, crossings and bridge connections. This is the empty contact-sheet panel.
3. Street furniture (including bus stops) is placed first. Its occupied footprints, bypasses and curb lanes become keepouts for plaza furnishing.
4. The composed plaza planner processes each actual plaza in its existing generation order. The circular civic branch uses its own ring grammar. The final geometry masks occupied furniture footprints from pedestrian surfaces.
5. The clearance stage calculates robot-center components from the remaining traversable geometry by erosion with the radius `hypot(width,length)/2 + margin`.

Sources: `src/city/linear-generation.worker.js`, `src/city/semantics/index.js`, `buildings.js`, `plazas.js`, `furniture.js`, `clearance.js` (the last five files are in `src/city/semantics/`).

## Ordinary composition

- `plaza-architecture.js` identifies continuous frontage runs and derives an axis from the weighted longest straight frontage. `plaza-design.js` measures area, average depth (4A/P), enclosure, frontage, aspect, usage and entrance uses, then selects an archetype by seeded weights. Circulation anchors are connected through walkable ground eroded by 0.8 m using direct segments or a 1 m lattice search. Corridors are buffered by 0.8 m. The initial gathering zone is a disk clipped to the plaza, with nominal area share 32% for public squares and offices, 12% for thoroughfares and 22% otherwise, capped at 13 m radius, excluding corridors.
- `plaza-modules.js` selects a consistent seeded palette, generates rows, seating islands, dining terraces, amenity stations, framing arrangements and occasional landmarks from frontage and interior frames, then produces archetype-specific module programs. Libraries test at most nine ranked choices per variant and keep up to two valid choices (four for circular tree rows); a library stops after at least ten accepted candidates. Four program alternatives are evaluated with deterministic variation of candidate ordering. Candidate ranks, alignment and suitability are recorded as the actual heuristics emitted by the module grammar.
- `composed-plaza-furniture.js` rejects centers outside the plaza, physical or occupied/service envelopes outside available walking ground, overlap with circulation/open space, entrance or crossing keepouts, existing fixtures and conflicting module boundaries. Complete module coverage is capped at 15% physical area and 22% occupied-use area, including the existing covered area. Each feasible installation must retain the connected components of pedestrian clearance (0.75 m radius) and the planner's default robot radius. The final clearance stage can use different user-configured robot dimensions; the diagnostic panel shows that final result.
- The ordinary composition score is 100 times (0.32 functional + 0.12 architectural alignment + 0.12 coherence + 0.18 clamped open-space ratio / 0.78 + 0.16 clamped clearance ratio / 0.86 + 0.10 completeness). Functional suitability combines archetype program coverage (65%) and average site/type suitability (35%). A valid landmark composition is preferred when the seeded landmark option is active. See `scoreComposition` and `functionalProgram` for the exact conditional terms.
- `ordinary-plaza-refinement.js` first installs bounded street-mouth bollard rows, then attempts the selected base modules. It checks residual pockets for one focal use in public squares or residential courtyards; existing density and features can disqualify the pass. It subtracts actual keepouts, circulation and module boundaries, samples inset interior frames at 3.5, 2.5, 1.65 and 0.95 m and ranks them by depth, pocket area and proximity to the hub. Public squares use seeded choices for landmarks (23%), kiosks (next 35%) or gardens where a broad pocket exists; otherwise the garden variants are tested. Courtyards try tree-and-seating arrangements. The whole feature must fit and preserve contiguous gathering ground. It reserves a gathering pocket before fitting smaller activity-bay modules. The same coverage and clearance constraints apply.

## Circular civic composition

`civic-plaza-furniture.js` reserves inner/outer promenades, radial links between gates and landings, and identifies angular sectors. It evaluates three complete compositions with preferred tree intervals 5.2, 5.8 and 6.4 m and distinct angular phases. Tree station counts are derived from circumference. Eligible consecutive stations form rows, other sectors admit activity modules, and a sector is reserved for gathering. Each composition uses the same shared module validator. The civic score is 100 times (0.25 regularity + 0.23 sector activity + 0.12 variety + 0.18 activation + 0.08 open space + 0.10 kiosk suitability + 0.04 circulation). Sector, station, target, coverage and alternative scores are directly recorded.

## Diagnostic records and limitations

- Candidate IDs are local to a plaza. Ordered events and candidate records have a shared sequence; a validated candidate may still be rejected during assembly, or belong to an unselected alternative. Final-module events link accepted candidates to actual fixture IDs and module IDs. The final selection reports counts, coverage, program and component scores. Repeated rejections are also aggregated by stage and reason.
- The initial heuristic candidate libraries generate more proposals than they validate; generated counts and individual evaluated positions are recorded. Pre-candidate geometric filters are aggregated where no placement was constructed. The trace is not a coordinate-by-coordinate record of every polygon operation or lattice search. Ordinary plazas have program alternatives and coverage budgets, not per-kind furniture quotas or a numeric placement score for every position. These nonexistent values are unavailable, not zero.
- Physical geometry is the measured footprint; occupied-use geometry can include occupied chairs, bicycles and kiosk queues. Reservation geometry additionally includes service access and fitting margins. Robot-clearance footprint in the spatial export is derived from occupied-use geometry buffered by the final configured robot radius. It is not the physical fixture, nor the same as a planner reservation. The diagnostic panel shows final robot-center components, planned corridors, zones, axes, module envelopes and keepouts over the actual context.
- Plaza IDs are the deterministic numeric generator IDs prefixed with `plaza-`, stable for the same seed/settings/source version. They are not persistent across changes to the generated city. All coordinates are planar meters with x increasing right and y increasing down. Context surfaces, road segments and clearance components are clipped to a metric crop, while the plaza boundary and adjacent building/furniture geometry retain original coordinates.
- The diagnostic trace is stored as a single current JSON file in browser origin-private storage when available, replacing the previous generation. Export copies that snapshot alongside the spatial JSON, PDF and this document. The browser requires a completed and current furniture/clearance checkpoint.

Additional technical detail: `docs/plaza-furniture-algorithm.md`. Export implementation: `src/city/plaza-dataset.js`, `plaza-contact-sheets.js`, `plaza-trace.js` (in `src/city/semantics/`), and the linear generation worker.

## Rooms, rails and bays experiment (schema 2)

This selectable iteration adapts the two independent December 21 reviews. The previous ordinary composition and the dedicated circular civic planner remain selectable. The new branch derives its functional archetype from building/use and entrance-use weights plus public frontage; area and shape are classified separately.

- **Rooms and morphology:** `src/city/semantics/plaza-rooms.js` uses actual frontage-aligned polygon cuts at cross-section changes. It ranks cuts by reduction of convex-hull deficit, retains angled edges and holes, and limits additional splitting to six regions while retaining any pre-existing separate components. Parts below 14 m² or effective width under 3 m are passages; widths under 6 m, 14 m, and wider are pockets, courts, and squares. Effective width is the smaller of the local short span and 1.25 × area / long span. This is a bounded geometric approximation of rooms, not a straight skeleton or exact largest-inscribed-rectangle solver. Morphology is reported independently as compact, tapered, linear, bent, branching or perforated.
- **Fixed infrastructure:** `architectural-plaza-planner.js` validates complete bounded-mouth bollard groups first and includes their actual occupied geometry, coverage and pedestrian/robot-clearance state in every alternative. It also checks that already accessible door and portal centers remain in the clearance components after each module. Existing street-fixture and entrance/crossing keepouts are unchanged.
- **Shared routes:** `plaza-shared-routes.js` derives a continuous 1.8 m nominal corridor around a network of room-aligned spines and existing sidewalk centerlines. Three alternatives choose different transverse spine locations. Each access connects to the existing network through the nearest feasible projected segment; aligned one-turn connections are favored when their detour is modest. The original 1 m lattice routing and a continuous polygon-boundary path are fallbacks. Network length is noded/unioned to avoid counting coincident segments twice. The actual pedestrian-center domain uses the original validated 0.75 m clearance radius, so existing narrow connections need not be 1.8 m wide. Where the approximation cannot trace a terminal, a localized 1.8 m access reservation is recorded; actual component and terminal retention remain mandatory.
- **Named voids and anchors:** courts and squares derive gathering areas from the interior offsets of actual room polygons. Gathering target shares start at 19% and 27%. A seeded rare landmark option is tested in the third alternative where the main room supports a complete fountain/sculpture ensemble from the existing landmark module library, with related facing seating or coordinated planters. The anchor's occupied envelope and halo inform the routes and void. Named voids remain traversable and are protected from occupied furniture.
- **Rails and bays:** true facade or street frontage runs furnish local rooms without projecting them into a rectangular template. Rails are split into room-local intervals and sampled against the remaining ground after corridors, voids, aprons and installed reservations. Repeated shade bays pair a tree well and bench at a 5.2 m pitch. Wall alcoves pair a bench and planter at 4.35 m pitch; smaller coherent wall benches use 2.8 m. A serving-use facade can offer existing table/chair modules at 3.5 m pitch, and suitable street rails may offer trees at 4.8 m. Door interruptions retain the rail's phase where possible; a remaining interval may support a centered bay. Every module is atomic and uses the same physical, occupied-use and clearance validator.
- **Selection:** the three alternatives retain their actual installed modules and are evaluated with 25% functional adequacy (bench/seat length against area/30, canopy area against 18% of court/square area), 20% architectural order (actual fixture axis and position relative to planned sites and occupied bay ratio), 20% activated regions and edge coverage, 15% relationships/coherence (wall-backed or grouped seats and complete arrangements), 10% room activation/balance, and 10% named void size and compactness. The total is multiplied by 0.9 + 0.1 × shared-route coverage. These are provisional comparison measures; the seat-relationship term is an approximation, not a view-ray or human-preference measurement. A plan with no furniture cannot receive functional or ordering credit. Pure passages are marked as not applicable for furnishing targets. The selected plan is installed directly without a second, conflicting infrastructure pass.
- **Export:** the new schema includes room polygons and local frames, nominal widths, function and morphology, shared paths and fallback areas, named voids, rail intervals, pitch/phase, installed or omitted bay decisions, final fixture/module links and component scores. The live Rooms, shared paths, rails and bays overlay and the exported diagnostic PDF show these fields. Earlier checkpoints continue to use their original planner and schema.

The first iteration does not include a general mirrored-pair optimizer, an exact turn-cost/reuse A-star solver, a surveyed ground-floor serving-door classification, visibility or sunlight simulation, or preference calibration. Its architecture uses bounded deterministic alternatives and repeated motifs, retaining the existing furniture geometry instead of introducing new asset types.


### Verified live-overlay export

Schema 2 exports now include a fourth, dedicated Rooms, shared paths, rails and bays panel alongside the empty, furnished, and general clearance/keepout panels. The fourth panel uses the same ordered primitives, room labels, colors, opacity, line widths, metric dash patterns, and omitted-bay markers as the interactive toggle. The page keeps the same metric crop and panel scale as the first three panels. Neighboring architectural annotations visible in the crop are included. Civic or skipped plazas can have no local ordinary-room overlay, and nearby annotations remain visible if present.

The spatial JSON includes `metadata.visualDiagnostics.version` (currently `rooms-rails-bays-overlay/1`), the style dictionary, and verified plan counts. Each page has `visualDiagnostics.primitives`, the exact metric primitives drawn in its fourth panel, including stable plaza/room/rail/bay identifiers. The generation diagnostics JSON includes the same version, per-plaza canonical architectural plan, selected composition, and its own live-overlay primitives. Canonical architecture remains in `design.architectural` in the spatial JSON.

The export checks that each ordinary plaza's furniture-stage and final clearance-stage plans agree, the selected trace alternative matches the rendered plan, and every installed bay links to actual committed modules and fixture IDs. A mismatched or missing plan/trace stops the export with an explicit error. Earlier schema-1 checkpoints retain three-panel contact sheets.

## Activity Programming checkpoint (schema 3)

`rooms-rails-bays-activity-v1` retains the original room decomposition, shared routes, named gathering areas, frontage rail grammar, mandatory barriers, palette, circular civic planner and metric constraints. Its ordinary-plaza planning adds these stages and records:

- `plaza-activity-program.js` screens ordinary sites by area, buffered interior and (for vendors) usable street frontage. The allocator ranks sites by size, nearby building-use mix, street exposure, a seeded tie term, and a soft 60 m distribution preference. Fountain, sculpture and vendor requests are mutually exclusive within a site; public seating can coexist. Percentages in `plaza-activity-settings.js` and the Step 5 interface are citywide soft goals. Screening is a preliminary capacity heuristic; actual fit is proved by the normal geometry validators. The allocator records screened counts, assignments, installations and unfulfilled assignments. Three local alternatives retry different complete arrangements; a failed allocation remains an explicit shortfall.
- Each room receives a common program for all three alternatives. Passage rooms reserve circulation; other rooms may support relaxation, public social seating, commercial dining, civic gathering or a destination. A commercial or mixed-use frontage is helpful for the original dining rail but is unnecessary for public tables. Program targets are modest seated capacity, shading where appropriate, and a group of one to three table sets where social seating is requested. A named clear gathering core is reserved as before.
- Dedicated vendor pads are tried along actual street runs near portals, with service facing outward toward the street. The catalogue includes 1.8 × 1.0 m food carts, 2.4 × 1.5 m newsstands and 3.0 × 2.1 m kiosks. Each has a proportional service strip (1.2/1.4/1.5 m), queue depth (0.9/1.1/1.4 m), occupied-use envelope and fitting margin. A service-side search region covers the front and queue flanks; its intersection with both clearance domains linked to a common nearby portal supplies an interior approach target. The chosen region and point are exported, the point is protected during subsequent placement, and it is linked to the shared network where possible. It is an approach target for analysis; robot pickup behavior is outside the model. Fountains and sculptures use the existing atomic related-seating or planter ensemble grammar, attempted in all three alternatives at the allocated site. A pad's halo is derived from its whole module envelope and is considered by the shared routing and rail fitting stages.
- Public seating patches use actual room axes and residual polygons. They propose coherent two- and three-table arrangements, with smaller complete variants if a larger cluster fails. The 1.72 × 0.70 m two-seat bistro asset has explicit table/chair shapes and an occupied-use envelope; the existing four-seat asset retains its full dimensions. The first and third alternatives offer patches after repeated rails; the second places the whole patch before rail intervals are filled. Required corridors, named gathering cores, door aprons and previously installed reservations remain protected. No random pose jitter is added.
- The supporting amenity pass targets bins near seating or vendors, bicycle racks near portals and lights near gathering areas where an adjacent fixture is absent. Each attachment is checked with existing spacing, access and occupied-bike geometry constraints. It cannot compensate for missing primary programs. The full physical-area and occupied-use limits remain 15% and 22%, respectively. The 0.75 m pedestrian center radius and configured robot circumradius plus safety buffer are both tested for ordinary plazas in Step 5. Circular civic validation is unchanged.
- Activity-oriented scoring (`scoreActivityPlan`) uses the installed seat capacity, unioned canopy coverage, installed tables and requested destinations, presence of useful supporting amenities, actual fixture alignment, existing module-coherence metric, named open-space quality and retained shared-route coverage. In each furnishable room, seating and shade saturate at modest targets; a social-table target receives four times the weight of shade and assigned amenities receive five times its weight. Room fulfilment contributes 62% of the selected score, alignment 12%, coherence 10%, open space 10% and shared-route coverage 6%. All candidate geometry and navigation checks remain mandatory. The complete winning layout is installed without a separate post-selection furnishing pass.
- Schema 3 adds the city goal report to dataset metadata and the trace header. Each ordinary `design.architectural.activity` includes room programs, selected pads, patches, supporting amenity envelopes, final module/item IDs and explicit unfulfilled requests. All alternatives record their activities, candidate attempts, rejection reasons and actual score components. `assetVariant` distinguishes bistro, four-seat, cart, newsstand and kiosk fixtures while retaining compatible `kind` values. `activityKind` identifies assigned installed amenities. The same live overlay primitives generate panel 04 of the PDF and the visual-diagnostics JSON (`rooms-rails-bays-activity-overlay/1`): pink pads, ochre patches, teal supporting amenities, pink approach targets and activity-labeled rooms. The export validates the selected activity plan and installed feature links.

The implementation uses a bounded descriptive room program and module search. It does not model actual visitor demand, queues changing over time, surveyed commercial ground-floor tenants, or human preference ratings. Goal assignment is based on screening and a local three-alternative search, with infeasible requests reported instead of relaxing any navigation constraint.
