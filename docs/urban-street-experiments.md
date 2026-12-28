# Urban street experiments

Choose one of the three modes under **Urban street experiments**. They share a planar road graph, generated terrain and block extraction. Their generation logic is separate. The existing city, agent and street experiments still use their original implementations.

Configure width and height independently from 350 to 1,600 m. All modes default to 500 × 500 m, with a seeded coast, a park reserve and synthetic elevation. Alternate terrain settings allow inland comparisons. Enter the same seed and dimensions across modes to compare them on the same terrain. Use **Road hierarchy** for road classes and **Urban blocks** for enclosed faces. Hover over a block for area and width. Geometry is limited to road centerlines, block boundaries and terrain masks. Road strokes encode hierarchy at metric widths.

## Methodology and differences from the papers

| Experiment | Adopted mechanism | Adaptation |
| --- | --- | --- |
| Urban Tensor-Guided Road Growth | The symmetric traceless tensor is represented by its doubled-angle components. Regional grid elements, a radial basis and nearby coast or park tangents contribute spatially decaying weights. Growth selects the eigenvector direction closest to the prior heading. Branches start on the existing network and reject poor or closely spaced approaches. | A seeded center and a bounded branching queue replace interactive tensor design and interleaved adaptive Runge–Kutta hyperstreamlines. Roads start from a scaffold with an optional diagonal avenue. The radial control changes the tensor contribution and can add spokes. Water and reserves are hard barriers to centerlines. |
| Adaptive Hierarchical Street Generation | Terrain-aware primary routes connect intended anchors first. Primary road graph faces determine the secondary infill regions. Secondary runs start and end on the actual region boundaries, with nearby boundary junction snapping. Their scale and bearing follow the region geometry. | Seeded anchors replace Citygen’s edited control graph. Terrain routes use a sampled grade cost and lattice search with a straight-line preference. Ordered boundary chords replace parallel L-system-style growth. Half-edge face traversal replaces the paper’s minimum cycle basis algorithm. |
| Traffic-Driven Urban Road Growth | Seeded development centers, including coastal opportunities, receive inter-center demand. Existing road capacity is allocated first, then unmet demand may fund an additional route. Local street growth around connected centers proceeds in successive ticks. | A gravity-like demand proxy and in-map centers replace the paper’s historical functions and neighboring-city trade model. An approximately 22 m routing lattice provides candidate links. The model aggregates flow on lattice edges, with no vehicle simulation, bridges or ferries. Local fronts are bounded by nearest-center regions to limit conflicting street orientations. |

Sources: [Chen et al., §§4–6](https://www2.cs.uh.edu/~chengu/Publications/streetModeling/street_sig08.pdf), [Kelly and McCabe, §§2–3](https://www.citygen.net/files/citygen_gdtw07.pdf), [Kelly’s thesis, chapter 4](https://www.citygen.net/files/Citygen-Thesis.pdf), and [Beneš et al., §§3.2–3.5](https://cgg.mff.cuni.cz/~jaroslav/papers/2014-cities/2014-cities-paper.pdf).

Tensor and adaptive generation complete as single runs. Traffic starts with an initial inter-center network and supports Step, Play, Pause, and Fast Forward through 32 ticks. Fast Forward skips intermediate map snapshots. The footer reports routed and unmet demand in model units. Its route count includes initial links.

## Graph geometry and scope

The graph splits crossing or overlapping segments into shared edges and nodes. It removes bridge edges from face extraction, walks ordered half-edges and counts only positive-area, simple, bounded faces. The urban block view omits reserved faces and remnants below 260 m² or 12 m minimum projected width. These omissions affect the block view only. Block areas are enclosed by centerlines. The model also allows ordinary dead-end roads and does not infer crossings, curb ramps or pedestrian accessibility from the street graph.

## CitySprout evaluation

Dobbie and Johansson describe CitySprout as a stochastic graph L-system for comparing street morphologies. Its Python generator applies configurable branch rules with seeded random choices and checks intersections to maintain planarity. The repository’s example exposes the generation seed, grammar, and intersection radius. Its code uses NetworkX, NumPy and Matplotlib, and its requirements also list SciPy and Shapely. The paper deliberately omits terrain from CitySprout to isolate grammar effects.

The public repository’s license metadata was null, its license API returned 404, and the repository tree contained no license file. The article’s separate CC BY-NC-ND license does not identify a software license for that repository. CitySprout is useful as a morphology reference, but integrating its Python implementation would require confirmed reuse terms and a separate runtime or port. No CitySprout code or grammar was copied. [CitySprout paper, §3](https://link.springer.com/article/10.1140/epjds/s13688-026-00694-7) · [Source repository](https://github.com/camdobbie/CitySprout) · [Example](https://github.com/camdobbie/CitySprout/blob/main/exampleUsage.py)

## Validation

Run `node scripts/benchmark/benchmark-urban.mjs` for three seeds at 500 × 500 m and 1,000 × 850 m. The script tests geographic clearance, metric dimensions, collinear overlaps, shared intersection nodes and connectivity. It reports narrow remnants, junction angles, median block area and width, and seed variation. `npm test` adds deterministic replay, face extraction and a demand-response check.

| Experiment | Blocks at 500 × 500 m | Blocks at 1,000 × 850 m | Median block width at 500 × 500 m, across seeds |
| --- | ---: | ---: | ---: |
| Tensor | 23–26 | 111–126 | 51–58 m |
| Adaptive | 32–44 | 158–177 | 50–54 m |
| Traffic | 22–27 | 66–76 | 25–56 m |

All 18 benchmark graphs formed one road component. An additional 66 runs across the inland, park and coast settings also stayed connected and clear of the geographic barriers. On 20 m footprint bins, the other seeds shared approximately 24–36% of their joint road footprint with seed 42. Traffic produced more small faces and acute junctions, especially at 500 m. At that size it had 4–6 junctions below 20° per seed. Adaptive had 0–1 and Tensor had none. At seed 42 and capacity 4, changing demand from 30% to 220% changed final major route count from 4 to 11. These are geometry and behavior checks, with no validation against real street or pedestrian-network data.
