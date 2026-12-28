import {
  areaTolerance, cleanArea, empty, cleanPoints, intersection, overlayGuard, polygon, polygonal,
  polygons, spatialIndex, subtract, union
} from './geometry.js';

export function areaRegions(input, source, bounds, problems, inset = 0, holes = []) {
  return input.flatMap((raw, index) => {
    if (!raw.length) return [];
    const points = cleanPoints(raw);
    let shape = polygon(points, holes[index]?.map(cleanPoints));
    if (shape.isEmpty() || !shape.isValid() || shape.getArea() <= areaTolerance) {
      shape = shape.buffer(0);
      problems.push({ source, index, action: shape.isEmpty() ? 'dropped' : 'repaired' });
    }
    if (shape.isEmpty()) return [];
    if (inset > 0) shape = shape.buffer(inset);
    return polygons(intersection(shape, bounds)).map(shape => ({ shape, index }));
  });
}

// Partition a district-scale overlay into indexed connected polygons for repeated queries.
export function masked(geometry, exclusions, guard = overlayGuard) {
  if (geometry.isEmpty()) return empty;
  const mask = guard && !exclusions.isEmpty() ? exclusions.buffer(guard) : exclusions;
  const find = spatialIndex(polygons(mask));
  return cleanArea(union(polygons(geometry).map(shape => polygonal(subtract(shape, union(find(shape)))))));
}

export function maskedSequential(geometry, exclusions, guard = 0) {
  return exclusions.reduce((remaining, exclusion) => exclusion.isEmpty() ? remaining : masked(remaining, exclusion, guard), geometry);
}
