import { angularBuffer, cleanArea, intersection, polygons, seam, spatialIndex, subtract, union, write, xy } from './geometry.js';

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

      const outside = cleanArea(subtract(ground, union(shapes)));
      return [{ blockIndex, ground, outside, sidewalk, frontages, shapes }];
    });
  });
}

export function describePlazaCandidates(groups, radius) {
  const candidates = [];
  for (const { blockIndex, ground, outside, sidewalk, frontages, shapes } of groups) {
    const withSidewalk = shape => frontages.some(curb => curb.distance(shape) <= radius + 0.4);
    const accessible = polygons(ground.buffer(-radius)).filter(withSidewalk);
    // Check the public frontage with every candidate interior treated as closed.
    const clearSidewalk = polygons(outside.buffer(-radius)).filter(withSidewalk);
    for (const shape of shapes) {
      const waitingAreas = accessible.flatMap(clear => polygons(intersection(shape, clear)))
        .sort((a, b) => b.getArea() - a.getArea());
      const waitingPoint = waitingAreas[0]?.getInteriorPoint();
      const streetSidewalk = cleanArea(intersection(sidewalk, angularBuffer(shape, sidewalkWidth + seam)));
      const sidewalkCenter = streetSidewalk.buffer(-radius);
      const streetSidewalkAccessible = clearSidewalk.some(clear => intersection(clear, sidewalkCenter).getArea() > 0.01);
      candidates.push({
        id: candidates.length + 1, blockIndex, area: shape.getArea(), geometry: write(shape),
        robotAccessible: Boolean(waitingPoint), waitingPoint: waitingPoint ? xy(waitingPoint.getCoordinate()) : null,
        streetSidewalk: write(streetSidewalk), streetSidewalkAccessible,
      });
    }
  }
  return candidates;
}
