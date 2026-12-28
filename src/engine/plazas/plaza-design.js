import { angularBuffer, cleanArea, containsPoint, edges, intersection, line, nearPoint, point, polygons, subtract, union, write, xy } from '../geometry/geometry.js';
import { frontageSites } from './plaza-furniture.js';

const offset = (at, vector, distance) => at.map((value, axis) => value + vector[axis] * distance);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const passageRadius = 0.8;
const emptyArea = () => union([]);

function principalFrame(shape) {
  const longest = edges(shape.getBoundary()).sort((a, b) => b.getLength() - a.getLength())[0];
  const a = xy(longest.getStartPoint().getCoordinate()), b = xy(longest.getEndPoint().getCoordinate());
  const tangent = b.map((value, i) => (value - a[i]) / longest.getLength());
  const inward = [-tangent[1], tangent[0]];
  const coords = shape.getCoordinates().map(xy);
  const extent = direction => {
    const values = coords.map(at => at[0] * direction[0] + at[1] * direction[1]);
    return Math.max(...values) - Math.min(...values);
  };
  const dimensions = [extent(tangent), extent(inward)].sort((x, y) => x - y);
  return { tangent, inward, aspect: dimensions[1] / Math.max(1, dimensions[0]) };
}

function selectArchetype(plaza, context, random) {
  const { area, depth, enclosure, frontage, aspect, uses, entranceUses } = context;
  if (plaza.publicReserve) return 'public-square';
  const share = use => (uses[use] ?? 0) * 0.7 + (entranceUses[use] ?? 0) * 0.3;
  const commercial = share('commercial'), residential = share('residential'), office = share('office');
  const weights = [
    ['residential-courtyard', residential > 0.1 ? 1 + residential * 9 + enclosure * 2.5 : 0],
    ['commercial-terrace', commercial > 0.1 ? 1 + commercial * 11 + frontage * 1.5 : 0],
    ['office-forecourt', office > 0.1 ? 1 + office * 11 + frontage : 0],
    ['public-square', area >= 220 && depth >= 6 ? 1.5 + frontage * 2 + (1 - enclosure) * 3 : 0],
    ['pocket-plaza', area < 120 ? 4 + (1 - enclosure) * 2 : 0.2],
    ['pedestrian-thoroughfare', aspect >= 2.4 || depth < 5 ? 3 + Math.min(aspect, 5) : 0.2],
  ];
  if (depth < 4.5 && aspect >= 2.4) return 'pedestrian-thoroughfare';
  let pick = random() * weights.reduce((sum, [, weight]) => sum + weight, 0);
  return weights.find(([, weight]) => (pick -= weight) <= 0)?.[0] ?? 'pocket-plaza';
}

function nearestClear(clear, at, limit = 2) {
  const probe = point(at);
  if (clear.isEmpty()) return null;
  if (clear.covers(probe)) return at;
  const [, near] = nearPoint(probe, clear);
  return distance(at, near) <= limit ? near : null;
}

