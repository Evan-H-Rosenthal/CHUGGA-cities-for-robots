import { angularBuffer, cleanArea, intersection, polygons, seam, spatialIndex, subtract, union, write, xy } from './geometry.js';

const perimeterWidth = 2.25;
const minimumPocketRadius = 1.1;
const minimumPocketArea = 32;

export function findPlazaCandidates(blocks, buildings, pedestrian, curbs) {
  const findBuildings = spatialIndex(polygons(buildings));
  const findPedestrian = spatialIndex(polygons(pedestrian));
  const findCurbs = spatialIndex(curbs);

  return blocks.flatMap(({ shape: block, index: blockIndex }) => {
    if (!findBuildings(block).some(building => intersection(block, building).getArea() > 1)) return [];
    const groundParts = findPedestrian(block).flatMap(shape => polygons(intersection(shape, block)));

    return groundParts.flatMap(ground => {
      // Keep the existing sidewalk outside the marked interior, including along facades.
      const inset = angularBuffer(ground, -perimeterWidth);
      const core = angularBuffer(inset, -minimumPocketRadius);
      if (core.isEmpty()) return [];
      const shapes = polygons(cleanArea(intersection(inset, angularBuffer(core, minimumPocketRadius))))
        .filter(shape => shape.getArea() >= minimumPocketArea);
      if (!shapes.length) return [];

      const outside = cleanArea(subtract(ground, union(shapes)));
      const frontages = findCurbs(ground, 3 * seam).filter(curb => curb.distance(ground) <= 3 * seam);
      return [{ blockIndex, ground, outside, frontages, shapes }];
    });
  });
}

export function describePlazaCandidates(groups, radius) {
  const candidates = [];
  for (const { blockIndex, ground, outside, frontages, shapes } of groups) {
    const withSidewalk = shape => frontages.some(curb => curb.distance(shape) <= radius + 0.4);
    const accessible = polygons(ground.buffer(-radius)).filter(withSidewalk);
    // Check circulation with every candidate interior on this block component treated as an obstacle.
    const clearPerimeter = polygons(outside.buffer(-radius)).filter(withSidewalk);
    for (const shape of shapes) {
      const waitingAreas = accessible.flatMap(clear => polygons(intersection(shape, clear)))
        .sort((a, b) => b.getArea() - a.getArea());
      const waitingPoint = waitingAreas[0]?.getInteriorPoint();
      const perimeter = cleanArea(intersection(outside, angularBuffer(shape, perimeterWidth)));
      const loop = shape.buffer(radius + 0.08).getExteriorRing();
      const perimeterAccessible = clearPerimeter.some(clear => clear.covers(loop));
      candidates.push({
        id: candidates.length + 1, blockIndex, area: shape.getArea(), geometry: write(shape),
        robotAccessible: Boolean(waitingPoint), waitingPoint: waitingPoint ? xy(waitingPoint.getCoordinate()) : null,
        perimeter: write(perimeter), perimeterAccessible,
      });
    }
  }
  return candidates;
}
