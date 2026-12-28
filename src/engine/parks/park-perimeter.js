import { cleanArea, intersection, lines, spatialIndex, subtract, union, xy } from '../geometry/geometry.js';

export const parkSidewalkWidth = 2.4;

export function fencePark(reserve, entrances, bounds) {
  const openings = entrances.map(({ transition }) => transition.buffer(0.02));
  const nearby = spatialIndex(openings);
  const boundary = lines(reserve.getBoundary());
  const fence = boundary.flatMap(ring => lines(subtract(ring, union(nearby(ring)))));
  // Match the visible fence width and reserve the entire gate opening for passage.
  const barrier = union(boundary.map(ring => {
    const band = ring.buffer(0.225);
    return subtract(band, union(nearby(band)));
  }));
  return {
    barrier: cleanArea(intersection(barrier, bounds)),
    linework: { type: 'MultiLineString', coordinates: fence.map(ring => ring.getCoordinates().map(xy)) },
  };
}
