# Procedural plaza furniture algorithm

This is a technical description of the earlier individual-placement checkpoint of **Designed Plazas** in the procedural city generator. The current experiment uses the composed planner described below. It is intended to be shared with another designer, developer, or AI as a starting point for brainstorming improvements. All coordinates and fixture dimensions are in meters. Generation is deterministic for a given city seed and set of settings.

## Objective and assumptions

The generator creates plausible, compact, pedestrian-oriented urban environments for a delivery robot. A plaza should feel intentionally furnished while still supporting navigation between streets, entrances, and other public spaces. The placement system uses vector geometry, spatial queries, seeded randomness, and rule-based design grammars. It generates a static 2D layout, including the space that seated people and parked bicycles are expected to occupy.

The current robot is 0.569 m wide and 0.678 m long with a 0.15 m safety margin. Its conservative turning diameter is about 1.19 m. The plaza designer also protects pedestrian circulation at a nominal width of 1.5 m. The final clearance checkpoint supports different configurable robot dimensions.

## Inputs and origin of plazas

The city generator runs in six separate checkpoints, with furniture generated at step 5 and clearance calculated at step 6. Plazas are identified at step 4, after the street geometry, buildings and entrances exist.

Normal plaza candidates are extracted from unbuilt pedestrian space in building-containing blocks using the actual road and building outlines. A 2.25 m strip along street-facing curbs is reserved for sidewalk circulation. The remaining space is filtered for a usable core (2.15 m minimum radius and 32 m² minimum candidate area). This preserves irregular setbacks and gaps that arise from the building generator. A candidate becomes a plaza if a building entrance faces it. Other candidates become fenced greenspaces or courtyards. A reserved roundabout plaza is public by design, including sites without a building door.

Each plaza enters furniture generation with:

- A polygon or multipolygon describing its physical footprint.
- Its street-facing sidewalk geometry.
- Nearby building footprints, building uses and entrance threshold/outward vectors.
- Curb lines, existing street furniture, crossings, park entrances, bridge approaches and usable pedestrian polygons.
- A seed and stable plaza ID.

The designer processes each plaza with an independent seeded random stream. Existing street furniture is generated first, then used as context and as a collision constraint.

## Stage A: Context analysis and archetype selection

Sample sites approximately every 2.2 m along each boundary segment with small seeded positional variation. Each site has a tangent, inward normal and a semantic role:

- **Wall:** within 0.2 m of a building footprint, carrying adjacent building use.
- **Street:** touches the street-facing sidewalk within 0.25 m and is within 3.5 m of a curb.
- **Edge:** other plaza boundaries.

The context includes polygon area, a depth proxy (4 × area / perimeter), aspect ratio measured along the longest boundary edge, the proportion of wall and street samples, and the mix of adjacent uses and entrance roles. A mixed-use facade is considered commercial at ground level. Useful building entrances are found from plaza IDs and distance to the boundary.

Select one archetype with seeded weighted sampling. Residential, commercial and office weights are based on the corresponding use share, which combines facade samples (70%) and entrance uses (30%). Street frontage and building enclosure influence those weights. Public squares require at least 220 m² and a depth proxy of at least 6 m, while pockets are favored below 120 m² and thoroughfares in elongated or shallow spaces. A narrow elongated polygon (depth below 4.5 m and aspect ratio at least 2.4) becomes a thoroughfare directly. Reserved roundabout plazas are always public squares.

| Archetype | Intended character |
| --- | --- |
| Residential courtyard | Sheltered planting, wall seating, occasional two-seat tables |
| Commercial terrace | Aligned dining clusters, plants, racks, occasional kiosks |
| Office forecourt | Ordered tree rows, planters, seating, lighting and wayfinding |
| Public square | Perimeter planting, open space, supporting seating, occasional focal landmark or kiosk |
| Pocket plaza | Compact planting and seating around a small open area |
| Pedestrian thoroughfare | A prominent through-route with edge furnishings |

The archetype influences the counts and candidate placement rules. The geometry still determines what can actually fit.

## Stage B: Reserve circulation and functional zones

Build a local walkable polygon from the plaza and neighboring pedestrian ground within a 4 m buffer. Subtract existing street furniture and any furniture already placed in adjacent plazas.

Erode this polygon by 0.8 m to obtain a conservative clearance region for designing 1.6 m circulation corridors.

