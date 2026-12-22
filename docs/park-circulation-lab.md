# Park Circulation Laboratory

Select **Park Circulation Laboratory** in the algorithm dropdown. The city checkpoint default remains unchanged. Load a large-park JSON export (including one with multiple parks) or choose a synthetic rectangle, triangle, strip or concave park. The independent seed and shared metric controls allow two side-by-side runs. Generate individually or compare both; the SVG and JSON export the retained results, including their own input settings and seed. A worker runs only the native park adapter; it never calls city generation.

## Circulation

Original Warped Tensor uses the original ProbableTrain TensorField, simplex park noise, RK4Integrator, StreamlineGenerator, collision/separation grids and dangling joins. In an isolated site the surrounding city tensor bases and street seed grids are unavailable, so a user-oriented single grid basis replaces them. This is native park-style generation within a polygon, not a replay of a specific city's former park traces. The usable centerline domain is inset by half the selected width before integration. Subsequent clipping preserves holes and prevents walking surfaces extending outside the park.

Landscape-Constrained Tensor adds an upstream water exclusion and protected open-landscape exclusion. When enabled, the exported water and meadow core are used if present, otherwise locally synthesized test masses are placed within the park. These are circulation constraints, not a proposed landscape population algorithm. A second native pass uses a distinct spacing and width and the first pass's integration grids; it can join/cross native routes. Minimal constrained routing can connect nearby separate surfaces where feasible. The baseline keeps its native network structure. Both variants connect gate thresholds to feasible routes using CHUGGA's existing continuous-domain routing and measure accessibility at interior gate probes. Because surrounding sidewalks are not present, the validator tests the park-side landing, not a hypothetical external crossing.

The diagnostic export distinguishes noded centerline graph components, physical surface components and robot clearance components. Gate failures, robot-inaccessible path components, individual region area/perimeter, path lengths, density, total paved coverage and generation time are exported. Disconnected components remain visible rather than being silently classified as traversable. The existing robot clearance evaluator uses the configured width, length and margin. No composite quality score is produced.

## External benchmark feasibility

[Automatic Planning of Urban Green Spaces](https://www.sciopen.com/article/10.26599/CVM.2025.9450466) and [the author's repository](https://github.com/Shao-Kui/3DScenePlatform/tree/master/layoutmethods/greenspace) are a useful independent benchmark. The public [main.py](https://github.com/Shao-Kui/3DScenePlatform/blob/master/layoutmethods/greenspace/main.py) imports NumPy, Shapely, NetworkX, Matplotlib, tqdm, scikit-learn, local random_poly and objectize modules, plus standard library multiprocessing. Its main function reads object/data.json, launches a multiprocessing pool and writes outputs and visualizations. The site boundary is currently a module-level polygon, and the code has its own random seeding and graph controls. The full platform also has separate rendering/model dependencies. The repository declares GPL-3.0.

Recommended independent setup: clone the upstream repository to a separate external research directory and record its revision, create an isolated Python virtual environment, inspect the local module/data requirements and run its existing example using its documented working directory. For a controlled comparison, run the upstream experiment's graph-only stages in that separate environment using a copy of one park's numeric boundary and source-provided graph parameters. Preserve upstream notices and any external changes there. Compare only independently generated visual or numeric outputs, with physical path-width and seed differences explicitly recorded. No GPL source is included in CHUGGA; no upstream run or installation was attempted in this task, and the availability of all model data and the exact environment are unverified. The graph-only benchmark is a proposed reduction, not a claim of full paper reproduction.

## Initial evaluation

The benchmark processed the twelve most recent exported large parks and four synthetic shapes from the same seed, 42, using the controls' defaults. The constrained run enabled both upstream water and protected landscape (exported shapes where present, synthetic masks otherwise).

| Diagnostic | Original | Constrained |
| --- | ---: | ---: |
| Sites | 16 | 16 |
| Accessible park-side gate probes | 102/102 | 100/102 |
| Sites with one robot-clearance component | 8/16 | 7/16 |
| Median path density | 851 m/ha | 721 m/ha |
| Median runtime | 71 ms | 438 ms |
| Longest runtime | 247 ms | 2,922 ms |

Both variants retain disconnected-network cases. Individual gate accessibility does not guarantee a route between gates in separate clearance components. The constrained network joining pass is intentionally bounded, and obstacles or closely spaced paths can still produce separate clear components. The experiment reports these differences rather than automatically discarding difficult sites or ranking them with a score.

Reproduce the paired SVG and JSON outputs with `node scripts/benchmark-park-circulation-lab.mjs` from the project root (after the engine has been built). It reads the current top-level large-park exports.
