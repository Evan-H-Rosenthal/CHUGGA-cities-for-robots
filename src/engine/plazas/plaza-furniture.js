import { seededRandom } from '../geometry/street-vectors.js';
import { angularBuffer, cleanArea, edges, intersection, line, point, polygons, spatialIndex, subtract, union, write, xy } from '../geometry/geometry.js';
import { furnitureRectangle, streetFurnitureStyles } from '../furnishings/furniture.js';
import { robotDefaults } from '../pedestrian/robot.js';
import { vendorVariants } from './plaza-activity-settings.js';

const pedestrianRadius = 0.75;
const robotRadius = Math.hypot(robotDefaults.width, robotDefaults.length) / 2 + robotDefaults.margin;
const offset = (at, direction, distance) => at.map((value, axis) => value + direction[axis] * distance);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const spacing = { bench: 2.6, tree: 4, tableSet: 2.9, bikeRack: 7, trashBin: 13, bollard: 1.9, kiosk: 7, sculpture: 8, fountain: 8 };

function shuffled(values, random) {
  return values.map(value => ({ value, order: random() }))
    .sort((a, b) => a.order - b.order).map(({ value }) => value);
}

export function frontageSites(shape, streetSidewalk, findBuilding, findCurb, random) {
  return edges(shape.getBoundary()).flatMap((edge, edgeIndex) => {
    const length = edge.getLength();
    if (length < 0.75) return [];
    const a = xy(edge.getStartPoint().getCoordinate());
    const b = xy(edge.getEndPoint().getCoordinate());
    const tangent = b.map((value, i) => (value - a[i]) / length);
    const normal = [-tangent[1], tangent[0]];
    const count = Math.max(1, Math.floor(length / 2.2));
    return Array.from({ length: count }, (_, i) => {
      const at = offset(a, tangent, length * (i + 0.32 + random() * 0.36) / count);
      const inward = [normal, normal.map(value => -value)].find(vector => shape.covers(point(offset(at, vector, 0.12))));
      if (!inward) return null;
      const probe = point(at);
      const facade = findBuilding(probe, 0.2).find(building => building.shape.isWithinDistance(probe, 0.2));
      const street = !facade && !streetSidewalk.isEmpty() && streetSidewalk.isWithinDistance(probe, 0.25) &&
        findCurb(probe, 3.5).some(curb => curb.isWithinDistance(probe, 3.5));
      return { at, tangent, inward, edgeIndex, role: facade ? 'wall' : street ? 'street' : 'edge', use: facade?.use };
    }).filter(Boolean);
  });
}

function activitySites(shape, core, frontages, area, random) {
  if (core.isEmpty()) return [];
  const longest = edges(shape.getBoundary()).sort((a, b) => b.getLength() - a.getLength())[0];
  const a = xy(longest.getStartPoint().getCoordinate()), b = xy(longest.getEndPoint().getCoordinate());
  const tangent = b.map((value, i) => (value - a[i]) / longest.getLength());
  const inward = [-tangent[1], tangent[0]];
  const candidates = shuffled(frontages.flatMap(site => [3.2, 4.6].map(depth => offset(site.at, site.inward, depth)))
    .filter(at => core.covers(point(at))), random);
  candidates.push(...polygons(core).map(part => xy(part.getInteriorPoint().getCoordinate())));
  const hubs = [];
  const count = Math.min(4, Math.max(1, Math.ceil(area / 110)));
  for (const at of candidates) {
    if (hubs.every(hub => distance(at, hub) >= 6)) hubs.push(at);
    if (hubs.length >= count) break;
  }
  return hubs.flatMap(at => [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3]]
    .map(([u, v]) => offset(offset(at, tangent, u), inward, v))
    .filter(center => core.covers(point(center)))
    .map(center => ({ at: center, tangent, inward, role: 'activity' })));
}