Create street portals at nearby crosswalk landings and street-facing boundary samples, usually at least 10 m apart. If no street frontage exists, try nearby openings and adjacent walkable ground. For each relevant building door, move about 1.15 m outward from its threshold to find a usable anchor. Park entrances can also contribute anchors. Select an interior hub from the largest clear part of the plaza.

For each anchor, try to connect to a nearby portal in the same connected clearance region:

1. Use a straight line if the complete segment fits in the clearance polygon.
2. Otherwise use an eight-neighbor A* search on a 1 m lattice, validating every segment against the continuous polygon.
3. Simplify the result by removing intermediate points wherever a straight shortcut fits.
4. Buffer the centerline by 0.8 m and clip it to the plaza and usable pedestrian geometry.

Connect the hub to the sidewalk. Public squares and throughfares also receive routes connecting more widely separated portals. Unlinked anchors are retained as diagnostic information.

The designer then derives six functional zones:

| Zone | Construction |
| --- | --- |
| Facade | A 2.7 m-deep strip along building-facing edges |
| Street transition | A 2.6 m-deep strip along street-facing edges |
| Circulation | The buffered routes described above |
| Open space | An area around the interior hub, targeting roughly 12% for thoroughfares, 32% for public squares and office forecourts, and 22% elsewhere, clipped to the actual polygon |
| Focal | A 3.1 m-radius candidate area in the deepest remaining part of a sufficiently large plaza |
| Activity | Up to three activity areas around scored interior anchor points |

Activity anchors are sampled 2.5, 3.5 and 4.5 m inward from boundary sites. Commercial facades receive a higher score for activity locations. Anchors are spaced at least 7 m apart, and each activity area is the intersection of a 4.25 m-radius circle and the available ground. Circulation and open space are protected hard exclusions for occupied furniture. The other zones provide contextual guidance and can overlap.

The application has optional overlays for archetypes, functional areas, circulation and occupied furniture envelopes.

## Stage C: Generate candidate furniture arrangements

The designer generates two main families of candidate poses:

- **Edge poses:** Use the local boundary tangent and inward normal at the sampled sites. Setbacks vary by fixture, for example 0.45 m for benches, 1.25 m for trees (1.9 m next to a wall), 1.12 m for racks and 0.28 m for bollards.
- **Cluster poses:** Place a small aligned lattice around an activity anchor. For example, tables use 3.1 m spacing and tree groves use 4.5 m spacing.

Trees in rows share the same boundary segment and preferred center-to-center spacing. Trees in roundabout plazas are distributed around angular sectors of the circular frontage. Benches use the facade tangent where possible, or turn toward a nearby tree, landmark or interior open area. Commercial tables share an activity anchor, and racks use a bank along a street-facing segment close to appropriate entrances.

Install features in this order:

1. Rare landmark and primary landscape. Eligible public squares and office forecourts at least 280 m² have a 9% landmark attempt probability. Trees, groves and planters establish the layout.
2. Dining clusters and optional kiosks. Kiosks are restricted to commercial terraces and public squares over 150 m², with a 28% attempt probability. Compact archetypes use two-seat table sets, while the others use four-seat sets.
3. Benches and bicycle banks.
4. Bins, lamps, signs and bollards, placed in context with existing features and the street transition.

Counts are area-dependent and capped. For example, tree count is approximately one per 105 m² with a maximum of seven in most plazas and twenty in circular public plazas. Benches target about one per 85 m² with a maximum of six. Dining clusters attempt up to five tables, and a rack bank normally contains one or two racks. Placement ends when the selected groups have been attempted.

## Stage D: Score and validate each pose

For each group, rank the remaining candidate poses using an additive heuristic score. The designer recalculates scores after placing a member of that group. The major scoring terms are:

- **Context:** Fixture-specific preference for the role. For example, a bench receives 7 points at a wall, 4 in an activity area and 2 elsewhere. Tables get 5 points in activity areas and 4 extra near commercial uses.
- **Zones:** Tables and kiosks gain points inside activity zones, trees and planters gain points near street-transition zones.
- **Access:** Racks and signs prefer proximity to entrances. Planters and bollards prefer being a few meters from a portal. Supporting fixtures prefer proximity to previously placed furniture.
- **Space:** Reward adequate local depth and proximity to a circulation corridor, depending on the fixture type.
- **Grouping:** Penalize distance from a selected anchor. Reward spacing close to the preferred distance from another member of the group and alignment with the first member's bearing.
- **Tie breaking:** Add a small seeded variation, at most 0.12 points.

