import { seededRandom } from '../geometry/street-vectors.js';
import { cleanArea, intersection, polygons, spatialIndex, subtract, union, write } from '../geometry/geometry.js';

// A radial block is buildable only after the actual lane surfaces and sidewalk
// corridors have been allocated. Keep the original engine's footprints first.
export function radialBuildingSites(blocks, centers, exclusions, corridors, water) {
  const districts = centers.filter(center => center.rebuiltGraph);
  if (!districts.length) return [];
  const findCorridors = spatialIndex(corridors);
  const findExclusions = spatialIndex(polygons(exclusions));
  return blocks.flatMap(({ shape, index }) => {
    if (!districts.some(center => shape.isWithinDistance(center.shape, center.transitionRadius - center.radius + 24))) return [];
    if (!water.isEmpty() && shape.isWithinDistance(water, 0.25)) return [];
    const land = cleanArea(subtract(shape, union(findExclusions(shape))));
    if (land.getArea() < shape.getArea() * 0.85) return [];
    const footprint = cleanArea(subtract(land.buffer(-2.6), union(findCorridors(land))));
    const suitable = polygons(footprint).filter(part => part.getArea() >= 65 && !part.buffer(-2.75).isEmpty());
    return suitable.length ? [{ index, land, footprints: suitable }] : [];
  });
}

export function fillVacantRadialBlocks(sites, buildings, seed, vacancy, nextIndex) {
  const findBuildings = spatialIndex(buildings, record => record.shape);
  const additions = [];
  for (const [i, site] of sites.entries()) {
    // Whole vacant blocks only. Existing alleys, setbacks and plaza candidates
    // in already developed blocks remain available for the original planner.
    const existing = union(findBuildings(site.land).map(record => record.shape));
    if (intersection(site.land, existing).getArea() > 0.05) continue;
    const random = seededRandom(seed + ':radial-block:' + site.index + ':' + i);
    if (random() < vacancy || site.land.getArea() >= 750 && random() < 0.12) continue;
    for (const shape of site.footprints) additions.push({ shape, index: nextIndex + additions.length, radialInfill: true });
  }
  return additions;
}

export function describeRadialSites(sites) {
  return {
    blockCount: sites.length,
    area: sites.reduce((total, site) => total + site.footprints.reduce((sum, shape) => sum + shape.getArea(), 0), 0),
    geometry: write(union(sites.flatMap(site => site.footprints))),
  };
}
