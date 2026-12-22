# CHUGGA: Configurable Hierarchical Urban Geometry Generation Application

An actively developed procedural environment generator for autonomous sidewalk delivery robot simulation. The goal is to rapidly create varied, believable, metrically consistent urban environments with streets, pedestrian surfaces, destinations and navigation obstacles. The current application focuses on deterministic 2D geometry and robot clearance. Editable 3D simulation environments and integration with robotics simulators are future development goals.

The city generator builds on [ProbableTrain's MapGenerator](https://github.com/ProbableTrain/MapGenerator), with extensions for metric street networks, building entrances and uses, parks, plazas, semantic pedestrian surfaces, furniture, transit stops and robot clearance. The React interface supports incremental generation, map overlays and structured geometry export.

## Run locally

Use Node.js and npm.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. The latest checkpoint, **Upstream Civic Centers · Landscape Composition**, is selected by default. Enter a seed and generate each stage in order. The dedicated Step 3 plans ordinary large parks using the actual street checkpoint; its path widths are adjustable. Pan and zoom the map, toggle diagnostic overlays, and export large park geometry and vector contact sheets from Step 3 onward. Plaza amenity goals affect the Street Furniture stage and express adjustable percentages of ordinary plazas. After the final clearance stage, **Export Plazas** saves a vector contact-sheet PDF, local metric spatial data, the generation trace, algorithm documentation and, in the latest checkpoint, the large park dataset. [Plaza export methodology](docs/plaza-export-algorithm.md)

```sh
npm test        # Run the automated test suite
npm run build   # Build the browser application
npm run preview # Preview the production build
```

## Park Circulation Laboratory

Use **Go to park lab** to generate a park from a rerollable polygon and entrances with five algorithms. The configurable native research and mod engines run locally through independent upstream processes; see the setup instructions. See the [laboratory documentation](docs/park-circulation-lab.md) and [third-party license audit](docs/third-party-license-audit.md).

## Development checkpoints

The dropdown presents twelve ProbableTrain-based checkpoints in development order.

| Checkpoint | Focus |
| --- | --- |
| Original generator | Tensor-field city generation and pedestrian surface analysis |
| Metric streets | Physical lane widths, markings and pedestrian infrastructure |
| Expanded Street Configuration | Lane compositions, parallel parking, one-way streets and turn pockets |
| Linear Generation Steps | Independently triggered stages and progress previews |
| Designed Plazas (individual placement) | Early navigation-aware plaza furnishing |
| Designed Plazas (composed modules) | Coordinated furniture modules and reconstructed radial street districts |
| Upstream Civic Centers | Integrated radial parks, refined public spaces and buildings, and curbside bus stops |
| Upstream Civic Centers · Rooms, Rails & Bays | Morphology-aware ordinary plaza rooms, shared paths and repeated architectural furnishing bays |
| Upstream Civic Centers · Activity Programming | Room programs, citywide amenity goals, vendor and landmark pads, public seating patches and supporting fixtures |
| Upstream Civic Centers · Large Park Architecture | Independent park planning stage with destination programs, recreational facilities, lawns, ponds and connected path hierarchy |
| Upstream Civic Centers · Landscape Rooms | Room-first landscape allocation, interior circulation, scenic circuits and context-specific facility programs |
| Upstream Civic Centers · Landscape Composition | Site-specific concepts, shared field-driven water and canopy masses, activity centers and evaluated circulation plans |

Earlier city and road-generation research experiments remain in the source and Git history.

## Generation stages

1. **Terrain, tensor fields, water and parks** — establish the directional fields and geographical constraints, including major park reserves.
2. **Streets and large park paths** — finish the street graph and park paths, extract blocks and assign metric lane configurations.
3. **Buildings, entrances and uses** — generate footprints, classify building uses and locate pedestrian-accessible entrances.
4. **Parks, plazas and greenspaces** — resolve open space, sidewalks, fences, crossings and bridge connections.
5. **Street furniture** — generate obstacles and coordinated furniture, with clearance-aware placement and occupied-use geometry.
6. **Clearance calculation** — evaluate pedestrian connectivity and traversable area for the configured robot dimensions and buffer.

Earlier stages can be rerun independently, invalidating dependent results. Seeds reproduce the same generation with the same settings and version.

The Large Park Architecture, Landscape Rooms and Landscape Composition checkpoints insert **Large Parks** at Step 3 and shift the remaining stages forward by one. Earlier checkpoints retain their six-stage sequence. Changes to robot dimensions or park path width settings invalidate the park stage and its dependencies.

## Research and attribution

- [ProbableTrain integration, metric geometry and semantic surfaces](docs/probabletrain-mapgenerator.md)
- [Plaza furniture algorithms](docs/plaza-furniture-algorithm.md)
- [Rooms, Rails & Bays evaluation](docs/architectural-plaza-evaluation.md)
- [Activity Programming evaluation](docs/activity-plaza-evaluation.md)
- [Large Park Architecture design and evaluation](docs/large-park-architecture.md)
- [Landscape Rooms design and regression evaluation](docs/landscape-rooms-evaluation.md)
- [Landscape Composition design and regression evaluation](docs/landscape-composition-evaluation.md)
- [Earlier agent-based land use](docs/agent-based-land-use.md), [tract development](docs/agent-based-tract-development.md) and [urban street experiments](docs/urban-street-experiments.md)

The imported MapGenerator engine and its modifications are distributed under LGPL-3.0-only. Its original source, changes, build instructions and notices are available in [vendor/mapgenerator](vendor/mapgenerator/NOTICE.md). The browser application builds the engine as a separately replaceable module. The upstream project and its contributors retain attribution for their work. Additional geometry-library notices are in [public/semantic-geometry-notices.txt](public/semantic-geometry-notices.txt).
