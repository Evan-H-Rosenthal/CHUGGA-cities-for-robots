import { seededRandom } from '../../streets/geometry.js';
import { containsPoint, edges, line, nearPoint, point, polygons, seam, spatialIndex, write, xy } from './geometry.js';

const standOff = 0.03;
const publicStep = 0.55;
const roles = {
  residential: ['residential'],
  office: ['office'],
  'mixed-use': ['commercial', 'residential'],
};

const offset = (at, direction, distance) => at.map((value, axis) => value + direction[axis] * distance);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function chooseEntrances(sites, use, large, area) {
  const requested = large ? Array(area >= 2200 ? 3 : 2).fill(roles[use][0]) : roles[use];
  const selected = [];
  const rank = { street: 0, plaza: 1, courtyard: 2 };
  for (const role of requested) {
    const available = sites.filter(site => selected.every(other => distance(site.threshold, other.threshold) >= (large ? 5 : 2.5)));
    available.sort((a, b) => {
      const preference = site => rank[site.access] + (selected.some(other => other.wall === site.wall) ? 0.4 : 0);
      return preference(a) - preference(b) || a.centerOffset - b.centerOffset;
    });
    const site = available.find(site => site.ground.covers(line([site.landingStart, site.landing])));
    if (site) selected.push({ ...site, serves: [role] });
  }
  if (use === 'mixed-use' && selected.length === 1) selected[0].serves = roles[use];
  return selected;
}

export function planBuildingEntrances(records, blocks, pedestrian, curbs, plazaGroups, seed) {
  const findBlocks = spatialIndex(blocks, block => block.shape);
  const findCurbs = spatialIndex(curbs);
  const findPlazas = spatialIndex(plazaGroups.flatMap(({ shapes }) =>
    shapes.map(shape => ({ shape, contains: containsPoint(shape) }))), plaza => plaza.shape);
  const findSidewalk = spatialIndex(polygons(pedestrian).map(shape => ({
    shape, contains: containsPoint(shape),
  })), sidewalk => sidewalk.shape);

  return records.map(({ shape, index }, id) => {
    const area = shape.getArea();
    const center = shape.getInteriorPoint();
    const block = findBlocks(center).find(candidate => candidate.shape.covers(center));
    const large = area >= 750 || (area >= 300 && block && area >= block.shape.getArea() * 0.42);
    const roll = seededRandom(seed + ':building-use:' + index)();
    const nearStreet = findCurbs(shape, 24).some(curb => curb.isWithinDistance(shape, 24));
    const officeShare = large ? (nearStreet ? 0.55 : 0.3) : area >= 300 && nearStreet ? 0.15 : 0;
    const mixedShare = large ? 0 : area < 180 ? (nearStreet ? 0.25 : 0.12) : (nearStreet ? 0.68 : 0.6);
    const use = roll < officeShare ? 'office' : roll < officeShare + mixedShare ? 'mixed-use' : 'residential';

    const buildingContains = containsPoint(shape);
    const sites = edges(shape.getBoundary()).flatMap((wall, wallIndex) => {
      const length = wall.getLength();
      if (length < 1.5) return [];
      const a = xy(wall.getStartPoint().getCoordinate());
      const b = xy(wall.getEndPoint().getCoordinate());
      const tangent = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      const mid = offset(a, tangent, length / 2);
      const normal = [-tangent[1], tangent[0]];
      const outward = buildingContains(point(offset(mid, normal, seam))) ? normal.map(value => -value) : normal;
      const count = Math.min(10, Math.max(1, Math.floor(length / 3)));
      return Array.from({ length: count }, (_, i) => {
        const fraction = (i + 0.5) / count;
        const threshold = offset(a, tangent, length * fraction);
        const landingStart = offset(threshold, outward, standOff);
        const landing = offset(threshold, outward, publicStep);
        const near = point(landingStart);
        const at = point(landing);
        const sidewalk = findSidewalk(at).find(item => item.contains(at) && item.contains(near));
        if (!sidewalk) return null;
        sidewalk.public ??= findCurbs(sidewalk.shape, 3 * seam)
          .some(curb => curb.isWithinDistance(sidewalk.shape, 3 * seam));
        if (!sidewalk.public) return null;

        const facesPlaza = findPlazas(at, standOff).some(plaza => plaza.contains(at) || plaza.shape.distance(at) <= standOff);
        const nearbyStreet = !facesPlaza && findCurbs(at, 8).some(curb => {
          const [, curbPoint] = nearPoint(at, curb);
          const reach = distance(landing, curbPoint);
          if (reach > 8 || reach <= 3 * seam) return false;
          const facing = curbPoint.reduce((sum, value, axis) => sum + (value - landing[axis]) * outward[axis], 0);
          if (facing < 0.45 * reach) return false;
          const insideCurb = curbPoint.map((value, axis) => value + (landing[axis] - value) * 3 * seam / reach);
          return sidewalk.shape.covers(line([landing, insideCurb]));
        });
        const access = facesPlaza ? 'plaza' : nearbyStreet ? 'street' : 'courtyard';
        return { wall: wallIndex, centerOffset: Math.abs(fraction - 0.5), threshold, outward, landingStart, landing,
          ground: sidewalk.shape, access, door: [offset(threshold, tangent, -0.55), offset(threshold, tangent, 0.55)] };
      }).filter(Boolean);
    });
    return {
      id: id + 1, sourceBuildingIndex: index, blockIndex: block?.index ?? null, area, geometry: write(shape),
      use, groundFloorUse: roles[use][0], upperFloorUse: roles[use].at(-1),
      doors: chooseEntrances(sites, use, large, area),
    };
  });
}

export function describeBuildingEntrances(buildings, curbs, radius, findClear) {
  const findCurbs = spatialIndex(curbs);
  const sidewalkConnections = new Map();
  function reachesStreet(component) {
    if (!sidewalkConnections.has(component.id)) {
      const reach = radius + 0.35;
      sidewalkConnections.set(component.id, findCurbs(component.shape, reach)
        .some(curb => curb.isWithinDistance(component.shape, reach)));
    }
    return sidewalkConnections.get(component.id);
  }
  return buildings.map(({ doors, ...building }) => ({
    ...building,
    accessStatus: doors.length ? 'public-entrance' : 'no-public-entrance',
    entrances: doors.map(({ ground, landingStart, threshold, outward, access, door, serves }, i) => {
      let deliveryPoint = null;
      let robotComponent = null;
      // A delivery target is an outdoor robot pose. The door threshold stays on the original facade.
      for (const step of [0.15, 0.4, 0.75, 1.2]) {
        const at = offset(threshold, outward, radius + step);
        const component = findClear(point(at));
        if (!component || !reachesStreet(component) || !ground.covers(line([landingStart, at]))) continue;
        deliveryPoint = at;
        robotComponent = component.id;
        break;
      }
      return { id: i + 1, threshold, outward, access, door, serves, deliveryPoint, robotComponent,
        robotAccessible: deliveryPoint !== null };
    }),
  }));
}
