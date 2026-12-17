
import {
  areaTolerance, cleanArea, cleanPoints, containsPoint, intersection, line, lines, localPolygons, nearPoint, point, polygon,
  polygonal, polygons, seam,
  segmentIntersection, spatialIndex, subtract, union, xy,
} from './geometry.js';

const advance = (p, direction, length) => [p[0] + direction[0] * length, p[1] + direction[1] * length];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const along = (p, origin, direction) => (p[0] - origin[0]) * direction[0] + (p[1] - origin[1]) * direction[1];

export const parkPathWidth = 3;

export function parkNetwork(minor, reserve, pedestrian, bounds, width = parkPathWidth) {
  const parkParts = polygons(reserve);
  const findParks = spatialIndex(parkParts);
  const centerlines = lines(union(minor.flatMap(shape => findParks(shape)
    .flatMap(park => lines(intersection(shape, park))))))
    .filter(shape => shape.getLength() > 0.15);
  const smallPark = width < parkPathWidth;
  const sidewalkParts = polygons(pedestrian);
  const findSidewalk = spatialIndex(sidewalkParts);
  const entrances = [];
  const spurs = [];
  for (const path of centerlines) {
    const ends = [path.getStartPoint(), path.getEndPoint()];
    for (const [i, end] of ends.entries()) {
      const park = findParks(end, seam).find(region => region.distance(end) <= seam);
      if (!park || park.getBoundary().distance(end) > (smallPark ? seam : width)) continue;
      const from = xy(end.getCoordinate());
      let landingRay;
      if (smallPark) {
        const adjacent = xy(path.getCoordinateN(i === 0 ? 1 : path.getNumPoints() - 2));
        const length = distance(from, adjacent);
        if (length <= 1e-6) continue;
        const outward = from.map((value, axis) => (value - adjacent[axis]) / length);
        landingRay = line([from, advance(from, outward, 9)]);
      }
      const nearest = findSidewalk(end, 8).map(sidewalk => ({ sidewalk, distance: sidewalk.distance(end) }))
        .filter(item => item.distance <= 8).sort((a, b) => a.distance - b.distance);
      for (const { sidewalk } of nearest) {
        const [, threshold] = nearPoint(end, sidewalk);
        if (entrances.some(entry => distance(entry.threshold, threshold) < width)) break;
        const usable = sidewalk.buffer(-0.85);
        if (usable.isEmpty()) continue;
        // Carry the small-park entrance tangent across the fence to avoid a kink at the gate.
        const landing = landingRay ? intersection(landingRay, usable) : usable;
        if (landingRay && landing.getLength() <= seam) continue;
        const [, to] = nearPoint(landingRay ? end : point(threshold), landing);
        if (distance(to, from) > 9) continue;
        const centerline = line([from, to]);
        const spur = centerline.buffer(smallPark ? width / 2 + 0.2 : width / 2);
        const surfaces = intersection(union([park, sidewalk]).buffer(seam), bounds);
        if (subtract(centerline, surfaces).getLength() > seam ||
            intersection(spur, park).getArea() < width / 3) continue;
        spurs.push(spur);
        // Both probes are on their respective surfaces, away from the transition when possible.
        const pathProbe = xy(path.getLength() > 2
          ? path.intersection(end.buffer(2)).getInteriorPoint().getCoordinate()
          : path.getInteriorPoint().getCoordinate());
        entrances.push({ kind: 'direct', threshold, centerline: [from, to], pathProbe, sidewalkProbe: to,
          transition: polygonal(intersection(spur, surfaces)) });
        break;
      }
    }
  }
  const mouths = smallPark ? centerlines.flatMap(shape =>
    [shape.getStartPoint(), shape.getEndPoint()].filter(end =>
      findParks(end, seam).some(park => park.getBoundary().distance(end) <= seam))
      .map(end => end.buffer(width / 2 + 0.3))) : [];
  const buffers = centerlines.map(shape => shape.buffer(width / 2)).concat(spurs, mouths);
  const findBuffers = spatialIndex(buffers);
  const paths = cleanArea(union(parkParts.map(park => polygonal(intersection(park, union(findBuffers(park)))))));
  return { centerlines, entrances, paths };
}

function intersectionLegs(roads, paved) {
  const segments = [];
  let route = 0;
  for (const points of Object.values(roads).flat()) {
    const coords = cleanPoints(points);
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1], b = coords[i];
      const length = distance(a, b);
      if (length < 0.01) continue;
      segments.push({ index: segments.length, route, step: i, a, b, shape: line([a, b]),
        direction: [(b[0] - a[0]) / length, (b[1] - a[1]) / length] });
    }
    route++;
  }
  const find = spatialIndex(segments, item => item.shape);
  if (paved.isEmpty()) return [];
  const onRoad = containsPoint(paved);
  const byCell = new Map();
  const junctions = [];
  for (const leg of segments) {
    for (const other of find(leg.shape)) {
      if (other.index <= leg.index || (other.route === leg.route && Math.abs(other.step - leg.step) <= 1)) continue;
      const [ux, uy] = leg.direction;
      const [vx, vy] = other.direction;
      if (Math.abs(ux * vy - uy * vx) < 0.4) continue;
      const at = segmentIntersection(leg, other);
      if (!at) continue;
      const site = point(at);
      if (!onRoad(site)) continue;
      const cell = at.map(x => Math.floor(x / 1.25));
      let junction;
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          junction ??= byCell.get([cell[0] + i, cell[1] + j].join())
            ?.find(item => distance(item.at, at) < 1.25);
        }
      }
      if (!junction) {
        junction = { at, directions: [], approaches: [] };
        const key = cell.join();
        if (!byCell.has(key)) byCell.set(key, []);
        byCell.get(key).push(junction);
        junctions.push(junction);
      }
      for (const { direction } of [leg, other]) {
        if (junction.directions.every(d => Math.abs(d[0] * direction[0] + d[1] * direction[1]) < 0.985)) {
          junction.directions.push(direction);
        }
      }
      for (const endpoint of [leg.a, leg.b, other.a, other.b]) {
        const length = distance(at, endpoint);
        if (length <= 0.04) continue;
        const direction = [(endpoint[0] - at[0]) / length, (endpoint[1] - at[1]) / length];
        if (junction.approaches.every(d => d[0] * direction[0] + d[1] * direction[1] < 0.985)) {
          junction.approaches.push(direction);
        }
      }
    }
  }
  return junctions;
}

