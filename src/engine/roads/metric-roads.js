import { hasMedian, laneWidth, lanesPerDirection, medianWidth, metricRoadWidths, sidewalkWidth } from '../../city/mapgenerator-profiles.js';
import { cleanArea, intersection, lines, offsetLine, point, polygons, spatialIndex, xy, streetBuffer, subtract, union, write } from '../../city/semantics/geometry.js';

export function reserveStreetCorridors(buildings, streets, widths, explicitCorridors) {
  const corridors = explicitCorridors ?? Object.entries(streets).flatMap(([kind, routes]) =>
    routes.map(route => streetBuffer(route, widths[kind] / 2 + sidewalkWidth + 0.005)));
  const find = spatialIndex(corridors);
  return buildings.flatMap(record => {
    const available = subtract(record.shape, union(find(record.shape)));
    return polygons(cleanArea(available)).filter(shape => shape.getArea() >= 12)
      .map(shape => ({ ...record, shape }));
  });
}

export function avenueMedians(streets, junctions, crossings, widthAt, pavement, water) {
  const openings = spatialIndex([
    ...junctions.map(({ at }) => point(at).buffer(widthAt(at) / 2 + 2.2)),
    ...crossings.map(({ strip }) => strip.buffer(0.5)),
  ]);
  const planting = [];
  const medianRoutes = Object.entries(streets).filter(([kind]) => hasMedian(kind)).flatMap(([, routes]) => routes);
  const pieces = medianRoutes.flatMap(route => {
    const shape = streetBuffer(route, medianWidth / 2);
    return polygons(cleanArea(subtract(shape, union(openings(shape)))));
  });
  const median = cleanArea(subtract(intersection(union(pieces), pavement), water));
  const sampleIndex = spatialIndex(polygons(median));
  for (const route of medianRoutes) {
    const points = route.getCoordinates().map(xy);
    let station = 4;
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1], [endX, endY] = points[i];
      const length = Math.hypot(endX - x, endY - y);
      while (station < length) {
        const at = [x + (endX - x) * station / length, y + (endY - y) * station / length];
        const site = point(at);
        if (sampleIndex(site).some(shape => shape.covers(site) && shape.getBoundary().distance(site) >= 0.35)) planting.push(at);
        station += 10;
      }
      station -= length;
    }
  }
  return { median, planting };
}

export function metricRoadDisplay(streets, byKind, pavement, junctions, crossings, widthAt, bounds, water) {
  const interruptions = [
    ...junctions.map(({ at }) => point(at).buffer(widthAt(at) / 2 + 1.5)),
    ...crossings.map(({ shape }) => shape.buffer(0.2)),
  ];
  const findIntersection = spatialIndex(interruptions);
  const center = [], separators = [], oneWayArrows = [];
  for (const [kind, routes] of Object.entries(streets)) {
    for (const route of routes) {
      if (kind === 'oneway') {
        let station = 9;
        const points = route.getCoordinates().map(xy);
        for (let i = 1; i < points.length; i++) {
          const [x, y] = points[i - 1], [endX, endY] = points[i];
          const length = Math.hypot(endX - x, endY - y);
          while (station < length) {
            const tangent = [(endX - x) / length, (endY - y) / length];
            const at = [x + tangent[0] * station, y + tangent[1] * station];
            const p = point(at);
            if (bounds.covers(p) && !findIntersection(p, 2.5).some(shape => shape.isWithinDistance(p, 2.5))) {
              const project = (s, d) => [at[0] + tangent[0] * s - tangent[1] * d,
                at[1] + tangent[1] * s + tangent[0] * d];
              oneWayArrows.push([project(-1.1, 0), project(1.1, 0)],
                [project(0.35, -0.55), project(1.1, 0), project(0.35, 0.55)]);
            }
            station += 18;
          }
          station -= length;
        }
        continue;
      }
      const conflicts = findIntersection(route, lanesPerDirection[kind] * laneWidth);
      const junctionMask = union(conflicts.filter(shape =>
        route.isWithinDistance(shape, lanesPerDirection[kind] * laneWidth)));
      const laneSurface = streetBuffer(route, metricRoadWidths[kind] / 2 - 0.325);
      const offsets = hasMedian(kind) ? [] : [-0.13, 0.13];
      for (let i = 1; i < lanesPerDirection[kind]; i++) {
        const divider = i * laneWidth + (hasMedian(kind) ? medianWidth / 2 : 0);
        offsets.push(-divider, divider);
      }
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
      oneWayArrows: { type: 'MultiLineString', coordinates: oneWayArrows },
    },
    oneWayRoutes: (streets.oneway ?? []).map(write),
  };
}
