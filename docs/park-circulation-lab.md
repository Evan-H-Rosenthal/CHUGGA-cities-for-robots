# Park laboratory

Open **Go to park lab** next to the city experiment dropdown. The lab is independent of all city checkpoints. Its blank seed uses a random seed on generation; Reroll always writes a new seed. Generate Shape and Generate Entrances operate independently of path generation. The vertex field supports three or more vertices; leaving it blank generates a smoothly varying 128-sample circular blob. The practical browser safety limit is 100,000 vertices. Gates are sampled around the perimeter with a randomized common phase and small jitter, enforcing a minimum metric separation (up to 8 m, adjusted to available perimeter). The same fixed shape and entrances can be used with each algorithm. The render unions paved footprints before stroking, and includes an exterior sidewalk and orange entrance markers.

## Implementations

- **ProbableTrain** invokes the actual native TensorField, RK4Integrator, StreamlineGenerator, collision grids and dangling-road joining. A local grid basis replaces the city-scale surrounding tensor fields because this standalone input has no city context. The original park-specific noise defaults are used. The native implementation produces paths only.
- **Cells** independently implements the published Cells grammar (Vasiljevs, 2018, section 4.4): Poisson sites, clipped Voronoi regions, shrinking convex cells, subdivision and neighbor-average smoothing, then paths between the quarters. Outer cells are formed in an expanded domain and clipped after smoothing. Convex polygon buffering implements the inward erosion; the thesis's indexed straight-skeleton/edge-event implementation is not available as source. The resulting gap polygon unions junction areas naturally. A short boundary spur links an entrance where the resulting gap does not meet it; this is a boundary-access adaptation, not a replacement for cellular subdivision. The thesis's Poisson scattering rule supplies tree locations; generic 2D canopy symbols replace scene assets.
- **Green Spaces** executes the actual public Python generation entry point and original graph, genetic assignment, fill and curve stages. The adapter sets the polygon and seed, seeds NumPy as well as the native random generator, skips graphical debug output and mesh writing, and supplies a NumPy scalar JSON serialization shim. Scene area shapes and generated object placements are translated to top-down geometry. The paper implementation does not accept arbitrary entrance markers, so CHUGGA retains marked entrances and exterior sidewalk while the original graph remains unchanged.
- **PlaceMaker** executes the real Core through the upstream browser mock host with its park recipe, supplied boundary, entrance markers and seed. The renderer samples original cubic paths and displays original surfaces, vegetation and furnishing placements. The mock resolves assets with its own fixtures rather than requiring the game. The adapter requests the default native park features and additionally enables the native pond and fountain features, using the published catalog presets.
- **ParkManager** executes its upstream browser mock host, which calls the original ParkPathPlanner and ParkDecorationPlanner. Original lake, paths and fixture placements are displayed using their supplied dimensions. The local mock output exposes native placement rotation and size as an output-only modification. The original fence planner is enabled. Some prefab detail, including mesh-specific footprints, remains unavailable.

External source repositories are pinned, installed separately and run as independent native processes during local development. They are GPL-3.0; the user authorized local testing as-is and deferred licensing decisions before any GitHub push. No original GPL source is added to the CHUGGA repository, and CHUGGA's overall license remains unchanged. The current setup is local only; static deployment does not provide the Vite middleware.

| Engine | Upstream revision |
| --- | --- |
| [Green Spaces](https://github.com/Shao-Kui/3DScenePlatform) | 7f9e0e542d75b3f7a6d8b819b573a2d30a3179b3 |
| [PlaceMaker](https://github.com/jackwrichards/placemaker) | 51b39d1f9ce88094da26583c04175be327052b41 |
| [ParkManager](https://github.com/tomkpunkt/ParkManager) | 914d2ed06bd130d8a4a43afa1ab30cf13ca2ed92 |

Paper: [Procedural Modelling of Park Layouts](https://www.cg.tuwien.ac.at/research/publications/2018/VASILJEVS-2018-PMPL/).

## Run locally

The external prerequisites are Python 3.11, .NET 8/9 SDKs/runtimes and internet access for Git, NuGet and pip. The setup script downloads the sources and restores/builds the actual mock hosts; it obtains Unity.Mathematics via ParkManager's test dependency for PlaceMaker, without requiring Cities: Skylines II. Run from the repository on Windows:

```powershell
./scripts/build/park-lab/setup-park-engines.ps1
npm run dev
```

The default setup location is LOCALAPPDATA/Temp/chugga-park-upstreams. If a different root is chosen, set CHUGGA_PARK_UPSTREAMS to the location before launching Vite. Mock processes start on demand; Green Spaces runs as a Python process per generation. The Green Spaces genetic and furnishing pipeline can take substantially longer than the other algorithms. No approximated replacement is silently produced if a native engine fails.

## Local verification

All five algorithms generated a plan on the initial four-vertex site. Green Spaces completed its native scene generation with 13 rooms, including road and landscape surfaces; the top-down adapter recovered 3,732 non-grass placement records in the tested run. The PlaceMaker native mock composed park, playground, pond, picnic, restrooms, fountain, big trees, flowerbeds and decals layers. ParkManager produced original path edges, furniture, water and fenced boundary segments. Exact counts may vary with the seed. The prior 90-test suite, including new shape, entrance, deterministic native and Cells tests, passed.
