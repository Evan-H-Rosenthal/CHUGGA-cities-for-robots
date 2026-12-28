import { cleanArea, intersection, point, polygons, spatialIndex, subtract, union, write, xy } from '../geometry/geometry.js';

// Overlapping lanes at a real graph junction are intentional. Report residual
// overlaps beyond its intersection envelope and actual gaps in the paved graph.
export function inspectCivicSurfaces(graph, centers, expanded, pavement, bounds) {
  if (!graph || !expanded) return null;
  const district = intersection(bounds, union(centers.filter(center => center.upstream)
    .map(center => center.shape.buffer(center.accessRadius - center.radius + 55))));
  const profiles = expanded.profiles.filter(profile => profile.shape.intersects(district));
  const findProfile = spatialIndex(profiles, profile => profile.pavement);
  const junctionOpenings = spatialIndex(graph.junctions.map(junction => {
    const at = point([junction.at.x, junction.at.y]);
    const width = Math.max(6.1, ...findProfile(at, 0.3).map(profile => profile.widthForCrossing));
    return at.buffer(width * 0.9 + 2);
  }));
  const surfaceOverlaps = [], uncoveredCenterlines = [];
  const paddedPavement = pavement.buffer(0.03);
  for (const profile of profiles) {
    for (const other of findProfile(profile.pavement)) {
      if (other === profile || other.id <= profile.id) continue;
      const shared = intersection(intersection(profile.pavement, other.pavement), district);
      if (shared.getArea() < 0.5) continue;
      const remaining = cleanArea(subtract(shared, union(junctionOpenings(shared))));
      for (const part of polygons(remaining)) if (part.getArea() >= 0.5)
        surfaceOverlaps.push({ roads: [profile.id, other.id], area: part.getArea(), geometry: write(part), at: xy(part.getInteriorPoint().getCoordinate()) });
    }
    const gap = subtract(intersection(profile.shape, district), paddedPavement);
    if (gap.getLength() > 0.15) uncoveredCenterlines.push({ road: profile.id, length: gap.getLength(), geometry: write(gap) });
  }
  return { ...graph, surfaceOverlaps, uncoveredCenterlines };
}