// Route on a local metric lattice only if a straight connection is obstructed.
// Every accepted segment is checked against the continuous clearance polygon.
export function routeInside(clear, from, to) {
  if (distance(from, to) < 0.05) return [from, to];
  if (clear.covers(line([from, to]))) return [from, to];
  const step = 1;
  const envelope = clear.getEnvelopeInternal();
  const origin = [Math.floor(envelope.getMinX()), Math.floor(envelope.getMinY())];
  const grid = at => at.map((v, i) => Math.round((v - origin[i]) / step));
  const world = ([i, j]) => [origin[0] + i * step, origin[1] + j * step];
  const has = containsPoint(clear);
  const key = at => at.join(',');
  const endCell = grid(to);
  function nearby(at) {
    const [x, y] = grid(at);
    const options = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const cell = [x + i, y + j], p = world(cell);
      if (has(point(p)) && clear.covers(line([at, p]))) options.push(cell);
    }
    return options.sort((a, b) => distance(world(a), at) - distance(world(b), at));
  }
  const starts = nearby(from), ends = new Set(nearby(to).map(key));
  if (!starts.length || !ends.size) return null;
  const open = [], best = new Map(), previous = new Map();
  for (const cell of starts) {
    const k = key(cell), cost = distance(from, world(cell));
    best.set(k, cost);
    previous.set(k, null);
    open.push({ cell, cost, score: cost + distance(cell, endCell) });
  }
  const deltas = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (let attempts = 0; open.length && attempts < 6000; attempts++) {
    open.sort((a, b) => b.score - a.score);
    const current = open.pop(), k = key(current.cell);
    if (current.cost > best.get(k)) continue;
    if (ends.has(k)) {
      const path = [to];
      for (let cursor = k; cursor !== null; cursor = previous.get(cursor)) path.push(world(cursor.split(',').map(Number)));
      path.push(from);
      path.reverse();
      const simplified = [from];
      for (let i = 1; i < path.length;) {
        let next = path.length - 1;
        while (next > i && !clear.covers(line([simplified.at(-1), path[next]]))) next--;
        simplified.push(path[next]);
        i = next + 1;
      }
      return simplified;
    }
    for (const delta of deltas) {
      const cell = current.cell.map((v, i) => v + delta[i]), nextKey = key(cell);
      const cost = current.cost + Math.hypot(...delta);
      if (cost >= (best.get(nextKey) ?? Infinity)) continue;
      const at = world(cell);
      if (!has(point(at)) || !clear.covers(line([world(current.cell), at]))) continue;
      best.set(nextKey, cost);
      previous.set(nextKey, k);
      open.push({ cell, cost, score: cost + distance(cell, endCell) });
    }
  }
  return null;
}

function spaced(points, gap, limit = Infinity) {
  const result = [];
  for (const at of points) {
    if (result.every(other => distance(at, other) >= gap)) result.push(at);
    if (result.length >= limit) break;
  }
  return result;
}

function circulationPlan(shape, walk, frontages, plaza, buildings, entrances, crossings, archetype, sharedPlanning) {
  const clear = walk.buffer(-passageRadius);
  if (clear.isEmpty()) return { corridors: emptyArea(), routes: [], portals: [], doorAnchors: [], unlinkedAnchors: [], hub: null };
  const streetSites = frontages.filter(site => site.role === 'street');
  const edgeSites = frontages.filter(site => site.role === 'edge');
  const crossingPortals = crossings.flatMap(crossing => crossing.ends ?? []).flatMap(end => {
    if (!end.probe || !shape.isWithinDistance(point(end.probe), 4)) return [];
    const at = nearestClear(clear, end.probe, 1);
    return at ? [at] : [];
  });
  const streetPortals = streetSites.map(site => nearestClear(clear, offset(site.at, site.inward, -1), 0.8)).filter(Boolean);
  const portals = spaced([...crossingPortals, ...streetPortals], 10, 12);
  if (!portals.length) portals.push(...spaced(edgeSites.map(site => nearestClear(clear, offset(site.at, site.inward, -1), 0.8))
    .filter(at => at && !shape.covers(point(at))), 8, 6));
  for (const part of polygons(intersection(clear, plaza.streetSidewalk))) {
    const at = xy(part.getInteriorPoint().getCoordinate());
    if (portals.every(portal => distance(portal, at) >= 6)) portals.push(at);
  }
  if (!portals.length) {
    for (const part of polygons(subtract(clear, shape))) {
      const at = xy(part.getInteriorPoint().getCoordinate());
      if (shape.isWithinDistance(point(at), 3.5)) portals.push(at);
    }
  }
  const doorAnchors = [];
  for (const building of buildings) {
    for (const door of building.doors) {
      if (door.plazaId !== plaza.id && !shape.isWithinDistance(point(door.threshold), 1.85)) continue;
      const at = nearestClear(clear, offset(door.threshold, door.outward, 1.15), 0.6);
      if (at) doorAnchors.push(at);
    }
  }
  for (const entrance of entrances) {
    if (!entrance.sidewalkProbe || !shape.isWithinDistance(point(entrance.sidewalkProbe), 4)) continue;
    const at = nearestClear(clear, entrance.sidewalkProbe, 1);
    if (at) doorAnchors.push(at);
  }
  const parts = polygons(intersection(clear, shape)).sort((a, b) => b.getArea() - a.getArea());
  const hub = parts.length ? xy(parts[0].getInteriorPoint().getCoordinate()) : null;
  if (sharedPlanning) return { corridors: emptyArea(), routes: [], portals, doorAnchors, unlinkedAnchors: [], hub };
  const routes = [];
  const components = polygons(clear);
  function connect(from, targets) {
    const component = components.find(part => part.covers(point(from)));
    if (!component) return;
    const options = targets.filter(at => component.covers(point(at)) && distance(at, from) >= 0.1)
      .sort((a, b) => distance(from, a) - distance(from, b));
    for (const target of options) {
      const path = routeInside(component, from, target);
      if (path) {
        routes.push(path);
        return true;
      }
    }
  }
  const unlinkedAnchors = [];
  for (const door of doorAnchors) {
    if (portals.some(portal => distance(portal, door) < 0.1)) continue;
    if (!connect(door, portals)) {
      unlinkedAnchors.push(door);
      if (hub) connect(door, [hub]);
    }
  }
  if (hub && portals.length) {
    connect(hub, portals);
    if (archetype === 'public-square' || archetype === 'pedestrian-thoroughfare') {
      const farthest = [...portals].sort((a, b) => distance(hub, b) - distance(hub, a));
      for (const at of spaced(farthest, 10, 3)) connect(at, [hub]);
    }
  }
  const corridors = cleanArea(intersection(intersection(shape, walk), union(routes.map(path => line(path).buffer(passageRadius)))));
  return { corridors, routes, portals, doorAnchors, unlinkedAnchors, hub };
}