function linkedCrossing(center, direction, findRoad, findPedestrian, findPaths, bounds, maxSpan) {
  const normal = [-direction[1], direction[0]];
  const reach = maxSpan === 8 ? 10 : maxSpan + 2;
  const ray = line([advance(center, normal, -reach), advance(center, normal, reach)]);
  const road = findRoad(center).find(shape => shape.covers(point(center)));
  if (!road) return;
  const slice = lines(intersection(ray, road)).map(shape =>
    shape.getCoordinates().map(p => along(xy(p), center, normal)).sort((a, b) => a - b))
    .find(samples => samples[0] <= 0 && samples.at(-1) >= 0);
  if (!slice || slice[0] > -0.35 || slice.at(-1) < 0.35 || slice.at(-1) - slice[0] > maxSpan) return;

  const sides = [slice[0], slice.at(-1)];
  const curbs = sides.map(offset => advance(center, normal, offset));
  const probes = sides.map(offset => advance(center, normal, offset + Math.sign(offset) * 1.15));
  const landings = probes.map(probe => {
    const at = point(probe);
    const pedestrian = findPedestrian(at).find(shape => shape.covers(at));
    if (pedestrian) return { kind: 'pedestrian', shape: pedestrian };
    const path = findPaths(at).find(shape => shape.covers(at));
    if (path) return { kind: 'park-path', shape: path };
  });
  if (landings.some(landing => !landing) || landings.every(landing => landing.kind === 'park-path')) return;

  const widths = landings.some(landing => landing.kind === 'park-path') ? [1.35, 0.95, 0.8] : [1.35, 0.95];
  for (const halfWidth of widths) {
    const strip = polygon([
      advance(probes[0], direction, -halfWidth), advance(probes[1], direction, -halfWidth),
      advance(probes[1], direction, halfWidth), advance(probes[0], direction, halfWidth),
    ]);
    if (!bounds.getEnvelopeInternal().contains(strip.getEnvelopeInternal())) continue;
    const shape = polygonal(intersection(strip, road));
    const connectedArea = shape.getArea() + union(landings.map(landing => intersection(strip, landing.shape))).getArea();
    if (strip.getArea() - connectedArea > 0.035) continue;
    const crossingParts = polygons(shape);
    if (crossingParts.length !== 1 || shape.getArea() < 1) continue;
    const ends = landings.map((landing, i) => ({
      kind: landing.kind, curb: curbs[i], probe: probes[i],
      ramp: { point: curbs[i], towardCrossing: advance([0, 0], normal, i ? -1 : 1) },
    }));
    return { shape, strip, center, centerline: curbs, ends, width: halfWidth * 2 };
  }
}

export function roadCrossings(roads, pavement, pedestrian, paths, bounds, widthAt) {
  const maxSpan = widthAt ? 21 : 8;
  const findRoad = localPolygons(pavement, widthAt ? maxSpan + 3 : undefined);
  const findPedestrian = spatialIndex(polygons(pedestrian));
  const findPaths = spatialIndex(polygons(paths));
  const junctions = intersectionLegs(roads, pavement);
  const crossings = [];
  const placed = new Map();
  let candidateLegs = 0;
  for (const { at, directions } of junctions) {
    const start = widthAt ? widthAt(at) / 2 + 1.65 : 0;
    const offsets = widthAt ? [start, start + 1.5, start + 3] : [4, 6, 8, 2.8, 0];
    for (const direction of directions) {
      for (const sign of [-1, 1]) {
        candidateLegs++;
        for (const offset of offsets) {
          const center = advance(at, direction, sign * offset);
          const crossing = linkedCrossing(center, direction, findRoad, findPedestrian, findPaths, bounds, maxSpan);
          if (!crossing || (offset === 0 && crossing.ends.every(end => end.kind === 'pedestrian'))) continue;
          const [x, y] = center.map(n => Math.floor(n / 14));
          const nearby = [];
          for (let i = x - 1; i <= x + 1; i++) {
            for (let j = y - 1; j <= y + 1; j++) nearby.push(...(placed.get([i, j].join()) ?? []));
          }
          if (nearby.some(existing => distance(existing.center, center) < 3.2 ||
              intersection(existing.shape, crossing.shape).getArea() > areaTolerance)) break;
          crossings.push({ ...crossing, junction: at, id: crossings.length + 1 });
          const cell = [x, y].join();
          if (!placed.has(cell)) placed.set(cell, []);
          placed.get(cell).push(crossing);
          break;
        }
      }
    }
  }
  return { crossings, junctions: junctions.length, roadJunctions: junctions.filter(({ approaches }) => approaches.length >= 3), candidateLegs };
}
