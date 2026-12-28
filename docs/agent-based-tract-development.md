# Agent-Based Tract Development

Select **Agent-Based Tract Development** to run the suburban experiment. Simulation settings apply on Reset. The mode shares the previous Web Worker, seeded playback, Fast Forward and diagnostic counters. Use **Development tracts** to see district and tract IDs, **Individual lots** to see blocks and lot lines, and **Combined layout** to see roads and commercial sites. Clicking a property identifies its district, tract and block where applicable.

## Model and scale

- **Districts** are seeded regional growth catchments. They group acquisitions for inspection and do not reserve land or prescribe where neighborhoods go.
- **Tracts** are consolidated contiguous patches surveyed from the growing road network. Residential agents test widths and depths in meters, snap to the 12.192 m planning grid, and reserve the whole accepted tract. Acquisitions cannot overlap existing claims, access roads or water. The prototype consolidates vacant land into rectangular claims and does not buy occupied properties or assemble irregular boundaries.
- **Street blocks** are bounded by streets and setbacks inside each residential tract. Each tract has a collector entrance connected to the city network. Parallel local streets connect to curved side streets and form loops. Some tracts add a rear cul-de-sac or a central street. The existing tensor field advises the middle bearing of curved links, within bounded corridors and with fixed junctions.
- **Lots** are divided along both faces of the internal local streets. Their dimensions are metric and their entrances connect to local streets, including when the tract itself fronts an arterial. One collector entrance per tract is the current rule. Cul-de-sacs provide a turnaround, with lots still entered from the completed block streets.
- **Commercial properties** require continuous arterial or collector frontage. Arterial frontage scores higher. The existing standalone, strip-mall and big-box generators are chosen by frontage, depth, area and density. Their site plans share the tract’s orientation. Parks use separately acquired contiguous patches.
- External roads are raster-planned and vector-rendered. New arterial legs penalize turns and use the arterial-spacing setting as a minimum network distance for upgrades. Older collector paths may be promoted, retaining inherited bends. Tract streets and parcels are vector geometry. The setbacks and road widths in these drawings use meters.

## Relationship to the paper

The new mode reuses the preceding experiment’s seeded terrain, road developers, clock and diagnostics. The original property agents in Lechner et al. develop individual parcels, compare profitability, and improve or convert existing land uses. This adaptation instead scores and reserves entire vacant tracts, then builds their internal streets and properties together. It uses land-use preferences as acquisition pressure and park/commercial budgets. It does not run the paper’s parcel valuation or conversion loop in this mode. Arterial/collector/local classes, tenant-program selection and tensor-guided neighborhoods are experimental additions. The original Land Use mode remains available. [Original experiment audit](agent-based-land-use.md)

## Benchmark

Run `node scripts/benchmark/benchmark-tracts.mjs`. Each run uses the suburban defaults and 200 ticks. Developed area includes roads, tracts, and parks. Lot utilization is the share of residential tract area drawn as individual lots. The remainder includes street rights-of-way, setbacks, and undivided margins.

| World (m) | Seed | Developed dry land | Residential tract area in lots | Lots | External road components |
| --- | ---: | ---: | ---: | ---: | ---: |
| 780 × 632 | 42 | 84.9% | 55.0% | 360 | 2 |
| 780 × 632 | 99 | 71.2% | 57.6% | 275 | 1 |
| 780 × 632 | 300 | 85.5% | 50.1% | 353 | 1 |
| 1464 × 1098 | 42 | 88.5% | 56.2% | 1355 | 1 |
| 1464 × 1098 | 99 | 84.7% | 56.5% | 1222 | 1 |
| 1464 × 1098 | 300 | 86.5% | 54.7% | 1277 | 1 |

The checks found valid local-street access for every residential lot, a connected internal street graph in every residential tract, and links from every tract collector and commercial driveway to the external network. Actual residential frontage was 15.1–19.0 m around the 17 m preference. All three commercial archetypes appeared in the larger worlds. Compared with seed 42 at each size, the union-based overlap of acquired footprints was 51–65%. Seed 99 generated a lake while 42 and 300 generated inland terrain.

One small world retained two external road components even though each neighborhood attached to an external road. This model neither guarantees a connected city-wide network nor establishes real-world planning validity. Repeated block patterns and rectangular land acquisition remain visible.
