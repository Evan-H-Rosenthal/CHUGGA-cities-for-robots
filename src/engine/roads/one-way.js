import { seededRandom } from '../../streets/geometry.js';
import { cleanPoints, intersection, line, spatialIndex, subtract } from '../../city/semantics/geometry.js';
import { intersectionLegs } from '../../city/semantics/links.js';

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const vector = (a, b) => b.map((v, i) => v - a[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

function routeMeasure(shape) {
  const points = cleanPoints(shape.getCoordinates());
  const stations = [0];
  for (let i = 1; i < points.length; i++) stations.push(stations.at(-1) + distance(points[i], points[i - 1]));
  const length = stations.at(-1);
  function at(station) {
    if (station <= 0) return points[0];
    if (station >= length) return points.at(-1);
    const i = stations.findIndex(value => value >= station);
    const fraction = (station - stations[i - 1]) / (stations[i] - stations[i - 1]);
    return points[i - 1].map((v, axis) => v + fraction * (points[i][axis] - v));
  }
  function section(start, end) {
    return [at(start), ...points.filter((_, i) => stations[i] > start && stations[i] < end), at(end)];
  }
  return { points, stations, length, at, section };
}

// Use pairs of neighborhood streets between two shared, two-way connectors.
// Each pair provides a return route without turning a cul-de-sac into a one-way trap.
export function neighborhoodOneWays(streets, bounds, water, seed, preserveClosedLoops = false, protectedStreetShapes = new Map()) {
  const routes = Object.entries(streets).flatMap(([kind, items]) => items.map(shape => ({
    kind, shape, ...routeMeasure(shape), connections: new Map(),
  })));
  const dry = subtract(bounds, water);
  const junctions = intersectionLegs(Object.fromEntries(Object.entries(streets).map(([kind, items]) =>
    [kind, items.map(shape => shape.getCoordinates())])), dry, 0.75);
  for (const junction of junctions) {
    const legs = [...new Map(junction.legs.map(leg => [leg.route, leg])).values()];
    for (const leg of legs) {
      const route = routes[leg.route];
      if (route.kind !== 'minor') continue;
      const a = route.points[leg.step - 1], b = route.points[leg.step];
      const d = vector(a, b);
      const t = Math.max(0, Math.min(1, dot(vector(a, leg.at), d) / dot(d, d)));
      const station = route.stations[leg.step - 1] + t * distance(a, b);
      for (const other of legs) {
        if (other.route === leg.route) continue;
        // Ambiguous repeat intersections with a winding connector are kept two-way.
        const previous = route.connections.get(other.route);
        route.connections.set(other.route, previous === undefined ? station :
          previous !== null && Math.abs(previous - station) < 1.25 ? previous : null);
      }
    }
  }
  const local = routes.map((route, id) => ({ ...route, id }))
    .filter(route => route.kind === 'minor' && !protectedStreetShapes.has(route.shape) && (!preserveClosedLoops || !route.shape.isClosed()) && route.length >= 32 && route.connections.size >= 2 &&
      intersection(route.shape, water).isEmpty());
  const find = spatialIndex(local, route => route.shape);
  const random = seededRandom(seed + ':one-way-neighborhoods');
  const candidates = [];
  for (const first of local) {
    for (const second of find(first.shape, 65)) {
      if (second.id <= first.id) continue;
      const shared = [...first.connections].filter(([id, station]) => station !== null && second.connections.get(id) != null);
      for (let i = 0; i < shared.length; i++) {
        for (let j = i + 1; j < shared.length; j++) {
          const [a, start] = shared[i], [b, end] = shared[j];
          const nextStart = second.connections.get(a), nextEnd = second.connections.get(b);
          const lengths = [Math.abs(end - start), Math.abs(nextEnd - nextStart)];
          if (Math.min(...lengths) < 32 || Math.max(...lengths) > 190) continue;
          const p = first.at(start), q = first.at(end), r = second.at(nextStart), s = second.at(nextEnd);
          const gaps = [distance(p, r), distance(q, s)];
          if (Math.min(...gaps) < 13 || Math.max(...gaps) > 65) continue;
          const u = vector(p, q), v = vector(r, s);
          if (dot(u, v) < 0.80 * lengths[0] * lengths[1]) continue;
          const sections = [line(first.section(Math.min(start, end), Math.max(start, end))),
            line(second.section(Math.min(nextStart, nextEnd), Math.max(nextStart, nextEnd)))];
          if (sections[0].isWithinDistance(sections[1], 9)) continue;
          candidates.push({ first, second, start, end, nextStart, nextEnd, connectors: [a, b],
            score: random() + (gaps[0] + gaps[1]) / 180, length: lengths[0] + lengths[1] });
        }
      }
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  const converted = new Map(), protectedRoutes = new Set();
  const budget = local.reduce((sum, route) => sum + route.length, 0) * 0.32;
  let convertedLength = 0;
  for (const { first, second, start, end, nextStart, nextEnd, connectors, length } of candidates) {
    if (convertedLength >= budget || [first.id, second.id].some(id => converted.has(id) || protectedRoutes.has(id)) ||
        connectors.some(id => converted.has(id))) continue;
    const reverse = random() < 0.5;
    converted.set(first.id, { begin: Math.min(start, end), finish: Math.max(start, end), forward: (end > start) !== reverse });
    converted.set(second.id, { begin: Math.min(nextStart, nextEnd), finish: Math.max(nextStart, nextEnd), forward: (nextEnd < nextStart) !== reverse });
    connectors.forEach(id => protectedRoutes.add(id));
    convertedLength += length;
  }
  const minor = [], oneway = [];
  for (const [id, route] of routes.entries()) {
    if (route.kind !== 'minor') continue;
    const part = converted.get(id);
    if (!part) { minor.push(route.shape); continue; }
    const { begin, finish, forward } = part;
    if (begin > 0.01) minor.push(line(route.section(0, begin)));
    if (route.length - finish > 0.01) minor.push(line(route.section(finish, route.length)));
    const points = route.section(begin, finish);
    oneway.push(line(forward ? points : points.reverse()));
  }
  const twoWay = Object.fromEntries(Object.entries(streets).filter(([kind]) => kind !== 'oneway'));
  return { oneway, ...twoWay, minor };
}
