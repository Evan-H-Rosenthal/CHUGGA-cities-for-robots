import { line, polygon, empty, surfaceBand, write } from '../../../src/engine/geometry/geometry.js';
import { detectCorridors } from '../../../src/engine/roads/corridor-conflicts.js';
import { placeStreetFurniture, writeFurniture } from '../../../src/engine/furnishings/furniture.js';
import { evaluateClearance } from '../../../src/engine/validation/clearance.js';

function road({ length, halfWidth }, separation) {
  const profiles = [0, separation].map((y, i) => {
    const shape = line([[0, y], [length, y]]);
    return { id: String(i), shape, left: -halfWidth, right: halfWidth,
      pavement: surfaceBand(shape, -halfWidth, halfWidth) };
  });
  const { conflicts, counts } = detectCorridors(profiles, []);
  return { passes: conflicts.length === 0, counts, conflicts, pavement: profiles.map(p => write(p.pavement)) };
}

function bench({ length, seed }, depth) {
  const sidewalks = polygon([[0, 0], [length, 0], [length, depth], [0, depth]]);
  const { items } = placeStreetFurniture({
    seed, sidewalks, curbs: [line([[0, 0], [length, 0]])],
    junctions: [], crossings: [], buildings: [], entrances: [], bridges: []
  });
  // Test the reserved strip too. A seat can fit while its bypass falls outside.
  const seat = items.find(item => item.kind === 'bench');
  const passes = !!seat && sidewalks.covers(seat.shape) && sidewalks.covers(seat.bypass)
    && !seat.shape.intersects(seat.bypass);
  return { passes, sidewalk: write(sidewalks), items: writeFurniture(items),
    bypass: seat ? write(seat.bypass) : null };
}

function opening(_, width) {
  const d = width / 2;
  const traversable = polygon([
    [0,-3], [4,-3], [4,-d], [6,-d], [6,-3], [10,-3],
    [10,3], [6,3], [6,d], [4,d], [4,3], [0,3]
  ]);
  const result = evaluateClearance({
    pedestrian: traversable, traversable, paths: empty, pathParts: [],
    parking: [], buildingPlans: [], plazaCandidates: [], curbs: [], entrances: [],
    crossingLinks: [{ id: 1, ends: [{ probe: [2,0] }, { probe: [8,0] }], shape: traversable, strip: traversable }]
  });
  const route = result.crossings[0];
  return { passes: route.robotAccessible, connected: route.connected, robot: result.robot,
    clearance: route.minimumClearanceMeters, regions: result.connectivity.robotComponents.length,
    geometry: route.geometry };
}

const examples = { road, bench, opening };

export function replayPair(name, fixture) {
  const run = examples[name];
  return {
    setting: fixture.setting,
    fail: { meters: fixture.fail, ...run(fixture, fixture.fail) },
    pass: { meters: fixture.pass, ...run(fixture, fixture.pass) }
  };
}
