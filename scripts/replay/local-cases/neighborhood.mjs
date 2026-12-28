import { evaluateClearance } from '../../../src/engine/validation/clearance.js';
import { detectCorridors } from '../../../src/engine/roads/corridor-conflicts.js';
import { polygons, readGeometry } from '../../../src/engine/geometry/geometry.js';

export function replayNeighborhood(block) {
  const [left, top, right, bottom] = block.core;
  const profiles = block.profiles.map(({ id, left, right, centerline, pavement }) => ({
    id, left, right, shape: readGeometry(centerline), pavement: readGeometry(pavement)
  }));
  const scan = detectCorridors(profiles, block.junctions);
  const conflicts = scan.conflicts.filter(({ at: [x, y] }) =>
    x >= left && x <= right && y >= top && y <= bottom);

  // This is a furnished walking network. The other destination classes are
  // intentionally absent. Preserve probe positions, including off-path probes.
  const paths = readGeometry(block.paths);
  const results = evaluateClearance({
    traversable: readGeometry(block.traversable),
    pedestrian: readGeometry(block.pedestrian),
    paths, pathParts: polygons(paths),
    crossingLinks: block.crossings.map(({ geometry, transition, ...crossing }) => ({
      ...crossing, shape: readGeometry(geometry), strip: readGeometry(transition)
    })),
    entrances: block.entrances,
    parking: [], buildingPlans: [], plazaCandidates: [], curbs: []
  }, block.source.settings.robot);

  // Preserve source IDs. Component numbers depend on the surrounding area.
  function status({ connected, robotAccessible, minimumClearanceMeters }) {
    return { connected, robotAccessible, minimumClearanceMeters };
  }
  return {
    crossings: results.crossings.map((check, i) => ({ id: block.crossings[i].id, ...status(check) })),
    entrances: results.parkEntrances.map((check, i) => ({ id: block.entrances[i].id, ...status(check) })),
    conflicts: conflicts.map(({ kind, roads, at, area }) => ({ kind, roads, at, area }))
  };
}