export function plazaFurnitureFootprint(kind, site, profile, random, palette, assetVariant) {
  let { length, width, round } = streetFurnitureStyles[kind] ?? {};
  let canopyDiameter, planter, parts;
  if (kind === 'tree') {
    const size = palette?.treeWell.size ?? (profile === 'neighborhood' ? 1.25 + random() * 0.35 : 1.5 + random() * 0.7);
    length = width = size;
    round = palette ? palette.treeWell.shape === 'round' : random() < 0.4;
    planter = { type: size >= 1.75 ? 'raised-planter' : 'planting-well', shape: round ? 'round' : 'square', width: size, length: size };
    canopyDiameter = palette ? palette.canopyDiameter + (random() - 0.5) * 0.55 : 3.5 + random() * 1.6;
  } else if (kind === 'tableSet') {
    length = assetVariant === 'bistro' ? 1.72 : 2.14;
    width = assetVariant === 'bistro' ? 0.7 : profile === 'neighborhood' ? 0.95 : 2.14;
  } else if (kind === 'planter') {
    length = 1.65;
    width = 0.7;
  } else if (kind === 'sign') {
    length = width = 0.18;
    round = true;
  } else if (kind === 'bollard') {
    length = width = 0.22;
    round = true;
  } else if (kind === 'kiosk') {
    length = vendorVariants[assetVariant]?.length ?? (profile === 'public' ? 3 : 2.6);
    width = vendorVariants[assetVariant]?.width ?? 2.1;
  } else if (kind === 'sculpture' || kind === 'fountain') {
    length = width = kind === 'fountain' ? 2.8 + random() * 1.2 : 1.8 + random() * 0.7;
    round = kind === 'fountain' || random() < 0.5;
  }
  const { at, tangent, inward, role } = site;
  const setback = kind === 'tableSet' ? (profile === 'neighborhood' ? 0.85 : 1.2)
    : kind === 'tree' && role === 'wall' ? Math.max(width / 2 + 0.2, 1.65) : width / 2 + 0.15;
  const center = role === 'activity' ? at : offset(at, inward, setback);
  const rect = (where, l, w) => furnitureRectangle(where, tangent, inward, l, w);
  let shape = round ? point(center).buffer(width / 2) : rect(center, length, width);
  let service;
  let reservation = shape.buffer(0.15);
  if (kind === 'tableSet') {
    const bistro = assetVariant === 'bistro';
    const tableSize = bistro ? 0.65 : 0.95;
    const table = palette?.tableShape === 'square' ? rect(center, tableSize, tableSize) : point(center).buffer(tableSize / 2);
    const directions = [tangent, tangent.map(value => -value), ...(bistro || profile === 'neighborhood' ? [] : [inward, inward.map(value => -value)])];
    const seats = directions.map(direction => {
      const chairCenter = offset(center, direction, bistro ? 0.61 : 0.82);
      const lateral = [-direction[1], direction[0]];
      return furnitureRectangle(chairCenter, lateral, direction, 0.48, 0.5);
    });
    shape = union([table, ...seats]);
    parts = [{ kind: 'table', geometry: write(table) }, ...seats.map(chair => ({ kind: 'chair', geometry: write(chair) }))];
    reservation = rect(center, bistro ? 2.15 : 2.5, bistro ? 1.35 : profile === 'neighborhood' ? 1.8 : 2.5);
  }
  if (kind === 'bench' || kind === 'bikeRack' || kind === 'kiosk') {
    const depth = kind === 'kiosk' ? vendorVariants[assetVariant]?.serviceDepth ?? 1.5 : 1.2;
    service = rect(offset(center, inward, width / 2 + depth / 2 + 0.04), length, depth);
    reservation = union([reservation, service]);
  }
  return { kind, center, length, width, bearingRadians: Math.atan2(tangent[1], tangent[0]), shape, reservation,
    ...(assetVariant && { assetVariant }),
    ...(service && { facing: inward, accessArea: write(service), service }),
    ...(canopyDiameter && { canopyDiameter, planter }),
    ...(parts && { parts, chairCount: parts.length - 1 }),
    ...(palette && { paletteId: palette.id, fixtureStyle: palette.styles[kind] ?? palette.styles.default }),
  };
}

