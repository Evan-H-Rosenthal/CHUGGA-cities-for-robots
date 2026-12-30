import test from 'node:test';
import assert from 'node:assert/strict';
import { checkpoints, defaultCheckpoint, resolveCheckpoint } from '../src/engine/pipeline/checkpoints.js';

// Captured from main.jsx at c24623c. linearGeneration selects the staged component.
const flags = ["expandedStreets","corridorCheck","surfaceIntegrity","roadRefinement","miniParkAlgorithms","activityPlazas","architecturalPlazas","upstreamCivic","composedPlazas","designedPlazas","linearGeneration","metricStreets"];
const expected = [
  ["mapgenerator","Original generator","Seeded tensor-field streets, blocks and buildings, with pedestrian surface analysis.",[]],
  ["mapgenerator-metric","Metric streets","Real-world road widths, lane markings and metric pedestrian infrastructure.",["metricStreets"]],
  ["mapgenerator-expanded","Expanded Street Configuration","Configurable lane compositions, parking, one-way streets and turning pockets.",["expandedStreets","metricStreets"]],
  ["mapgenerator-linear","Linear Generation Steps","Independent generation stages for faster inspection and iteration.",["linearGeneration"]],
  ["mapgenerator-designed-plazas-checkpoint","Designed Plazas (individual placement)","Early archetype-based plaza design with navigation-aware individual furniture placement.",["designedPlazas","linearGeneration"]],
  ["mapgenerator-designed-plazas","Designed Plazas (composed modules)","Coordinated plaza furniture arrangements and rebuilt radial street districts.",["composedPlazas","designedPlazas","linearGeneration"]],
  ["mapgenerator-upstream-civic","Upstream Civic Centers","Integrated radial civic parks, composed public spaces, refined buildings and curbside bus stops.",["upstreamCivic","composedPlazas","designedPlazas","linearGeneration"]],
  ["mapgenerator-architectural-plazas","Upstream Civic Centers · Rooms, Rails & Bays","Morphology-aware plaza rooms, shared circulation and repeating architectural furnishing bays.",["architecturalPlazas","upstreamCivic","composedPlazas","designedPlazas","linearGeneration"]],
  ["mapgenerator-activity-plazas","Upstream Civic Centers · Activity Programming","Architectural plaza rooms with programmed gathering areas, public seating, vendor pads and coordinated amenities.",["activityPlazas","architecturalPlazas","upstreamCivic","composedPlazas","designedPlazas","linearGeneration"]],
  ["mapgenerator-mini-parks","Upstream Civic Centers · Mini-park algorithms","Three site-responsive neighborhood park styles, connected entrances, planting and activity gardens.",["miniParkAlgorithms","activityPlazas","architecturalPlazas","upstreamCivic","composedPlazas","designedPlazas","linearGeneration"]],
  ["mapgenerator-road-refinement","Road Network Refinement","Conservative centerline repairs, canonical intersection approaches and before/after road diagnostics.",["roadRefinement","miniParkAlgorithms","activityPlazas","architecturalPlazas","upstreamCivic","composedPlazas","designedPlazas","linearGeneration"]],
  ["mapgenerator-surface","Road Surface Integrity","Cyclic road corridors, exposed branch cleanup and pavement validation.",["surfaceIntegrity","roadRefinement","miniParkAlgorithms","activityPlazas","architecturalPlazas","upstreamCivic","composedPlazas","designedPlazas","linearGeneration"]],
  ["mapgenerator-corridors","Road Corridor Conflicts","Physical pavement conflicts, sidewalk separation and local road edits.",["corridorCheck","surfaceIntegrity","roadRefinement","miniParkAlgorithms","activityPlazas","architecturalPlazas","upstreamCivic","composedPlazas","designedPlazas","linearGeneration"]],
  ["mapgenerator-corridors-signals", "Intersection and Crosswalk Signals", "Plan far-side lane heads and two-ended pedestrian signals together.",["corridorCheck","surfaceIntegrity","roadRefinement","miniParkAlgorithms","activityPlazas","architecturalPlazas","upstreamCivic","composedPlazas","designedPlazas","linearGeneration"]]
];

test('checkpoint menu and initial selection', () => {
  assert.equal(defaultCheckpoint, 'mapgenerator-corridors');
  assert.deepEqual(checkpoints, expected.map(([id, label, description]) => ({id, label, description})));
});

for (const [id, label, , enabled] of expected) {
  test(label, () => {
    const features = Object.fromEntries(flags.map(key => [key, enabled.includes(key)]));
    if (id.endsWith('-signals')) features.signalPlan = true;
    assert.deepEqual(resolveCheckpoint(id), features);
  });
}
