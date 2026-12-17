import { laneWidth, lanesPerDirection, metricRoadWidths, sidewalkWidth } from '../mapgenerator-profiles.js';
import { cleanArea, intersection, lines, offsetLine, point, polygons, spatialIndex, streetBuffer, subtract, union, write } from './geometry.js';

export function reserveStreetCorridors(buildings, streets, widths) {
  const corridors = Object.entries(streets).flatMap(([kind, routes]) =>
    routes.map(route => streetBuffer(route, widths[kind] / 2 + sidewalkWidth + 0.005)));
  const find = spatialIndex(corridors);
  return buildings.flatMap(record => {
    const available = subtract(record.shape, union(find(record.shape)));
    return polygons(cleanArea(available)).filter(shape => shape.getArea() >= 12)
      .map(shape => ({ ...record, shape }));
  });
}

export function metricRoadDisplay(streets, byKind, pavement, junctions, crossings, widthAt, bounds, water) {
  const interruptions = [
    ...junctions.map(({ at }) => point(at).buffer(widthAt(at) / 2 + 1.5)),
    ...crossings.map(({ shape }) => shape.buffer(0.2)),
  ];
  const findIntersection = spatialIndex(interruptions);
  const center = [], separators = [];
  for (const [kind, routes] of Object.entries(streets)) {
    for (const route of routes) {
      const conflicts = findIntersection(route, lanesPerDirection[kind] * laneWidth);
      const junctionMask = union(conflicts.filter(shape =>
        route.isWithinDistance(shape, lanesPerDirection[kind] * laneWidth)));
      const laneSurface = streetBuffer(route, metricRoadWidths[kind] / 2 - 0.325);
      const offsets = [-0.13, 0.13];
      for (let i = 1; i < lanesPerDirection[kind]; i++) offsets.push(-i * laneWidth, i * laneWidth);
      for (const offset of offsets) {
        const curve = offsetLine(route, offset);
        if (curve.isEmpty()) continue;
        const clipped = lines(intersection(curve, bounds))
          .flatMap(part => lines(intersection(part, laneSurface)));
        const plain = junctionMask.isEmpty() ? clipped : clipped.flatMap(part => lines(subtract(part, junctionMask)));
        const group = Math.abs(offset) < laneWidth ? center : separators;
        group.push(...plain.filter(part => part.getLength() > 0.5)
          .map(part => part.getCoordinates().map(({ x, y }) => [x, y])));
      }
    }
  }
  return {
    pavement: write(cleanArea(pavement)), interior: write(cleanArea(pavement.buffer(-0.325))),
    overWater: write(cleanArea(intersection(pavement, water))),
    byKind: Object.fromEntries(Object.entries(byKind).map(([kind, shape]) => [kind, write(cleanArea(shape))])),
    markings: {
      center: { type: 'MultiLineString', coordinates: center },
      separators: { type: 'MultiLineString', coordinates: separators },
    },
  };
}
