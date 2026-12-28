
import {
  cleanArea, containsPoint, edges, intersection, line, lines, localPolygons, nearPoint, offsetLine, point, polygons,
  spatialIndex, streetBuffer, subtract, union, xy,
} from '../geometry/geometry.js';

const pathWidth = 2.6;
const maxApproach = 48;
const landingClearance = 0.8;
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
  return { at, project, slice, length, stations };
}

function spanStations(route, span) {
  return [span.getStartPoint(), span.getEndPoint()].map(end => route.project(xy(end.getCoordinate())))
    .sort((a, b) => a - b);
}

export function pedestrianBridges({ roadLines, roadWidths, river, sea, bounds, buildings, grass, pavement, roadGround, walking, widthFor }) {
  if (river.isEmpty()) return [];
  const onBank = containsPoint(subtract(subtract(bounds, sea), river));
  const findBlocked = spatialIndex(polygons(union([buildings, grass])));
  const findRoad = spatialIndex(polygons(roadGround));
  const findWalking = spatialIndex(polygons(walking).map(shape => ({
    contains: containsPoint(shape), shape, findEdges: spatialIndex(edges(shape.getBoundary())),
  })), part => part.shape);
  const localWalking = localPolygons(walking, 20);
  const insetWalking = new WeakMap();
  const bridges = [];

  function surface(coords, exclusions) {
    const trace = line(coords);
    const envelope = intersection(trace.buffer(pathWidth / 2), bounds);
    const shape = cleanArea(subtract(envelope, union([...findBlocked(envelope), ...exclusions])));
    return { trace, shape };
  }

  function connectBank(route, base, direction, ownRoad, offshore, deck) {
    const at = route.at(base);
    const segment = end => direction < 0 ? route.slice(end, base).reverse() : route.slice(base, end);
    function connect(coords) {
      const { trace, shape } = surface(coords, offshore ? [river] : [river, sea, ownRoad]);
      // Continue across short transverse bank-road segments, but never route along traffic lanes.
      if (lines(intersection(trace, union(findRoad(trace)))).some(part => part.getLength() > 20)) return null;
      // The dry approach may start before the deck has fully cleared an oblique bank.
      // Check its first steps against both surfaces when using actual lane profiles.
      const support = deck ? cleanArea(union([shape, deck])) : shape;
      return support.buffer(-0.62).covers(trace) ? { coords, shape } : null;
    }
    const limit = Math.min(maxApproach, direction < 0 ? base : route.length - base);
    for (let delta = 0.5; delta <= limit; delta += 0.5) {
      const end = base + delta * direction;
      const site = point(route.at(end));
      if (!onBank(site) || !findWalking(site).some(walk => walk.contains(site) &&
          walk.findEdges(site, landingClearance).every(edge => edge.distance(site) >= landingClearance))) continue;
      const connection = connect(segment(end));
      if (connection) return connection;
    }

    // Reach a nearby sidewalk or marked crossing when the parallel deck and the landing are offset.
    const targets = [];
    for (const walk of localWalking(at)) {
      if (!insetWalking.has(walk)) insetWalking.set(walk, walk.buffer(-landingClearance));
      for (const part of polygons(insetWalking.get(walk))) targets.push(part);
    }
    const options = [0, 3, 7, 12, 20].filter(delta => delta <= limit).flatMap(delta => {
      const end = base + delta * direction;
      const from = point(route.at(end));
      return targets.filter(target => target.isWithinDistance(from, 12)).map(target => {
        const [, to] = nearPoint(from, target);
        const gap = distance(xy(from.getCoordinate()), to);
        return { end, to, gap, cost: delta + gap };
      }).filter(option => option.gap > 0.05 && onBank(point(option.to)));
    }).sort((a, b) => a.cost - b.cost);
    for (const { end, to } of options) {
      const coords = end === base ? [at, to] : [...segment(end), to];
      const connection = connect(coords);
      if (connection) return connection;
    }
    return null;
  }

  function bankCrossings(centerline, shape) {
    const path = line(centerline);
    const roads = union(findRoad(path, pathWidth / 2));
    const route = measureRoute(centerline);
    return lines(intersection(path, roads)).flatMap(span => {
      const [start, end] = spanStations(route, span);
      if (start < 0.25 || end > route.length - 0.25 || span.getLength() < 1 ||
          intersection(span, walking).getLength() >= span.getLength() * 0.92) return [];
      const crossingShape = cleanArea(intersection(intersection(span.buffer(pathWidth / 2), roads), shape));
      if (crossingShape.isEmpty()) return [];
      const center = route.at((start + end) / 2);
      const ends = [start, end].map((station, i) => {
        const curb = route.at(station);
        const probe = route.at(station + (i ? 1 : -1) * 0.8);
        const length = distance(curb, probe);
        return { kind: 'bridge-approach', curb, probe,
          ramp: { point: curb, towardCrossing: curb.map((coordinate, axis) => (coordinate - probe[axis]) / length) } };
      });
      if (ends.some(end => distance(end.curb, end.probe) < 0.25)) return [];
      return [{ kind: 'bridge-approach', junction: center, center,
        shape: crossingShape, strip: intersection(shape, line(route.slice(start - 0.8, end + 0.8)).buffer(pathWidth / 2)),
        centerline: ends.map(end => end.curb), ends, width: pathWidth, requiresVehicleCheck: true }];
    });
  }

  for (const [kind, roads] of Object.entries(roadLines)) {
    for (const [index, road] of roads.entries()) {
      const spans = lines(intersection(road, river)).filter(span => span.getLength() > 0.5);
      if (!spans.length) continue;
      const trace = measureRoute(road.getCoordinates().map(xy));
      const width = widthFor?.(kind, index) ?? roadWidths[kind];
      const ownRoad = streetBuffer(road, width / 2);
      for (const [spanIndex, span] of spans.entries()) {
        if (intersection(span, pavement).getLength() < span.getLength() * 0.98) continue;
        const [a, b] = spanStations(trace, span);
        if (a < 0.2 || b > trace.length - 0.2 ||
            ![a - 0.2, b + 0.2].every(station => onBank(point(trace.at(station))))) continue;
        const upstream = trace.slice(Math.max(0, a - maxApproach), a);
        const channel = trace.slice(a, b);
        const downstream = trace.slice(b, Math.min(trace.length, b + maxApproach));
        const source = line([...upstream.slice(0, -1), ...channel.slice(0, -1), ...downstream]);
        for (const side of [-1, 1]) {
          const offset = side * (width / 2 + pathWidth / 2 + 0.25);
          const parallel = offsetLine(source, offset);
          const route = measureRoute(parallel.getCoordinates().map(xy));
          const aligned = [route.stations[upstream.length - 1], route.stations[upstream.length + channel.length - 2]];
          const offshore = kind === 'coastal' && !sea.isEmpty() &&
            intersection(line(route.slice(...aligned)), sea).getLength() > 0.5;
          const wet = lines(intersection(parallel, river)).filter(part => part.getLength() > 0.5)
            .map(part => {
              const range = spanStations(route, part);
              return { range, offset: Math.abs(range[0] - aligned[0]) + Math.abs(range[1] - aligned[1]) };
            }).sort((a, b) => a.offset - b.offset)[0];
          if (!wet && !offshore) continue;
          const [near, far] = offshore ? aligned : wet.range;
          if (near <= 0 || far >= route.length) continue;
          const start = Math.max(0, near - 1.05), end = Math.min(route.length, far + 1.05);
          const deckLine = route.slice(start, end);
          const deck = surface(deckLine, offshore ? [ownRoad] : [ownRoad, sea]).shape;
          if (!deck.buffer(-0.62).covers(line(route.slice(near, far)))) continue;
          const approachDeck = widthFor ? deck : undefined;
          const landings = [
            connectBank(route, start, -1, ownRoad, offshore, approachDeck),
            connectBank(route, end, 1, ownRoad, offshore, approachDeck),
          ];
          const centerline = [
            ...(landings[0]?.coords.slice(1).reverse() ?? []), ...deckLine, ...(landings[1]?.coords.slice(1) ?? []),
          ];
          const shape = cleanArea(union([deck, ...landings.flatMap(landing => landing ? [landing.shape] : [])]));
          const aboveWater = offshore ? subtract(intersection(shape, union([river, sea])), ownRoad) : intersection(deck, river);
          bridges.push({ deck: aboveWater, centerline, shape, bankCrossings: bankCrossings(centerline, shape),
            landings: landings.map(landing => landing?.coords.at(-1) ?? null),
            road: kind, roadIndex: index, spanIndex, side, width: pathWidth, spanMeters: far - near });
        }
      }
    }
  }
  return bridges;
}
