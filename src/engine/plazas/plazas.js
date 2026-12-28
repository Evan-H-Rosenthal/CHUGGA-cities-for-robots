import { angularBuffer, cleanArea, intersection, lines, polygons, seam, spatialIndex, subtract, union, write, xy } from '../geometry/geometry.js';

const sidewalkWidth = 2.25;
const minimumPocketRadius = 2.15;
const minimumPocketArea = 32;

export function findPlazaCandidates(blocks, buildings, pedestrian, curbs) {
  const findBuildings = spatialIndex(polygons(buildings));
  const findPedestrian = spatialIndex(polygons(pedestrian));
  const findCurbs = spatialIndex(curbs);

  return blocks.flatMap(({ shape: block, index: blockIndex }) => {
    if (!findBuildings(block).some(building => intersection(block, building).getArea() > 1)) return [];
    const groundParts = findPedestrian(block).flatMap(shape => polygons(intersection(shape, block)));

    return groundParts.flatMap(ground => {
      const frontages = findCurbs(ground, 3 * seam).filter(curb => curb.distance(ground) <= 3 * seam);
      // Reserve space along the curb. Building edges still bound the candidate directly.
      const sidewalk = cleanArea(intersection(ground, union(frontages.map(curb => angularBuffer(curb, sidewalkWidth)))));
      const available = cleanArea(subtract(ground, sidewalk));
      const core = angularBuffer(available, -minimumPocketRadius);
      if (core.isEmpty()) return [];
      const shapes = polygons(cleanArea(intersection(available, angularBuffer(core, minimumPocketRadius))))
        .filter(shape => shape.getArea() >= minimumPocketArea);
      if (!shapes.length) return [];

      return shapes.map(shape => ({
        blockIndex, shape,
        streetSidewalk: cleanArea(intersection(sidewalk, angularBuffer(shape, sidewalkWidth + seam))),
      }));
    });
  });
}

export function fencedGreenspace({ shape, ...candidate }) {
  return {
    ...candidate, shape, use: 'greenspace',
    fence: { type: 'MultiLineString', coordinates: lines(shape.getBoundary()).map(ring => ring.getCoordinates().map(xy)) },
  };
}

export function describePlazaCandidates(candidates, radius, findClear) {
  return candidates.map(({ shape, streetSidewalk, walkableShape, ...candidate }) => {
    const clearAreas = candidate.use === 'plaza' ? polygons((walkableShape ?? shape).buffer(-radius)) : [];
    if (walkableShape) clearAreas.sort((a, b) => b.getArea() - a.getArea());
    const waiting = clearAreas.map(area => area.getInteriorPoint()).find(at => findClear(at));
    const sidewalkCenter = streetSidewalk.buffer(-radius);
    const streetSidewalkAccessible = polygons(sidewalkCenter)
      .some(area => findClear(area.getInteriorPoint()));
    return {
      ...candidate, area: shape.getArea(), geometry: write(shape),
      robotAccessible: Boolean(waiting), waitingPoint: waiting ? xy(waiting.getCoordinate()) : null,
      streetSidewalk: write(streetSidewalk), streetSidewalkAccessible,
    };
  });
}