function zoneByEdges(shape, frontages, role, width) {
  const selected = new Set(frontages.filter(site => site.role === role).map(site => site.edgeIndex));
  return cleanArea(intersection(shape, union(edges(shape.getBoundary()).filter((_, i) => selected.has(i)).map(edge => angularBuffer(edge, width)))));
}

export function analyzePlaza({ plaza, shape, walk, findBuilding, findCurb, buildings, entrances, crossings = [], random, architecture, sharedPlanning = false }) {
  const frontages = architecture?.sites ?? frontageSites(shape, plaza.streetSidewalk, findBuilding, findCurb, random);
  const frame = architecture?.frame ?? principalFrame(shape);
  const area = shape.getArea();
  const walls = frontages.filter(site => site.role === 'wall');
  const street = frontages.filter(site => site.role === 'street');
  const uses = {};
  for (const site of walls) {
    const use = site.use === 'mixed-use' ? 'commercial' : site.use;
    if (use) uses[use] = (uses[use] ?? 0) + 1 / Math.max(1, walls.length);
  }
  const entranceRoles = buildings.flatMap(building => building.doors.filter(door =>
    door.plazaId === plaza.id || shape.isWithinDistance(point(door.threshold), 1.85))
    .flatMap(door => door.serves ?? [building.use === 'mixed-use' ? 'commercial' : building.use]));
  const entranceUses = {};
  for (const use of entranceRoles) entranceUses[use] = (entranceUses[use] ?? 0) + 1 / entranceRoles.length;
  const context = { area, depth: 4 * area / Math.max(1, shape.getBoundary().getLength()),
    enclosure: walls.length / Math.max(1, frontages.length), frontage: street.length / Math.max(1, frontages.length),
    aspect: frame.aspect, uses, entranceUses };
  // Function depends on actual use and public exposure; room morphology is decided independently.
  const functionWeights = sharedPlanning ? [
    ['residential-courtyard', 0.2 + 9 * (uses.residential ?? 0) + 4 * (entranceUses.residential ?? 0)],
    ['commercial-terrace', 0.2 + 10 * (uses.commercial ?? 0) + 4 * (entranceUses.commercial ?? 0)],
    ['office-forecourt', 0.2 + 10 * (uses.office ?? 0) + 4 * (entranceUses.office ?? 0)],
    ['public-square', 1 + 4 * context.frontage],
  ] : null;
  let archetype;
  if (functionWeights) {
    let pick = random() * functionWeights.reduce((sum, [, weight]) => sum + weight, 0);
    archetype = functionWeights.find(([, weight]) => (pick -= weight) <= 0)?.[0] ?? 'public-square';
  } else archetype = selectArchetype(plaza, context, random);
  const circulation = circulationPlan(shape, walk, frontages, plaza, buildings, entrances, crossings, archetype, sharedPlanning);
  if (sharedPlanning) return { archetype, context: { ...context, entrances: circulation.doorAnchors.length, portals: circulation.portals.length },
    frontages, frame, zones: { facade: zoneByEdges(shape, frontages, 'wall', 2.7), streetTransition: zoneByEdges(shape, frontages, 'street', 2.6),
      activity: emptyArea(), focal: emptyArea(), openSpace: emptyArea(), circulation: emptyArea() },
    anchors: [], focalAt: null, circulation, labelAt: circulation.hub ?? xy(shape.getInteriorPoint().getCoordinate()) };
  const openShare = archetype === 'public-square' || archetype === 'office-forecourt' ? 0.32 :
    archetype === 'pedestrian-thoroughfare' ? 0.12 : 0.22;
  const openPoint = circulation.hub;
  const openSpace = openPoint ? cleanArea(subtract(intersection(shape, point(openPoint).buffer(Math.min(13, Math.sqrt(area * openShare / Math.PI)))), circulation.corridors)) : emptyArea();
  const available = cleanArea(subtract(shape, union([circulation.corridors, openSpace])));
  const core = cleanArea(intersection(available, shape.buffer(-1.7)));
  const focalParts = polygons(core).sort((a, b) => b.getArea() - a.getArea());
  const focalAt = area >= (architecture ? 125 : 260) && focalParts[0]?.getArea() >= (architecture ? 8 : 16) ? xy(focalParts[0].getInteriorPoint().getCoordinate()) : null;
  const focal = focalAt ? cleanArea(intersection(available, point(focalAt).buffer(3.1))) : emptyArea();
  const activityGround = cleanArea(subtract(available, focal));
  const anchors = [];
  const candidates = frontages.flatMap(site => [2.5, 3.5, 4.5].map(depth => {
    const at = offset(site.at, site.inward, depth);
    if (!activityGround.covers(point(at))) return null;
    const active = site.use === 'mixed-use' || site.use === 'commercial';
    const score = (active ? 6 : site.role === 'wall' ? 3 : 1) +
      (archetype === 'commercial-terrace' && active ? 4 : 0) + Math.min(3, activityGround.getBoundary().distance(point(at))) + (architecture ? 0 : random() * 0.35);
    return { ...site, at, score };
  }).filter(Boolean)).sort((a, b) => b.score - a.score);
  const groupCount = Math.min(3, Math.max(1, Math.ceil(area / 200)));
  for (const site of candidates) {
    if (anchors.every(anchor => distance(site.at, anchor.at) >= 7)) anchors.push(site);
    if (anchors.length >= groupCount) break;
  }
  if (!anchors.length && !activityGround.isEmpty()) {
    const at = xy(activityGround.getInteriorPoint().getCoordinate());
    anchors.push({ ...frame, at, role: 'activity' });
  }
  const activity = cleanArea(intersection(activityGround, union(anchors.map(anchor => point(anchor.at).buffer(4.25)))));
  const zones = {
    facade: zoneByEdges(shape, frontages, 'wall', 2.7),
    streetTransition: zoneByEdges(shape, frontages, 'street', 2.6),
    activity, focal, circulation: circulation.corridors, openSpace,
  };
  return { archetype, context: { ...context, entrances: circulation.doorAnchors.length, portals: circulation.portals.length },
    frontages, frame, zones, anchors, focalAt, circulation, labelAt: openPoint ?? xy(shape.getInteriorPoint().getCoordinate()) };
}

export function describePlazaDesign(plaza, design) {
  return { plazaId: plaza.id, archetype: design.archetype, context: design.context, labelAt: design.labelAt,
    zones: Object.fromEntries(Object.entries(design.zones).map(([kind, shape]) => [kind, write(shape)])),
    circulationRoutes: design.circulation.routes, portals: design.circulation.portals,
    entranceAnchors: design.circulation.doorAnchors, unlinkedEntranceAnchors: design.circulation.unlinkedAnchors, activityCenters: design.anchors.map(anchor => anchor.at) };
}
