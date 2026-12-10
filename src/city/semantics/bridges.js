
import {
  cleanArea, containsPoint, edges, intersection, line, lines, point, polygons, spatialIndex, subtract, union, xy,
} from './geometry.js';

const pathWidth = 2.6;
const maxApproach = 48;
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

function measureRoute(coords) {
  const stations = [0];
  for (let i = 1; i < coords.length; i++) stations.push(stations[i - 1] + distance(coords[i], coords[i - 1]));
  const length = stations.at(-1);
  function at(station) {
    if (station <= 0) return coords[0];
    if (station >= length) return coords.at(-1);
    const i = stations.findIndex(value => value >= station);
    const t = (station - stations[i - 1]) / (stations[i] - stations[i - 1]);
    return coords[i - 1].map((value, axis) => value + t * (coords[i][axis] - value));
  }
  function project(p) {
    let best = Infinity, station = 0;
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1], b = coords[i];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const size = stations[i] - stations[i - 1];
      if (size < 1e-8) continue;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / size ** 2));
      const separation = distance(p, [a[0] + t * dx, a[1] + t * dy]);
      if (separation < best) {
        best = separation;
        station = stations[i - 1] + t * size;
      }
    }
    return station;
  }
  function slice(start, end) {
    return [at(start), ...coords.filter((_, i) => stations[i] > start && stations[i] < end), at(end)];
  }
  return { at, project, slice, length };
}

function offsetPath(points, offset) {
  return points.map(([x, y], i) => {
    const before = points[Math.max(0, i - 1)], after = points[Math.min(points.length - 1, i + 1)];
    const length = distance(before, after);
    return length > 0
      ? [x - offset * (after[1] - before[1]) / length, y + offset * (after[0] - before[0]) / length]
      : [x, y];
  }).filter((p, i, offsetPoints) => i === 0 || distance(p, offsetPoints[i - 1]) > 1e-6);
}

function areaLookup(geometry) {
  const values = polygons(geometry).map(shape => ({ shape, contains: containsPoint(shape), area: shape.getArea() }));
  const find = spatialIndex(values, entry => entry.shape);
  return coords => {
    const at = point(coords);
    return find(at).find(entry => entry.contains(at));
  };
}

export function pedestrianBridges({ roadLines, roadWidths, river, sea, bounds, buildings, grass, pavement, walking }) {
  if (river.isEmpty() || walking.isEmpty()) return [];
  const banks = subtract(subtract(bounds, sea), river);
  const bankAt = areaLookup(banks);
  const walkAt = areaLookup(walking);
  const obstacles = [sea, buildings, grass].map(shape => spatialIndex(polygons(shape)));
  const candidates = [];

  function landing(route, station, direction) {
    for (let delta = 0.5; delta <= maxApproach; delta += 0.5) {
      const next = station + direction * delta;
      if (next < 0 || next > route.length) return;
      const coords = route.at(next);
      const bank = bankAt(coords), walk = bank && walkAt(coords);
      if (!walk) continue;
      walk.findEdges ??= spatialIndex(edges(walk.shape.getBoundary()));
      const at = point(coords);
      if (walk.findEdges(at, 0.8).every(edge => edge.distance(at) >= 0.8)) {
        return { station: next, coords, walk, bank };
      }
    }
  }

  for (const kind of ['main', 'major', 'minor', 'coastal']) {
    for (const [index, road] of (roadLines[kind] ?? []).entries()) {
      const spans = lines(intersection(road, river));
      if (spans.every(span => span.getLength() < 8)) continue;
      const trace = measureRoute(road.getCoordinates().map(xy));
      for (const span of spans) {
        if (span.getLength() < 8) continue;
        // A minor trace reused as a park path does not establish a vehicle bridge.
        if (kind === 'minor' && intersection(span, pavement).getLength() < span.getLength() * 0.9) continue;
        const ends = [span.getStartPoint(), span.getEndPoint()].map(end => trace.project(xy(end.getCoordinate())))
          .sort((a, b) => a - b);
        if (ends[0] < 2 || ends[1] > trace.length - 2) continue;

        for (const side of [-1, 1]) {
          const offset = side * (roadWidths[kind] / 2 + pathWidth / 2 + 0.25);
          const points = offsetPath(trace.slice(Math.max(0, ends[0] - maxApproach),
            Math.min(trace.length, ends[1] + maxApproach)), offset);
          const route = measureRoute(points);
          const wet = lines(intersection(line(points), river)).sort((a, b) => b.getLength() - a.getLength())[0];
          if (!wet || wet.getLength() < span.getLength() * 0.6) continue;
          const stations = [wet.getStartPoint(), wet.getEndPoint()].map(end => route.project(xy(end.getCoordinate())))
            .sort((a, b) => a - b);
          const landings = [landing(route, stations[0], -1), landing(route, stations[1], 1)];
          if (landings.some(end => !end)) continue;
          const [start, end] = landings;
          const centerline = route.slice(start.station, end.station);
          const center = route.at((stations[0] + stations[1]) / 2);
          const strip = line(centerline);
          const envelope = intersection(strip.buffer(pathWidth / 2), bounds);
          const avoided = obstacles.flatMap(find => find(envelope));
          const shape = cleanArea(subtract(envelope, union(avoided)));
          if (shape.isEmpty() || !shape.buffer(-0.7).covers(strip)) continue;
          // The deck stays beside the vehicle lanes. An approach can cross a bank street.
          if (intersection(intersection(shape, river), pavement).getArea() > 0.5) continue;
          if (lines(intersection(strip, pavement)).some(part => part.getLength() > 8)) continue;

          const smallerSide = Math.min(start.walk.area, end.walk.area);
          candidates.push({ center, centerline, shape, road: kind, roadIndex: index, side,
            width: pathWidth, spanMeters: wet.getLength(), differentBanks: start.bank !== end.bank,
            smallerSide, approachMeters: end.station - start.station - wet.getLength() });
        }
      }
    }
  }

  candidates.sort((a, b) => Number(b.differentBanks) - Number(a.differentBanks) ||
    b.smallerSide - a.smallerSide || a.approachMeters - b.approachMeters);
  const selected = [];
  for (const candidate of candidates) {
    if (selected.some(other => distance(other.center, candidate.center) < 30 ||
        (other.road === candidate.road && other.roadIndex === candidate.roadIndex))) continue;
    selected.push(candidate);
    if (selected.length === 2) break;
  }
  return selected;
}
