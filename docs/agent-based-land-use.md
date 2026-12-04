# Agent-Based Urban Land Use

This experiment implements the patch-based planning loop described in Sections 5–6 of Lechner et al. Start it from **Algorithm → Agent-Based Urban Land Use**. The four preceding city experiments and the eight street baselines still use their original generators. [Procedural Modeling of Urban Land Use](https://ccl.northwestern.edu/2006/TR-2007-33.pdf)

## Running an experiment

- Set the seed above the map. Expand **Simulation settings** to set width and height independently from 360 to 2,440 m, choose a profile, and change density or the use preferences.
- **Reset** applies the settings and returns to tick zero. A blank seed on reset repeats the active seed. **Step** advances one tick. **Play** runs successive ticks and **Pause** preserves the current city.
- **Combined layout** shows land uses and both road classes. **Land use** and **Road hierarchy** isolate them. **Development age** shows the elapsed ticks since construction or conversion. **Development density** shows occupants per 40-foot patch. **Developer activity** marks agent locations and highlights changes from the latest tick.
- Compare seeds at the same tick, profile and dimensions. The footer reports synthetic population and land coverage as percentages of dry area. Density changes the initial occupancy and improvement cap. Private preferences affect relative land-cover and population targets. The park preference sets a public-service cap. A zero weight disables that developer type.

## Paper-to-code mapping

| Paper | Implementation |
| --- | --- |
| §5 and §5.1, world and outputs | A rectangular patch grid uses the paper’s 40 ft (12.192 m) unit. Parcel patches store ownership, use, population, and construction and change ticks. Edge patches are clipped in the map and area totals to preserve the requested dimensions. |
| §5.2, prospect | Agents inspect a five-patch-radius neighborhood and retain the best 90% of remembered vacant sites. Stalled agents relocate into the top fifth of eligible candidates. Vacant sites must have road frontage. Parks are protected from conversion, and direct residential–industrial conversion is prohibited. |
| §5.2, build | Private agents extend a strip perpendicular to the road for about half a block, widen it to the target area, and attempt limited same-use mergers when space runs short. Existing parcels can gain one occupant or change use. Park agents grow from the better half of the vacant frontier after population and park-coverage gates allow investment. |
| §5.2.1 and Tables I–III, value | The score is `v = π λ δ σ (W · A) + h`. The code uses the paper’s piecewise μ normalization, Table II attribute weights, and Table III population, land-cover, proximity and density-smoothness forms. A parcel is scored by averaging its patch values. The profit check compares before and after values and requires conversion gain to cover a positive loss to the previous use. |
| §5.3.1, tertiary extenders | These agents climb a distance-to-road field within the profile’s distance band, keep a short memory of visited patches, and descend to the network. Routing favors parcel edges, a continued heading, local grid alignment and smaller elevation changes. Proposed roads must pass a radius-five density check. |
| §5.3.2, tertiary connectors | Connectors walk the existing network, select nearby destinations and assess network detour against direct distance. They search open patches for a shortcut and recheck the length ratio and density before building. |
| §5.3.3, primary developers | Agents seek developed stretches far from a primary route along the road network, upgrade the shortest network path toward a primary, and attempt a second leg toward a regional center or the opposite world edge. |
| §6, evaluation | `createSimulation(seed, settings).evaluate(fromUse, toUse, radiusMeters)` exposes the paper’s conditional proportion, using an in-map square window. Supported values are `residential`, `commercial`, `industrial`, `park`, `road`, `water`, and `vacant`. It returns `null` when the source use is absent. |

## Deviations and calibration

- The browser generates its own elevation, lakes or coastlines, one to four attraction centers, local grid orientations and short boundary roads from the seed. These replace the source terrain, painted honey and manually steered starts. Regional attraction is intentionally weak in the value equation and stronger when road extenders choose between viable frontiers. There is no fixed center or quadrant partition.
- Table II weights and the 40 ft cell are taken from the paper. Profile presets are experimental. Urban, suburban and mixed use start at 145%, 82% and 115% of the reference occupancy, with nominal blocks of six, nine and seven patches. Residential targets are 4–12 patches, commercial 9–29, industrial 16–48 and parks 12–64 before park scaling. These parcel ranges, profitability thresholds, park gates, road distance bands, density caps, startup priors and activation schedules are browser calibration choices rather than published defaults.
- The value model uses occupant counts distributed over owned cells for neighborhood density. It averages over the radius-nine patch circle instead of the paper’s denominator built from a radius-five circle and intersecting parcel extents. The paper’s nearest-parcel commercial clustering expression is approximated by a parcel-size saturation term. Water and primary distances use lattice distances. The spatial attributes and means are refreshed once per tick, then simulated proposals adjust their local occupancy and composition without rebuilding all fields for every candidate.
- The land-cover constraint uses the private developed area as its denominator, with a small startup prior to allow early competing uses. Public parks use service constraints and ranked flood fill without testing private return. Newly serviced lots receive a modest value uplift, and improvements receive a smaller uplift in higher-density profiles. Use conversions have a short cooldown and preserve the existing parcel dimensions.
- The implementation samples wide-area relocation candidates on large grids and tests a bounded shortlist, committing at most one parcel per developer per tick. Residential, commercial, industrial and park developers compete under a seeded iteration order. Road agents run before property developers. Extenders defer growth when there is ample vacant frontage. The system temporarily reserves forward strips at road ends so new parcels cannot seal off the network. Property proposals use modest serviced-land and improvement premiums to keep the browser model active.
- Road search runs on four-connected patches. Grid orientation influences routing through a cost rather than hard painted gridding. Connectors use bounded weighted search instead of the paper’s short backtracking stack. Primary roads use a shared terrain and road-reuse cost instead of separate urban and rural ray costs. Roads avoid water and developed parcels, with no demolition, bridges, smoothing or spline vectorization. Both road classes consume one patch in width in this planning raster.
- The activity overlay and playback controls expose the simulation’s decisions. This prototype leaves out the paper’s manual painting and parcel-swapping tools, and detailed residential and commercial site layouts are deliberately left to the existing experiments. The simulated occupancy and morphology are comparison outputs, with no calibration against real cities.

## Initial comparison

On the 780 × 632 m mixed-use profile, seeds 42 and 300 both produced inland worlds. At tick 105, road cells overlapped by 4.4% of their union. Replaying seed 42 produced an identical snapshot. By tick 300, the two seeds had developed 18.7% and 23.5% of dry land respectively, including roads. Residential use accounted for 6.8% and 9.2% of dry land. These runs show a change in spatial organization across seeds and illustrate how much land can remain vacant at the same tick. They do not establish that the resulting cities are more realistic.

Run `npm test` for repeatability, road-footprint variation, exact dimensions and density/preference checks.

## Modules

The simulation entry point is `src/city/agents/index.js`. Terrain and grid operations live in `world.js`, score and normalization in `valuation.js`, and the private and public development decisions in `property.js` and `roads.js`. React playback and map controls consume snapshots through `src/AgentExperiment.jsx`.