// Each connected component of the pre-existing clearance geometry must remain connected.
// The expanded obstacle is the forbidden center-position region for the pedestrian or robot.
export function retainRoutes(clearance, obstacle) {
  const next = [];
  for (const { radius, components } of clearance) {
    const forbidden = obstacle.buffer(radius + 0.005);
    const remaining = [];
    for (const component of components) {
      if (!component.getEnvelopeInternal().intersects(forbidden.getEnvelopeInternal())) {
        remaining.push(component);
        continue;
      }
      const parts = polygons(cleanArea(subtract(component, forbidden))).filter(part => part.getArea() > 0.01);
      if (parts.length !== 1) return null;
      remaining.push(parts[0]);
    }
    next.push({ radius, components: remaining });
  }
  return next;
}

export function placePlazaFurniture({ seed, plazas, plazaSurface, pedestrian, buildings, curbs, streetFurniture,
  crossings = [], entrances = [], bridges = [], progress }) {
  const findBuilding = spatialIndex(buildings, building => building.shape);
  const findCurb = spatialIndex(curbs);
  const findPlazaGround = spatialIndex(polygons(plazaSurface));
  const findPedestrian = spatialIndex(polygons(pedestrian));
  const findStreet = spatialIndex(streetFurniture, item => item.shape);
  const findProtected = spatialIndex([
    ...buildings.flatMap(({ doors }) => doors.map(({ threshold, outward }) =>
      angularBuffer(line([threshold, offset(threshold, outward, 3.2)]), 0.85))),
    ...crossings.map(({ strip }) => strip.buffer(1.1)),
    ...entrances.map(({ transition }) => transition.buffer(0.7)),
    ...bridges.map(({ shape }) => shape.buffer(0.6)),
    ...streetFurniture.flatMap(item => [item.shape, item.bypass, item.curbLane].filter(Boolean)),
  ]);
  const items = [], stats = [];
  for (const plaza of plazas.filter(space => space.use === 'plaza')) {
    const random = seededRandom(seed + ':plaza-furniture:' + plaza.id);
    const shape = cleanArea(intersection(plaza.shape, union(findPlazaGround(plaza.shape))));
    const area = shape.getArea();
    if (area < 1) continue;
    const core = shape.buffer(-3.2);
    const frontages = frontageSites(shape, plaza.streetSidewalk, findBuilding, findCurb, random);
    const walls = frontages.filter(site => site.role === 'wall');
    const street = frontages.filter(site => site.role === 'street');
    const other = frontages.filter(site => site.role === 'edge');
    const activeWalls = walls.filter(site => site.use === 'mixed-use' || site.use === 'office' || site.use === 'commercial');
    const profile = area < 110 || core.getArea() < 8 || (walls.length > frontages.length * 0.65 && area < 200)
      ? 'neighborhood' : area >= 280 && core.getArea() >= 30 ? 'public' : 'mixed';
    const open = profile !== 'neighborhood';
    const targetCoverage = 0.05 + random() * 0.10;
    const local = shape.buffer(3.5);
    const prior = items.filter(item => item.reservation.getEnvelopeInternal().intersects(local.getEnvelopeInternal()));
    const streetNearby = findStreet(local, 13);
    const existing = union([...streetNearby, ...prior].map(item => item.shape));
    const walk = cleanArea(subtract(intersection(local, union(findPedestrian(local))), existing));
    let clearance = [pedestrianRadius, robotRadius].map(radius => ({ radius, components: polygons(walk.buffer(-radius)) }));
    const existingArea = intersection(shape, existing).getArea();
    let occupiedArea = existingArea;
    const localItems = [];
    const activity = open ? activitySites(shape, core, frontages, area, random) : [];
    const mix = (...groups) => groups.flatMap(group => shuffled(group, random));
    // Install a short, aligned row of spaced bollards on a street-facing edge.
    const bollardRows = new Map();
    for (const site of street) {
      if (!bollardRows.has(site.edgeIndex)) bollardRows.set(site.edgeIndex, []);
      bollardRows.get(site.edgeIndex).push(site);
    }
    const rows = shuffled([...bollardRows.values()].filter(row => row.length >= 2), random);
    const row = rows[0] ?? [];
    const rowStart = Math.floor(random() * Math.max(1, row.length - 4));
    const queues = {
      bench: mix(walls, other, street, activity),
      tree: mix(street, other, activity, walls),
      tableSet: profile === 'public' ? mix(activity, activeWalls, walls, other)
        : open ? mix(activeWalls, activity, walls, other) : mix(activeWalls, walls, other),
      trashBin: mix(walls, street),
      bikeRack: mix(street),
      bollard: row.slice(rowStart, rowStart + 5),
      kiosk: mix(street, activity),
      sculpture: mix(activity),
      fountain: mix(activity),
    };
    const caps = { bench: Math.max(1, Math.ceil(area / 34)), tree: Math.max(1, Math.ceil(area / 45)),
      tableSet: open ? Math.ceil(area / 42) : 1, trashBin: Math.ceil(area / 150),
      bikeRack: open ? Math.min(2, Math.ceil(area / 180)) : 1,
      bollard: open ? 5 : 3, kiosk: 1, sculpture: 1, fountain: 1 };
    const counts = {};
    const occupied = [...prior];
    function place(kind) {
      if ((counts[kind] ?? 0) >= caps[kind] || occupiedArea >= area * targetCoverage) return false;
      while (queues[kind].length) {
        const site = queues[kind].shift();
        const item = plazaFurnitureFootprint(kind, site, profile, random);
        const { shape: body, center, reservation, service } = item;
        const size = body.getArea();
        if (occupiedArea + size > area * 0.15 + 1e-6 || !shape.covers(body) || !walk.covers(body)) continue;
        if (service && (!shape.covers(service) || !walk.covers(service))) continue;
        if (findProtected(reservation).some(protectedArea => protectedArea.intersects(reservation))) continue;
        if (occupied.some(other => other.reservation.intersects(reservation) ||
            (other.kind === kind && distance(center, other.center) < spacing[kind]))) continue;
        if (kind === 'trashBin' && [...streetNearby, ...items].some(other =>
          other.kind === 'trashBin' && distance(center, other.center) < spacing.trashBin)) continue;
        const next = retainRoutes(clearance, body);
        if (!next) continue;
        clearance = next;
        occupiedArea += size;
        counts[kind] = (counts[kind] ?? 0) + 1;
        const { service: _service, ...record } = item;
        const placed = { ...record, id: streetFurniture.length + items.length + 1, context: 'plaza',
          plazaId: plaza.id, placement: site.role };
        items.push(placed);
        occupied.push(placed);
        localItems.push(placed);
        if (progress && items.length % 25 === 0) progress(items.slice(-25));
        return true;
      }
      return false;
    }

    // Civic landmarks are occasional single features in truly open plazas.
    if (profile === 'public' && random() < 0.09) place(random() < 0.5 ? 'sculpture' : 'fountain');
    if (open && random() < (profile === 'public' ? 0.38 : 0.22)) place('kiosk');
    if (row.length >= 2 && random() < (open ? 0.65 : 0.3)) {
      const count = 2 + Math.floor(random() * (caps.bollard - 1));
      for (let i = 0; i < count; i++) place('bollard');
    }
    place('bench');
    if (open || activeWalls.length || random() < 0.45) place('tableSet');
    place('tree');
    if (open || random() < 0.25) place('bikeRack');
    place('trashBin');
    const fill = open ? ['tree', 'tableSet', 'bench', 'tree', 'bikeRack', 'trashBin'] : ['bench', 'tree', 'tableSet', 'trashBin'];
    while (occupiedArea < area * targetCoverage && shuffled(fill, random).some(kind => place(kind))) {
      // Each successful insertion consumes a site and contributes to the footprint budget.
    }
    stats.push({ plazaId: plaza.id, profile, area, targetCoverage, occupiedArea, coverage: occupiedArea / area, itemCount: localItems.length });
  }
  if (progress && items.length % 25) progress(items.slice(-(items.length % 25)));
  return { items, stats };
}
