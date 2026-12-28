import { angularBuffer, cleanArea, intersection, polygons, spatialIndex, subtract, union } from '../geometry/geometry.js';

// A minimum usable interior, independently of the upstream subdivision target.
// Narrow remnants can arise when the metric carriageway clips an original lot.
export const buildingFootprintLimits = { area: 30, halfWidth: 1.6, coreArea: 2 };

function usable(shape) {
  return shape.getArea() >= buildingFootprintLimits.area &&
    shape.buffer(-buildingFootprintLimits.halfWidth).getArea() >= buildingFootprintLimits.coreArea;
}

export function refineHabitableFootprints(records, water) {
  const findWater = spatialIndex(polygons(water));
  const land = records.flatMap(record => polygons(cleanArea(subtract(record.shape, union(findWater(record.shape)))))
    .map(shape => ({ ...record, shape })));
  const viable = land.filter(record => usable(record.shape));
  const remnants = land.filter(record => !usable(record.shape));
  const findRemnants = spatialIndex(remnants, record => record.shape);
  const remaining = new Set(remnants);
  const unmatched = [];
  // Combine adjacent small pieces into a usable building when their actual
  // footprint edges touch. No new footprint is created across an alley.
  for (const record of remnants) {
    if (!remaining.delete(record)) continue;
    const group = [record];
    for (let i = 0; i < group.length; i++) {
      for (const neighbor of findRemnants(group[i].shape, 0.02)) {
        if (!remaining.has(neighbor)) continue;
        if (intersection(group[i].shape.getBoundary(), neighbor.shape.getBoundary()).getLength() < 1.6) continue;
        remaining.delete(neighbor);
        group.push(neighbor);
      }
    }
    const combined = polygons(cleanArea(union(group.map(piece => piece.shape))));
    if (combined.length !== 1) { unmatched.push(...group); continue; }
    const merged = { ...record, shape: combined[0] };
    if (usable(merged.shape)) viable.push(merged);
    else unmatched.push(merged);
  }
  const find = spatialIndex(viable, record => record.shape);
  for (const record of unmatched) {
    // Consolidate remaining directly abutting pieces into a neighboring
    // usable footprint, preferring the longest shared wall.
    const adjacent = find(record.shape, 0.02).map(other => ({
      other, contact: intersection(record.shape.getBoundary(), other.shape.getBoundary()).getLength(),
    })).filter(candidate => candidate.contact >= 2).sort((a, b) => b.contact - a.contact);
    for (const { other } of adjacent) {
      const merged = polygons(cleanArea(union([other.shape, record.shape])));
      if (merged.length !== 1 || !usable(merged[0])) continue;
      other.shape = merged[0];
      break;
    }
  }
  return viable.flatMap(record => {
    const core = cleanArea(angularBuffer(record.shape, -buildingFootprintLimits.halfWidth));
    const opened = cleanArea(intersection(record.shape, angularBuffer(core, buildingFootprintLimits.halfWidth)));
    // Preserve the original outline where the opening only removes minor corner detail.
    const parts = opened.getArea() >= record.shape.getArea() * 0.95 ? [record.shape] : polygons(opened);
    return parts.filter(usable).map(shape => ({ ...record, shape }));
  });
}
