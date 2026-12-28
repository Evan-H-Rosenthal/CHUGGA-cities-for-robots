import { seededRandom } from '../geometry/street-vectors.js';
import { angularBuffer, cleanArea, intersection, line, point, polygons, spatialIndex, subtract, union, write, xy } from '../geometry/geometry.js';
import { furnitureRectangle } from '../furnishings/furniture.js';
import { plazaFurnitureFootprint, retainRoutes } from './plaza-furniture.js';
import { analyzePlaza, describePlazaDesign } from './plaza-design.js';
import { robotDefaults } from '../pedestrian/robot.js';

const robotRadius = Math.hypot(robotDefaults.width, robotDefaults.length) / 2 + robotDefaults.margin;
const offset = (at, vector, distance) => at.map((value, i) => value + vector[i] * distance);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const distances = { tree: 4.5, bench: 2.8, tableSet: 3.1, bikeRack: 2.5, planter: 2.2,
  bollard: 1.95, trashBin: 13, streetlight: 14, sign: 8, kiosk: 8, fountain: 8, sculpture: 8 };
const setbacks = { tree: 1.25, bench: 0.45, tableSet: 1.5, bikeRack: 1.12,
  planter: 0.55, bollard: 0.28, trashBin: 0.45, streetlight: 0.32, sign: 0.32, kiosk: 1.45 };

function edgeCandidates(kind, frontages) {
  return frontages.filter(site => !['bikeRack', 'bollard'].includes(kind) || site.role === 'street').map(site => ({
    ...site, center: offset(site.at, site.inward, kind === 'tree' && site.role === 'wall' ? 1.9 : setbacks[kind] ?? 1.4),
  }));
}

function clusterCandidates(anchor, spacing, span = 1) {
  const candidates = [];
  for (let a = -span; a <= span; a++) for (let b = -span; b <= span; b++) {
    candidates.push({ ...anchor, role: 'activity', center: offset(offset(anchor.at, anchor.tangent, a * spacing), anchor.inward, b * spacing),
      clusterOffset: Math.hypot(a, b) });
  }
  return candidates;
}

function rowCandidates(sites, preferStreet = true) {
  const rows = new Map();
  for (const site of sites) {
    if (!rows.has(site.edgeIndex)) rows.set(site.edgeIndex, []);
    rows.get(site.edgeIndex).push(site);
  }
  return [...rows.values()].sort((a, b) => (
    b.length + (preferStreet && b[0].role === 'street' ? 2 : 0)
  ) - (a.length + (preferStreet && a[0].role === 'street' ? 2 : 0)))[0] ?? [];
}

export function occupiedFootprint(item, site) {
  const { kind, center, shape } = item;
  const { tangent, inward } = site;
  if (kind === 'tableSet') {
    const directions = [tangent, tangent.map(v => -v), ...(item.chairCount === 4 ? [inward, inward.map(v => -v)] : [])];
    return union([shape, ...directions.map(direction =>
      furnitureRectangle(offset(center, direction, item.assetVariant === 'bistro' ? 0.67 : 0.85), [-direction[1], direction[0]], direction, 0.65, 0.75))]);
  }
  if (kind === 'bikeRack') {
    // A bank of three parked bicycles projects into the plaza from the rack.
    return union([shape, ...[-0.62, 0, 0.62].map(amount =>
      furnitureRectangle(offset(center, tangent, amount), inward, tangent, 1.85, 0.58))]);
  }
  if (kind === 'bench') {
    return union([shape, furnitureRectangle(offset(center, inward, 0.24), tangent, inward, item.length, 0.75)]);
  }
  return shape;
}