The highest-scoring candidate is attempted first. Reject it if any hard geometric constraint fails and try the next candidate. A high score cannot override a constraint.

Hard constraints:

- Physical and occupied footprints must fit within the usable plaza.
- The physical footprint budget is capped at 15% of plaza area and the operating footprint budget at 22%. These caps bound placement.
- Furniture cannot occupy the reserved open-space or circulation polygons. Its operating reservation cannot intersect a circulation corridor.
- Keep all door approaches clear. A 3.2 m approach line buffered by 0.85 m with square ends is reserved along each outward door direction. Crosswalks, park entrances, bridges, existing street furniture and furniture service space also have keepouts.
- Ensure furniture reservations do not intersect one another. Apply same-type minimum spacing (e.g. 4.5 m for trees, 3.1 m for tables, 2.5 m for racks, 1.95 m for bollards and 13 m for bins).
- Keep pedestrian and robot clearance polygons connected. Test clearance at radius 0.75 m and at the default robot's turning radius. Expand the proposed occupied footprint by the clearance radius and subtract it from each currently connected clear polygon. Reject the proposal if this splits or removes a component. Existing tiny numerical slivers are filtered.

## Metric furniture and occupied use

Each item records a position, bearing, exact physical polygon, type, originating plaza, group, and archetype. The physical representation remains distinct from its more conservative occupied use geometry.

| Fixture | Representative footprint |
| --- | --- |
| Tree | 1.25–2.2 m square or round well/planter, plus transparent 3.5–5.1 m canopy |
| Bench | 1.8 × 0.55 m, with a 1.2 m-deep access area |
| Table set | 0.95 m diameter table, two or four 0.48 × 0.5 m chairs. Each occupied chair gets a 0.65 × 0.75 m seated-person envelope |
| Bike rack | 1.85 × 0.75 m, plus three 1.85 × 0.58 m parked-bicycle envelopes |
| Planter | 1.65 × 0.7 m |
| Bollard | 0.22 m diameter |
| Bins / lamps / signs | 0.52 m square bin, 0.24 m lamp pole, 0.18 m sign pole |
| Kiosk | 2.6–3 × 2.1 m with a 1.5 m service area |
| Landmark | Sculpture 1.8–2.5 m, fountain diameter 2.8–4 m |

The final occupancy map subtracts the union of the item bodies and expected occupied-use polygons. At checkpoint 6 the selected robot's turning radius is applied through polygon erosion, and the resulting connected components, entrances, crosswalks and plaza waiting points are evaluated. The design does not regenerate when robot dimensions change at step 6.

## Pseudocode

```text
for each walkable plaza:
    context = analyze_boundary_and_adjacent_uses(plaza)
    archetype = seeded_weighted_choice(context)
    corridors = find_routes_between_doors_and_sidewalks(plaza, clear_ground)
    zones = derive_facade_street_activity_focal_open_zones(plaza, corridors)
    clearance = existing_pedestrian_and_robot_clear_regions()

    for group in primary_landscape_then_activity_then_supporting_fixtures:
        candidates = edge_poses_or_aligned_cluster_poses(group, zones)
        while group still needs items and candidates remain:
            score candidates using context, alignment, spacing, grouping, and space
            candidate = highest scoring remaining pose
            body, occupied_use, service = construct_metric_geometry(candidate)
            if candidate fits and preserves keepouts and connected clearance:
                accept candidate
                subtract occupied_use from clearance
                rescore remaining group candidates

    export geometry, archetype, zones, circulation routes, groups, and coverage
```

## Current limitations and brainstorming opportunities

This greedy, staged heuristic accepts local design decisions in a fixed order. The designer can reject many poses on small or irregular plots, and a successful early object can make a later cluster impossible. Different seeds sometimes yield partially formed rows or small clusters. Boundary context is estimated from sampled edges, so the quality of classification depends on the underlying polygon and facade shapes. A* uses a relatively coarse lattice and a 6,000-iteration limit. Some existing tight approaches may remain unlinked. The demand proxy for seating and bicycle parking is the adjacent land use. The occupied use envelopes are static approximations.

