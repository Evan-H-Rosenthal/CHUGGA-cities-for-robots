import { cleanArea, containsPoint, intersection, point, polygons, spatialIndex, subtract, union, write, xy } from './geometry.js';

const pocketRadius = 3.5;
const minimumPocketArea = 45;
const frontageClearance = 5.5;

export function findPlazaCandidates(blocks, buildings, pedestrian, curbs) {
  const findBuildings = spatialIndex(polygons(buildings));
  const findPedestrian = spatialIndex(polygons(pedestrian));
  const findCurbs = spatialIndex(curbs);

  return blocks.flatMap(({ shape: block, index: blockIndex }) => {
    const footprints = findBuildings(block).filter(building => intersection(block, building).getArea() > 1);
    if (!footprints.length) return [];
    const groundParts = findPedestrian(block).flatMap(shape => polygons(intersection(shape, block)));
    return groundParts.flatMap(ground => {
      const core = ground.buffer(-pocketRadius);
      if (core.isEmpty()) return [];
      const frontages = findCurbs(core, frontageClearance).filter(curb => curb.distance(core) < frontageClearance);
      const interior = subtract(core, union(frontages.map(curb => curb.buffer(frontageClearance))));
      // Re-expand the broad parts for display. Keep the original ground for access through narrow passages.
      const pockets = polygons(cleanArea(intersection(ground, core.buffer(pocketRadius))));
      return pockets.flatMap(shape => {
        if (shape.getArea() < minimumPocketArea || !footprints.some(building => building.distance(shape) <= pocketRadius)) return [];
        const waitingArea = cleanArea(intersection(shape, interior));
        if (waitingArea.getArea() < 4) return [];
        return [{ blockIndex, shape, ground, waitingArea }];
      });
    });
  });
}

export function describePlazaCandidates(candidates, crossings, radius) {
  if (!candidates.length) return [];
  const landings = crossings.filter(crossing => crossing.robotAccessible).flatMap(({ id, junction, ends }) =>
    ends.filter(end => end.kind === 'pedestrian').map(({ probe }) =>
      ({ crossingId: id, junction, at: point(probe) })));
  const findLandings = spatialIndex(landings, landing => landing.at);
  const clearGround = new Map();
  const result = [];

  for (const { shape, blockIndex, ground, waitingArea } of candidates) {
    if (!clearGround.has(ground)) {
      clearGround.set(ground, polygons(ground.buffer(-radius)).map(clear => {
        const covers = containsPoint(clear);
        return { clear, landings: findLandings(clear).filter(({ at }) => covers(at)) };
      }));
    }
    const options = clearGround.get(ground).flatMap(({ clear, landings }) =>
      polygons(intersection(waitingArea, clear)).map(area => ({ area, landings })));
    options.sort((a, b) => Number(b.landings.length > 0) - Number(a.landings.length > 0) || b.area.getArea() - a.area.getArea());
    const best = options[0];
    const wait = best?.area.getInteriorPoint();
    const approaches = [];
    if (wait) {
      const nearby = [...best.landings].sort((a, b) => a.at.distance(wait) - b.at.distance(wait));
      const junctions = new Set();
      for (const { crossingId, junction, at } of nearby) {
        const key = junction.join();
        if (junctions.has(key)) continue;
        junctions.add(key);
        approaches.push({ crossingId, point: xy(at.getCoordinate()) });
        if (approaches.length === 2) break;
      }
    }
    result.push({ id: result.length + 1, blockIndex, area: shape.getArea(), geometry: write(shape),
      robotAccessible: approaches.length > 0, waitingPoint: wait ? xy(wait.getCoordinate()) : null, approaches });
  }
  return result;
}