function suitability(kind, site, design, group, items, anchor, randomTie) {
  const { center, role, use, tangent } = site;
  const { zones, circulation } = design;
  const at = point(center);
  const active = use === 'commercial' || use === 'mixed-use';
  const contextual = {
    tree: (role === 'street' ? 4 : role === 'activity' ? 3 : 1),
    bench: role === 'wall' ? 7 : role === 'activity' ? 4 : 2,
    tableSet: (role === 'activity' ? 5 : 1) + (active ? 4 : 0),
    bikeRack: role === 'street' ? 7 : 0,
    planter: role === 'street' ? 5 : role === 'wall' ? 3 : 1,
    bollard: role === 'street' ? 8 : 0,
    trashBin: role === 'wall' || role === 'street' ? 5 : 1,
    streetlight: role === 'street' ? 4 : 2,
    sign: role === 'street' ? 5 : 1,
    kiosk: role === 'activity' ? 5 : role === 'street' ? 4 : 1,
    fountain: role === 'activity' ? 5 : 0,
    sculpture: role === 'activity' ? 5 : 0,
  };
  let score = contextual[kind] ?? 0;
  if (kind === 'tableSet' || kind === 'kiosk') score += zones.activity.covers(at) ? 4 : -3;
  if (kind === 'tree' || kind === 'planter') score += zones.streetTransition.covers(at) ? 2 : 0;
  if (kind === 'bikeRack' || kind === 'sign') {
    const entranceDistance = Math.min(20, ...circulation.doorAnchors.map(door => distance(door, center)));
    score += 4 - entranceDistance / 5;
  }
  if (kind === 'bollard' || kind === 'planter') {
    const portalDistance = Math.min(15, ...circulation.portals.map(portal => distance(portal, center)));
    score += Math.max(0, 3 - Math.abs(portalDistance - 2.5));
  }
  // Favor sites with room for the furniture and its operating envelope, and supporting
  // fixtures close enough to the circulation corridor to serve it without obstructing it.
  const preferredDepth = kind === 'tableSet' || kind === 'kiosk' ? 1.7 : kind === 'tree' || kind === 'bikeRack' ? 1.1 : 0.4;
  score += Math.min(2, 2 * site.availableDepth / preferredDepth);
  if (Number.isFinite(site.routeDistance)) {
    const preferredRouteDistance = ['trashBin', 'sign', 'streetlight', 'bollard'].includes(kind) ? 1.3 : 2.5;
    score += Math.max(0, 2.5 - Math.abs(site.routeDistance - preferredRouteDistance));
  }
  if (anchor) score -= distance(anchor, center) * 0.35;
  const members = items.filter(item => item.group === group);
  if (members.length) {
    const nearest = Math.min(...members.map(item => distance(item.center, center)));
    const desired = distances[kind] ?? 3;
    score += 5 - Math.abs(nearest - desired) * 1.25;
    const axis = [Math.cos(members[0].bearingRadians), Math.sin(members[0].bearingRadians)];
    score += Math.abs(dot(axis, tangent)) * 2.5;
  }
  if (['trashBin', 'streetlight', 'sign', 'bench'].includes(kind)) {
    const features = items.filter(item => ['tree', 'tableSet', 'kiosk', 'fountain', 'sculpture'].includes(item.kind));
    const nearest = Math.min(15, ...features.map(item => distance(center, item.center)));
    score += Math.max(0, 4 - Math.abs(nearest - 2.8)) * 0.8;
  }
  return score + randomTie;
}

function faceFeature(site, design, items) {
  if (site.role === 'wall') return site;
  const feature = items.filter(item => ['tree', 'fountain', 'sculpture'].includes(item.kind))
    .sort((a, b) => distance(site.center, a.center) - distance(site.center, b.center))[0];
  const target = feature?.center ?? design.circulation.hub;
  if (!target || distance(site.center, target) < 0.5) return site;
  const inward = target.map((v, i) => (v - site.center[i]) / distance(site.center, target));
  return { ...site, inward, tangent: [inward[1], -inward[0]] };
}