Useful directions to discuss include:

- How to reserve an activity cluster as a group, evaluating the complete layout before placing its members.
- How to infer a more stable principal circulation spine, terrace frontage and focal axis from complex polygon geometry.
- How to improve composition with repeated spacing, symmetry where appropriate, complementary furniture relationships, and meaningful empty areas.
- How to score complete layout alternatives, such as a tree row with seating or a dining terrace with planters.
- How to model building-specific amenity demand and public use so small residential courtyards, active commercial terraces and large civic plazas develop distinct personalities.
- How to balance realistic static occupied space with configurable robot size, pedestrian flow, computation cost and reproducible seeds.

## Source references

- `src/engine/plazas/plaza-design.js` — context analysis, archetype selection, circulation and zone construction.
- `src/engine/plazas/designed-plaza-furniture.js` — candidate scoring, design grammars, operating footprints, placement order.
- `src/engine/plazas/plaza-furniture.js` — shared metric geometry, clearance-preservation check, and earlier furniture checkpoint.
- `src/engine/plazas/plazas.js` — initial plaza identification and final waiting-point diagnostics.
- `src/engine/pipeline/stages/index.js` — ordered semantic generation stages and integration.
- `src/engine/validation/clearance.js` and `src/engine/pedestrian/robot.js` — final navigation analysis and robot dimensions.


## Composed plaza planner

Select **ProbableTrain MapGenerator · Designed Plazas** for the new planner. The individual-placement checkpoint is also available in the dropdown. Both use the staged generation interface.

The new planner first joins adjacent boundary pieces into continuous street and facade frontages, derives architectural and entrance axes, and retains the existing functional zones and reserved circulation routes. A seeded palette determines the tree well shape and size, table shape, material and fixture colors for the entire plaza. Canopy diameter is the only randomized dimension within a formal tree row.

The module catalogue defines tree rows, dining terraces, seating islands, amenity stations, paired entrance frameworks and occasional landmark ensembles in meters. Each module has fixed internal relationships and several smaller coherent variants. A module is eligible only if every fixture, occupied-use envelope and service space fits and the existing clearance components remain connected. Modules are tested as groups, including conflicts with previous modules, entrances, crossings and street furniture. Only complete groups are published.

Each archetype evaluates up to four alternative module programs. Commercial terraces prioritize dining and coordinated landscape; forecourts prioritize landscape and framed entrances; public squares prioritize landscape, seating and open space. Scores consider the fulfillment of these functions, site suitability, architectural alignment, compatible module axes, circulation retention, contiguous open space and completion of the proposed arrangement. Space and clearance are rewarded up to sufficient retained levels, avoiding a bias toward empty plazas. There are hard upper bounds of 15% physical footprint and 22% occupied-use coverage. Counts emerge from the chosen program. If no complete module fits, the plaza stays open.

At step five the optional overlays show continuous frontages, dominant and entrance axes, module boundaries, and each palette and composition score. The exported geometry retains individual module membership, all evaluated program scores, the selected palette and occupied-use geometry. These are available for inspecting and comparing arrangements.

In the composed planner, bollards are proposed as a four-post vehicle barrier across the inward extension of an actual curb ramp near a plaza. Ordinary facade and street frontage framing uses planters. A barrier must preserve the pedestrian corridor and pass the existing clearance checks. Landmark opportunities now include broad plazas from 125 m², with fountains considered from 185 m² and a seeded low selection probability. Radial public plazas evaluate longer programs of coordinated tree rows, seating and amenities, with a public-space activation component in the composition score.


## Circular civic plaza composition design

This is the design proposal that guided the dedicated circular grammar in **Upstream Civic Centers**. The general composed planner continues to serve ordinary plazas and the previous checkpoint.

1. Compute the usable annular polygon from the real park fence, pedestrian surfaces, curb limits, entrance locations and fixed obstacles. Reserve a continuous 2.5-3.5 m promenade, with wider clear paths where crossing arrivals or park gates require them.
2. Establish a primary tree circle at a radius that fits all wells and the promenade. Choose an integer tree count so arc-length spacing is approximately 5-7 m, with a seeded starting angle aligned to a major approach. Omit stations that conflict with access corridors, keeping every other station on the same angular grid. A second tree circle is optional for a sufficiently wide annulus, with the same angular rhythm.
3. Divide the annulus into sectors using the radial entrance axes. Fit complete repeating seating modules between trees: paired benches, planting wells and occasional bins or lamps. Align seating tangentially or face it inward toward the park.
4. Assign wider sectors to kiosk and dining modules. Use a repeating cadence of open seating sectors and kiosks, reserving the full kiosk queue and servicing envelope, occupied chairs and bicycle spaces. Concentrate kiosks near busy entrances and keep quieter sectors open.
5. Reserve at least one contiguous open gathering sector. Consider at most one rare fountain or sculpture where its geometry can act as an intentional focal element without disrupting the promenade.
6. Generate a bounded set of whole-ring alternatives by varying tree count, phase, seating cadence and kiosk spacing. Reuse the existing atomically validated modules. Score the continuity of the promenade, circumferential regularity, functional completeness, available open area and preservation of existing robot-clear connections. Prefer complete, balanced arrangements. Resize or omit a conflicting sector as a group while maintaining the global rhythm.

Initial exploration should aim for a visibly active civic space, with a 10-20% physical footprint target only where the actual annulus and occupied-use envelopes support this. The robot clearance requirement and entrance access remain hard constraints. The result should include a deterministic palette, tree station list, sector boundaries, module membership, access corridors and composition scores for inspection and eventual manual editing.


## Circular civic plaza implementation and baseline audit

The prior planner was measured on six actual annuli from the Upstream Civic Centers generator before changing its program or circulation strategy. The audit counted first rejection reasons when testing complete modules and cumulative composition candidates.

| Seed / size | Radial plaza area (m2) | Fixtures | Physical coverage | Occupied-use coverage |
|---|---:|---:|---:|---:|
| 7 / 350 x 350 | 949 | 10 | 2.11% | 2.24% |
| 7 / 350 x 350 | 761 | 8 | 1.75% | 1.91% |
| 7 / 350 x 350 | 767 | 3 | 0.51% | 0.67% |
| 100 / 500 x 500 | 1449 | 22 | 2.45% | 2.74% |
| 100 / 500 x 500 | 1360 | 19 | 2.14% | 2.27% |
| 42 / 1000 x 750 | 2931 | 36 | 1.83% | 2.12% |

Across the six sites the baseline tested 358 module proposals and retained 89 valid proposals for its libraries. The predominant rejection reasons were 325 cumulative module conflicts and 218 conflicts with reserved circulation or open space. It recorded 25 conflicts with entrances, crossings or existing obstacles, 22 centers outside the plaza, and four envelopes outside usable space. No coverage budget or clearance-component rejection occurred. The selected programs contained five to eight module positions. The 15% physical and 22% occupied-use caps therefore remain in force.

The dedicated grammar protects the existing park-side and street-side sidewalks and extends their reserved bands into the measurable plaza polygon. Gates establish radial spines. Crossing landings connect to the nearest spine along the protected outer promenade, with additional spines for long walking gaps. Sharing these accesses avoids reserving a separate full-width stripe for every crosswalk. Tree stations retain the original angular grid even when an entrance or existing obstacle requires a gap. A sector is assembled using complete tree row segments and repeated activity modules. Wider sectors offer kiosk and dining variants with their occupied queue and chair envelopes. The gathering area occupies a contiguous sector outside the tree band. Three complete alternatives are evaluated with fixed palette, phase and circumference-based station spacing. Each accepted module passes the shared metric footprint, obstacle and clearance checks against the preceding modules. Broad annuli can include a second landscape band. The selected design stores both planned and installed station positions, radial corridors, sector use, alternative scores, budgets, coverage, and rejection counts. The stage-five circular plaza sector overlay and composition checks expose these results.


### Evaluation of the dedicated grammar

| Seed / plaza area (m2) | Baseline fixtures | Civic fixtures | Trees / stations | Kiosks | Physical / occupied-use coverage |
|---|---:|---:|---:|---:|---:|
| 7 / 949 | 10 | 24 | 12 / 14 | 1 | 4.51% / 5.58% |
| 7 / 761 | 8 | 17 | 6 / 9 | 1 | 4.02% / 5.53% |
| 7 / 767 | 3 | 18 | 8 / 11 | 1 | 3.69% / 4.57% |
| 100 / 1449 | 22 | 38 | 18 / 21 | 2 | 5.28% / 6.60% |
| 100 / 1360 | 19 | 36 | 20 / 22 | 2 | 5.40% / 6.51% |
| 42 / 2931 | 36 | 92 | 48 / 50 | 4 | 5.94% / 7.25% |