export function placeDesignedPlazaFurniture({ seed, plazas, plazaSurface, pedestrian, buildings, curbs, streetFurniture,
  crossings = [], entrances = [], bridges = [], progress }) {
  const findBuilding = spatialIndex(buildings, building => building.shape);
  const findCurb = spatialIndex(curbs);
  const findPlaza = spatialIndex(polygons(plazaSurface));
  const findWalk = spatialIndex(polygons(pedestrian));
  const findStreet = spatialIndex(streetFurniture, item => item.shape);
  const findCrossings = spatialIndex(crossings, crossing => crossing.strip);
  const findProtected = spatialIndex([
    ...buildings.flatMap(({ doors }) => doors.map(({ threshold, outward }) =>
      angularBuffer(line([threshold, offset(threshold, outward, 3.2)]), 0.85))),
    ...crossings.map(({ strip }) => strip.buffer(1.1)),
    ...entrances.map(({ transition }) => transition.buffer(0.7)),
    ...bridges.map(({ shape }) => shape.buffer(0.6)),
    ...streetFurniture.flatMap(item => [item.shape, item.bypass, item.curbLane].filter(Boolean)),
  ]);
  const items = [], stats = [], designs = [];
  for (const plaza of plazas.filter(space => space.use === 'plaza')) {
    const random = seededRandom(seed + ':designed-plaza:' + plaza.id);
    const shape = cleanArea(intersection(plaza.shape, union(findPlaza(plaza.shape))));
    const area = shape.getArea();
    if (area < 1) continue;
    const neighborhood = shape.buffer(4);
    const prior = items.filter(item => item.reservation.getEnvelopeInternal().intersects(neighborhood.getEnvelopeInternal()));
    const adjacentStreet = findStreet(neighborhood, 13);
    const existing = union([...adjacentStreet.map(item => item.shape), ...prior.map(item => item.occupiedShape)]);
    const walk = cleanArea(subtract(intersection(neighborhood, union(findWalk(neighborhood))), existing));
    const design = analyzePlaza({ plaza, shape, walk, findBuilding, findCurb,
      buildings: findBuilding(neighborhood, 4), entrances, crossings: findCrossings(neighborhood, 4), random });
    designs.push(describePlazaDesign(plaza, design));
    const { archetype, frontages, anchors, focalAt, frame, zones } = design;
    const compact = ['residential-courtyard', 'pocket-plaza', 'pedestrian-thoroughfare'].includes(archetype);
    const profile = compact ? 'neighborhood' : archetype === 'public-square' ? 'public' : 'mixed';
    const local = [];
    let clearance = [0.75, robotRadius].map(radius => ({ radius, components: polygons(walk.buffer(-radius)) }));
    const protectedSpace = union([zones.circulation, zones.openSpace]);
    let physicalArea = intersection(shape, existing).getArea(), operatingArea = physicalArea;

    function install(kind, candidates, group, count, anchor = null, minimumGap = distances[kind]) {
      const remaining = candidates.map(site => {
        const at = point(site.center);
        return { site: { ...site, availableDepth: shape.getBoundary().distance(at),
          routeDistance: zones.circulation.isEmpty() ? Infinity : zones.circulation.distance(at) }, tie: random() * 0.12 };
      });
      let placedCount = 0;
      let rescore = true;
      while (remaining.length && placedCount < count) {
        if (rescore) {
          remaining.forEach(candidate => {
            candidate.score = suitability(kind, candidate.site, design, group, local, anchor, candidate.tie);
          });
          remaining.sort((a, b) => b.score - a.score);
          rescore = false;
        }
        let { site } = remaining.shift();
        if (kind === 'bench') site = faceFeature(site, design, local);
        const item = plazaFurnitureFootprint(kind, { ...site, at: site.center, role: 'activity' }, profile, random);
        const occupiedShape = cleanArea(occupiedFootprint(item, site));
        const reservation = cleanArea(union([item.reservation, occupiedShape.buffer(0.12)]));
        if (physicalArea + item.shape.getArea() > area * 0.15 || operatingArea + occupiedShape.getArea() > area * 0.22) continue;
        if (!shape.covers(occupiedShape) || !walk.covers(reservation) || !shape.covers(reservation)) continue;
        if (occupiedShape.intersects(protectedSpace) || reservation.intersects(zones.circulation)) continue;
        if (findProtected(reservation).some(keepout => keepout.intersects(reservation))) continue;
        if ([...prior, ...local].some(other => other.reservation.intersects(reservation) ||
          (other.kind === kind && distance(item.center, other.center) < minimumGap))) continue;
        if (kind === 'trashBin' && [...adjacentStreet, ...items].some(other => other.kind === kind && distance(other.center, item.center) < 13)) continue;
        const next = retainRoutes(clearance, occupiedShape);
        if (!next) continue;
        clearance = next;
        physicalArea += item.shape.getArea();
        operatingArea += occupiedShape.getArea();
        const { service, ...record } = item;
        const placed = { ...record, reservation, occupiedShape, id: streetFurniture.length + items.length + 1,
          context: 'plaza', plazaId: plaza.id, archetype, group, placement: site.role };
        items.push(placed);
        local.push(placed);
        placedCount++;
        rescore = true;
        if (progress && items.length % 25 === 0) progress(items.slice(-25));
      }
      return placedCount;
    }

    // Primary landscape and focal layout.
    if (focalAt && area >= 280 && ['public-square', 'office-forecourt'].includes(archetype) && random() < 0.09) {
      install(random() < 0.5 ? 'sculpture' : 'fountain', [{ ...frame, center: focalAt, role: 'activity' }], 'focal-feature', 1);
    }
    const treeCount = Math.min(plaza.publicReserve ? 20 : 7, Math.max(1, Math.ceil(area / 105)));
    const treeSites = edgeCandidates('tree', frontages);
    if (plaza.publicReserve) {
      // Space planting stations around the circular frontage instead of packing one arc.
      const center = xy(shape.getCentroid().getCoordinate());
      const bearing = site => (Math.atan2(site.center[1] - center[1], site.center[0] - center[0]) + Math.PI * 2) % (Math.PI * 2);
      const perimeter = treeSites.filter(site => site.role === 'street');
      const sector = Math.PI * 2 / treeCount;
      for (let i = 0; i < treeCount; i++) {
        const group = perimeter.filter(site => Math.floor(bearing(site) / sector) === i);
        install('tree', group, 'perimeter-trees', 1);
      }
    } else if (archetype === 'public-square') {
      install('tree', treeSites.filter(site => site.role === 'street' || site.role === 'edge'), 'perimeter-trees', treeCount);
    } else if (archetype === 'residential-courtyard' && anchors.length && area >= 120) {
      install('tree', clusterCandidates(anchors[0], 4.5), 'tree-grove', Math.min(treeCount, 4), anchors[0].at);
    } else {
      const row = rowCandidates(treeSites, true);
      const placed = install('tree', row, 'tree-row', treeCount);
      if (!placed && anchors.length) install('tree', clusterCandidates(anchors[0], 4.5), 'focal-tree', 1, anchors[0].at);
    }
    if (['commercial-terrace', 'office-forecourt', 'public-square'].includes(archetype)) {
      install('planter', edgeCandidates('planter', frontages), 'boundary-planters', Math.min(4, Math.ceil(area / 130)));
    }

    // Activity clusters use their selected shared anchor and bearing.
    const commercial = design.context.uses.commercial ?? 0;
    const dining = archetype === 'commercial-terrace' || (archetype === 'public-square' && (commercial > 0.1 || area >= 300 && random() < 0.45)) ||
      (archetype === 'office-forecourt' && area >= 120) || (archetype === 'residential-courtyard' && area >= 80 && random() < 0.55) ||
      (archetype === 'pocket-plaza' && commercial > 0.3);
    if (dining) {
      const groupCount = archetype === 'commercial-terrace' && area >= 250 ? 2 : 1;
      for (const [index, anchor] of anchors.slice(0, groupCount).entries()) {
        install('tableSet', clusterCandidates(anchor, 3.1), 'dining-' + (index + 1),
          compact ? 1 : Math.min(5, Math.max(2, Math.floor(area / 80))), anchor.at);
      }
    }
    if (area >= 150 && ['commercial-terrace', 'public-square'].includes(archetype) && random() < 0.28) {
      install('kiosk', [...edgeCandidates('kiosk', frontages), ...anchors.flatMap(anchor => clusterCandidates(anchor, 3.1))], 'kiosk', 1);
    }
    const benchSites = [...edgeCandidates('bench', frontages), ...anchors.flatMap(anchor => clusterCandidates(anchor, 3.1))];
    install('bench', benchSites, 'seating', Math.min(6, Math.max(1, Math.ceil(area / 85))));
    const rackSites = edgeCandidates('bikeRack', frontages);
    const bankGroups = new Map();
    for (const site of rackSites) {
      if (!bankGroups.has(site.edgeIndex)) bankGroups.set(site.edgeIndex, []);
      bankGroups.get(site.edgeIndex).push(site);
    }
    const bank = [...bankGroups.values()].sort((a, b) => {
      const nearest = group => Math.min(20, ...group.flatMap(site => design.circulation.doorAnchors.map(door => distance(site.center, door))));
      return nearest(a) - nearest(b) || b.length - a.length;
    })[0] ?? [];
    if (area >= 60 && (commercial > 0.1 || archetype === 'office-forecourt' || random() < 0.4)) {
      install('bikeRack', bank, 'bike-bank', area >= 150 ? 2 : 1);
    }
    // Supporting fixtures complement activities and frame the street transition.
    install('trashBin', edgeCandidates('trashBin', frontages.filter(site => site.role !== 'edge')), 'waste', Math.min(3, Math.ceil(area / 170)));
    if (area >= 70) install('streetlight', edgeCandidates('streetlight', frontages), 'lighting', Math.min(4, Math.ceil(area / 170)));
    if (['public-square', 'commercial-terrace', 'office-forecourt'].includes(archetype) && area >= 130) {
      install('sign', edgeCandidates('sign', frontages.filter(site => site.role === 'street')), 'wayfinding', 1);
    }
    if (area >= 75) {
      const row = rowCandidates(edgeCandidates('bollard', frontages));
      if (row.length >= 2) install('bollard', row, 'street-transition', Math.min(4, Math.ceil(area / 90) + 1));
    }
    stats.push({ plazaId: plaza.id, profile: archetype, archetype, area, occupiedArea: physicalArea,
      operatingArea, coverage: physicalArea / area, operatingCoverage: operatingArea / area, itemCount: local.length });
  }
  if (progress && items.length % 25) progress(items.slice(-(items.length % 25)));
  return { items, stats, designs };
}