The six selected compositions left the physical and occupied-use budgets comfortably unexhausted. The largest plaza also included 14 table sets. All six furniture passes reported zero invalid polygons and overlapping semantic surfaces. The full robot clearance calculation confirmed all five civic plazas from seeds 7 and 100 remained accessible. The wide annulus regression fixture also exercises two landscape bands, kiosk queue occupancy, the formal tree grid, continuous reserved access, and deterministic replay.

At Step 5, enable **Circular plaza sectors and tree grid** to inspect functional sectors and angular stations. Green dots denote installed tree stations. Dashed brown dots show omitted stations. The **Circular civic plaza composition checks** panel reports the selected coverage, radial links, fixture counts and rejection reasons. Each candidate's scores and audit are exported in its civic design record.


## Ordinary plaza activity bays and constrained vehicle entrances

The Upstream Civic Centers checkpoint retains the selected archetype composition and uses the actual street and facade runs, local usable depth, and available interior pockets to allocate additional coherent furniture arrangements. Bay locations are measured along continuous frontages and architectural axes, with separated candidate positions. A residential courtyard can have quiet facade seating and a distinct, broader public-facing dining or landscape area. Modules continue to respect the reserved gathering area, entrances, pedestrian and robot clearance, the same 15% physical and 22% occupied-use budgets, and the spacing of trees, bicycle banks, bins and lamps. The circular civic grammar remains in use for radial reserves.

Vehicle barriers are considered at openings facing streets where a cross section of the actual pedestrian ground terminates at physical obstacles. A bounded mouth of sufficient width receives a row with approximately 1.8 m center spacing for 0.22 m posts, leaving approximately 1.58 m between posts before geometry clearance. Both ends of a passage may qualify. Alternative setbacks are tested for existing doors, crosswalks and obstacles. Posts can occupy part of the planned circulation area only if the occupied footprints preserve pedestrian and robot-clear connections; the reserved approach and entrance keepouts still apply.

After the original building subdivision and metric road corridor clipping, the same checkpoint checks footprint habitability. Individual footprints require at least 30 square meters, with a nontrivial 2 square meter core remaining after a 1.6 m inward erosion. This rejects long narrow slivers and tiny remnants. Directly contiguous small pieces can consolidate with each other or with a neighboring viable building, without filling alleys, road setbacks or water. Extremely narrow appendages are trimmed using a metric polygon opening while retaining minor corner detail. The seed 42 footprint audit retained approximately 96% of its original built ground area while eliminating the sub-30 square meter and unusably narrow footprints.

The final seed 42 comparison produced 517 fixtures in 121 ordinary plazas, compared with 183 fixtures in 111 ordinary plazas before refinement. Of the new fixtures, 145 were bollards in 47 complete vehicle barriers. Furniture excluding bollards increased to 372. The refined city had 18 empty ordinary plazas, down from 39, and all 121 ordinary plazas passed the final robot accessibility check. Polygon and semantic overlap validation reported no issues. The fitted building area changed from approximately 211,536 to 202,330 square meters; the 741 footprints below 30 square meters were consolidated or discarded, leaving no footprints below that threshold.

### Focal features and sheltered courtyards

The ordinary plaza pass now checks the residual ground after its initial composition and vehicle barriers. It subtracts actual occupied modules, entrance and crossing keepouts, and reserved walking corridors. Successive metric insets identify broad pockets within irregular shapes; candidates follow the architectural axes and prefer locations near the interior. Public squares can receive one focal landmark, a kiosk with an occupied queue, or a shaded seating arrangement. A residential courtyard instead tries compact two-tree or one-tree seating arrangements, with a single planting well as a fallback. Existing well-furnished sites and pockets without enough usable depth are skipped.

A candidate may use part of the original gathering-space zone only if the entire module fits, pedestrian and robot clearance components remain connected, and sufficient contiguous open ground remains. A gathering pocket is reserved around the resulting composition before the existing activity-bay pass. The physical and occupied-use coverage limits remain 15% and 22%. The exported plaza composition and statistics report the selected focal variant and audit rejections.
