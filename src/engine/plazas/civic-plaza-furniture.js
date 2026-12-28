import { cleanArea, empty, intersection, line, lines, point, polygon, polygons, subtract, union, write, xy } from '../geometry/geometry.js';
import { seededRandom } from '../geometry/street-vectors.js';

const tau = 2 * Math.PI;
const normal = angle => (angle % tau + tau) % tau;
const heading = (center, at) => normal(Math.atan2(at[1] - center[1], at[0] - center[0]));
const radial = angle => [Math.cos(angle), Math.sin(angle)];
const tangent = angle => [-Math.sin(angle), Math.cos(angle)];
const polar = (center, radius, angle) => [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const disk = (center, radius) => point(center).buffer(radius, 40);
const clamp = value => Math.max(0, Math.min(1, value));
const angleDistance = (a, b) => Math.min(normal(a - b), normal(b - a));

function wedge(center, reach, start, end) {
  if (end - start >= tau - 1e-8) return disk(center, reach);
  const steps = Math.max(2, Math.ceil((end - start) * reach / 2));
  return polygon([center, ...Array.from({ length: steps + 1 }, (_, i) =>
    polar(center, reach, start + (end - start) * i / steps))]);
}

function circlePoints(center, radius) {
  return Array.from({ length: 161 }, (_, i) => polar(center, radius, i / 160 * tau));
}

function site(kind, center, radius, angle, facing = 'outward', extras = {}) {
  const inward = radial(angle).map(v => facing === 'inward' ? -v : v);
  return { kind, site: { center: polar(center, radius, angle), tangent: tangent(angle), inward, role: 'activity' }, ...extras };
}

function module(type, variant, sites, angle, curved = false, allowSingle = false) {
  return { type, variant, sites, axis: tangent(angle), alignment: 1, suitability: 1, rank: 1, curved, allowSingle };
}

function accessPlan(plaza, shape, walk, entrances, crossings) {
  const { center, parkRadius, roadwayRadius } = plaza.civicCenter;
  // The candidate already excludes the 2.4 m park sidewalk and 2.25 m curb
  // sidewalk. Add clear margins to achieve a ~3 m inner and 2.75 m outer walk.
  const inner = parkRadius + 0.85;
  const outer = roadwayRadius - 3.05 - 2.25 - 0.5;
  const innerPromenade = cleanArea(intersection(shape, disk(center, inner)));
  const outerPromenade = cleanArea(subtract(shape, disk(center, outer)));
  const fullInnerPromenade = cleanArea(intersection(walk, subtract(disk(center, inner),
    disk(center, Math.max(0.1, parkRadius - 2.4 + 0.225)))));
  const fullOuterPromenade = cleanArea(intersection(walk, subtract(disk(center, roadwayRadius - 3.05), disk(center, outer))));
  const gates = entrances.filter(gate => gate.sidewalkProbe &&
    Math.abs(distance(gate.sidewalkProbe, center) - parkRadius) <= 5 &&
    shape.isWithinDistance(point(gate.sidewalkProbe), 5)).map(gate => gate.sidewalkProbe);
  const landings = crossings.flatMap(crossing => crossing.ends ?? []).filter(end => end.probe &&
    Math.abs(distance(end.probe, center) - (roadwayRadius - 3.05)) < 5 &&
    shape.isWithinDistance(point(end.probe), 5)).map(end => end.probe);
  const gateAngles = gates.map(at => heading(center, at));
  const landingAngles = landings.map(at => heading(center, at));
  const meanRadius = Math.max(1, (inner + outer) / 2);
  const axes = [];
  const addAxis = angle => {
    if (axes.every(other => angleDistance(angle, other) * meanRadius > 3)) axes.push(angle);
  };
  // Gates use direct spokes. Nearby curb landings share these spokes via the
  // continuous outer promenade; reserve a further radial link only where the
  // walking distance along that promenade would otherwise be excessive.
  gateAngles.forEach(addAxis);
  if (!axes.length) (plaza.civicCenter.approaches ?? []).map(at => heading(center, at)).forEach(addAxis);
  const landingOrder = [...landingAngles].sort((a, b) => a - b);
  for (const angle of landingOrder) {
    if (!axes.length || Math.min(...axes.map(other => angleDistance(angle, other))) * (outer + 1.2) > 24) addAxis(angle);
  }
  if (!axes.length) [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach(addAxis);
  axes.sort((a, b) => a - b);
  const corridors = axes.map(angle => [polar(center, parkRadius - 2.4, angle), polar(center, roadwayRadius - 3.05, angle)]);
  const landingsToSpokes = landings.map(landing => {
    const start = heading(center, landing);
    const destination = [...axes].sort((a, b) => angleDistance(a, start) - angleDistance(b, start))[0];
    const change = normal(destination - start + Math.PI) - Math.PI;
    const radius = roadwayRadius - 3.05 - 1.2;
    const steps = Math.max(1, Math.ceil(Math.abs(change) * radius / 2));
    return [landing, ...Array.from({ length: steps + 1 }, (_, i) => polar(center, radius, start + change * i / steps))];
  });
  const radialCorridors = cleanArea(intersection(shape, union(corridors.map(path => line(path).buffer(1.45)))));
  const landingLinks = cleanArea(intersection(shape, union(landingsToSpokes.map(path => line(path).buffer(0.8)))));
  const circulation = cleanArea(union([innerPromenade, outerPromenade, radialCorridors, landingLinks]));
  const unique = axes;
  const available = cleanArea(subtract(intersection(shape, walk), circulation));
  const sectors = unique.map((start, id) => {
    const end = unique[id + 1] ?? unique[0] + tau;
    const geometry = cleanArea(intersection(available, wedge(center, roadwayRadius + 4, start, end)));
    return { id, start, end, middle: (start + end) / 2, geometry, area: geometry.getArea() };
  });
  return { center, inner, outer, innerPromenade, outerPromenade, fullInnerPromenade, fullOuterPromenade,
    radialCorridors, circulation, available, sectors,
    gates, landings, corridors, landingsToSpokes, axes, anchor: axes[0], parkRadius, roadwayRadius };
}

function sectorFor(sectors, angle) {
  return sectors.find(sector => sector.start + normal(angle - sector.start) <= sector.end + 1e-8);
}

function emptyAudit() {
  return { rejections: {}, proposalsTested: 0, proposalsAccepted: 0 };
}

function countReject(audit, reason) {
  audit.rejections[reason] = (audit.rejections[reason] ?? 0) + 1;
}

function composition(plan, context, shape, seed, variant, validate) {
  const { center, inner, outer, sectors, circulation } = plan;
  const area = shape.getArea();
  const audit = emptyAudit();
  const rowRadius = inner + Math.max(context.palette.treeWell.size / 2 + 0.35, Math.min(2.1, (outer - inner) * 0.22));
  const activityInner = rowRadius + context.palette.treeWell.size / 2 + 0.5;
  const preferred = [5.2, 5.8, 6.4][variant];
  const count = Math.max(1, Math.round(tau * rowRadius / preferred));
  const step = tau / count;
  const phase = normal(plan.anchor + step * [0.5, 0.25, 0.75][variant]);
  const gatheringTarget = plan.available.getArea() * 0.18;
  const openSector = [...sectors].filter(sector => sector.area >= 30)
    .sort((a, b) => Math.abs(a.area - gatheringTarget) - Math.abs(b.area - gatheringTarget))[0];
  const openSpace = openSector ? cleanArea(subtract(openSector.geometry, disk(center, activityInner))) : empty;
  const protectedSpace = cleanArea(union([circulation, openSpace]));
  const modules = [];
  let clearance = context.clearance, physicalArea = context.existingArea, operatingArea = context.existingArea;
  const committedItems = [];
  const sectorRecords = sectors.map(sector => ({ ...sector, use: sector === openSector ? 'gathering' : 'open', modules: 0 }));
  context.trace?.event('civic-plan', { alternative: variant, preferredTreeSpacing: preferred, rowRadius, phase, plannedTreeStations: count,
    gatheringTarget, gatheringSector: openSector?.id ?? null, availableGeometry: write(plan.available), reservedGeometry: write(protectedSpace), sectors: sectorRecords.map(({ id, area, start, end, use }) => ({ id, area, start, end, use })) });
  const contextFor = (extra = {}) => ({ ...context, tracePhase: 'civic:' + variant, shape, circulation, protectedSpace, clearance,
    earlier: [...context.earlier, ...committedItems], audit, civicComposition: true, ...extra });
  function install(proposal, sector, band) {
    const candidate = validate(proposal, contextFor(), seed + ':composition:' + variant + ':' + sector.id + ':' + proposal.variant);
    if (!candidate) return false;
    if (physicalArea + candidate.physicalArea > area * 0.15 || operatingArea + candidate.operatingArea > area * 0.22) {
      countReject(audit, 'composition-coverage-budget'); context.trace?.event('civic-install', { alternative: variant, candidateId: candidate.traceId, result: 'rejected', reason: 'composition-coverage-budget' }); return false;
    }
    if (modules.some(other => other.boundary.intersects(candidate.boundary) || other.reservation.intersects(candidate.reservation))) {
      countReject(audit, 'module-conflict'); context.trace?.event('civic-install', { alternative: variant, candidateId: candidate.traceId, result: 'rejected', reason: 'module-conflict' }); return false;
    }
    context.trace?.event('civic-install', { alternative: variant, candidateId: candidate.traceId, result: 'installed-in-alternative', sector: sector.id, band });
    modules.push({ ...candidate, sectorId: sector.id, band });
    committedItems.push(...candidate.items);
    clearance = candidate.nextClearance;
    physicalArea += candidate.physicalArea;
    operatingArea += candidate.operatingArea;
    sectorRecords[sector.id].modules++;
    return true;
  }

  // Grid stations are assessed individually for physical fit, then consecutive
  // eligible stations are installed in coherent arc segments as a single module.
  // Skipped stations keep their original angular index and do not shift the row.
  const grids = [];
  function installGrid(radius, name, phaseOffset = 0, excludeOpen = false) {
    const stations = [];
    const gridCount = Math.max(1, Math.round(tau * radius / preferred));
    const gridStep = tau / gridCount;
    for (let i = 0; i < gridCount; i++) {
      const angle = normal(phase + i * gridStep + phaseOffset);
      const sector = sectorFor(sectors, angle);
      const fixture = site('tree', center, radius, angle);
      const station = { index: i, angle, at: fixture.site.center, sectorId: sector?.id ?? null, eligible: false, installed: false };
      stations.push(station);
      if (!sector || excludeOpen && sector === openSector) continue;
      const candidate = validate(module('tree-station', name + '-station-' + i, [fixture], angle, false, true),
        contextFor({ deferClearance: true }), seed + ':' + variant + ':' + name + '-probe-' + i);
      station.eligible = !!candidate;
    }
    // Do not bridge reserved corridors with a row's module boundary.
    for (const sector of sectors) {
      const ordered = stations.filter(station => station.sectorId === sector.id)
        .sort((a, b) => normal(a.angle - sector.start) - normal(b.angle - sector.start));
      const groups = [];
      for (const station of ordered) {
        if (!station.eligible) continue;
        const previous = groups.at(-1)?.at(-1);
        if (previous && normal(station.angle - previous.angle) < gridStep * 1.25) groups.at(-1).push(station);
        else groups.push([station]);
      }
      for (const group of groups) {
        const place = stations => {
          const fixtures = stations.map(station => site('tree', center, radius, station.angle));
          const proposal = module('civic-tree-row', name + '-' + stations[0].index, fixtures, stations[0].angle, true, true);
          if (install(proposal, sector, name)) stations.forEach(station => { station.installed = true; });
          else if (stations.length > 1) {
            const middle = Math.ceil(stations.length / 2);
            place(stations.slice(0, middle)); place(stations.slice(middle));
          }
        };
        if (group.length) place(group);
      }
    }
    grids.push({ name, radius, count: gridCount, spacing: tau * radius / gridCount, phase: normal(phase + phaseOffset), stations });
  }
  if (outer - inner >= context.palette.treeWell.size + 0.7) installGrid(rowRadius, 'primary-landscape');

  // Each activity sector is laid out in polar coordinates. Larger modules
  // have smaller coherent variants, and protected corridors always win.
  const types = ['seating', 'dining', 'amenity'];
  const activityRadius = Math.max(activityInner + 1.3, (activityInner + outer) / 2);
  const kioskCandidates = sectors.filter(sector => sector !== openSector && sector.area >= 36 &&
    (sector.end - sector.start) * activityRadius >= 8 && outer - activityInner >= 4.2);
  const kioskTarget = kioskCandidates.length ? Math.max(1, Math.round(kioskCandidates.length / 3)) : 0;
  const preferredKiosks = new Set([...kioskCandidates].sort((a, b) => b.area - a.area)
    .slice(0, kioskTarget).map(sector => sector.id));
  let usableIndex = 0, kioskSectors = 0;
  for (const sector of sectors) {
    if (sector === openSector || sector.area < 13 || outer - activityInner < 1.8) continue;
    const radius = Math.max(activityInner + 1.3, (activityInner + outer) / 2);
    const arc = (sector.end - sector.start) * radius;
    const regularType = types[(usableIndex++ + variant) % types.length];
    const preferKiosk = kioskCandidates.includes(sector) && kioskSectors < kioskTarget &&
      (preferredKiosks.has(sector.id) || !kioskCandidates.some(candidate => candidate.id > sector.id && preferredKiosks.has(candidate.id)));
    const preferredType = preferKiosk ? 'kiosk' : regularType;
    const preferredTypes = [preferredType, ...['seating', 'dining', 'amenity', 'kiosk'].filter(type => type !== preferredType)];
    const slots = Math.max(1, Math.floor(arc / 7.5));
    let sectorType = null;
    for (const type of preferredTypes) {
      if (sectorType) break;
      if (type === 'kiosk' && (arc < 7 || outer - activityInner < 4.2)) continue;
      if (type === 'dining' && (arc < 5.5 || outer - activityInner < 3)) continue;
      const slotCount = type === 'kiosk' ? Math.max(1, Math.floor(arc / 15)) : slots;
      for (let slot = 0; slot < slotCount; slot++) {
        const angle = sector.start + (sector.end - sector.start) * (slot + 0.5) / slotCount;
        const around = (kind, along, radialOffset = 0, facing = 'outward', extras) =>
          site(kind, center, radius + radialOffset, angle + along / radius, facing, extras);
        let proposals;
        if (type === 'kiosk') {
          // The occupied queue faces inward away from vehicle traffic, with
          // a supporting bin/lamp alongside, all clear of the promenade.
          const kioskRadius = outer - 1.5;
          proposals = [
            [site('kiosk', center, kioskRadius, angle, 'inward', { queueDepth: 2.1 }),
              site('trashBin', center, kioskRadius, angle + 2.35 / kioskRadius)],
            [site('kiosk', center, kioskRadius, angle, 'inward', { queueDepth: 2.1 }),
              site('streetlight', center, kioskRadius, angle - 2.35 / kioskRadius)],
          ];
        } else if (type === 'dining') {
          proposals = [
            [-1.65, 1.65].flatMap(along => [around('tableSet', along, -0.8), around('tableSet', along, 2.45)]),
            [-1.65, 1.65].map(along => around('tableSet', along)),
          ];
        } else if (type === 'amenity') {
          proposals = [
            [around('bikeRack', -1.5, 0.6, 'inward'), around('bikeRack', 1.2, 0.6, 'inward'), around('trashBin', 3.0, 1)],
            [around('bench', -1.2), around('streetlight', 0.3), around('trashBin', 1.5)],
            [around('bench', -0.9), around('streetlight', 0.9)],
          ];
        } else {
          proposals = [
            [around('bench', -1.8, -0.45, 'outward'), around('bench', 1.8, -0.45, 'outward'), around('planter', 0, -0.45)],
            [around('bench', -1.35, 0, 'inward'), around('bench', 1.35, 0, 'inward')],
            [around('bench', -0.8, 0, 'inward'), around('planter', 1.25)],
          ];
        }
        for (const [i, fixtures] of proposals.entries()) {
          if (install(module('civic-' + type, type + '-' + slot + '-variant-' + i, fixtures, angle), sector, 'activity')) {
            sectorType = type;
            break;
          }
        }
      }
    }
    if (sectorType) sectorRecords[sector.id].use = sectorType;
    if (sectorType === 'kiosk') kioskSectors++;
  }

  // A genuinely broad annulus can support a second formal landscape band,
  // with matching angular stations. It is omitted from the gathering sector
  // and wherever the first activity composition already claims the space.
  if (outer - inner >= 11.5 && variant !== 2) {
    installGrid(outer - context.palette.treeWell.size / 2 - 0.35, 'secondary-landscape', 0, true);
  }
  const eligible = grids[0]?.stations.filter(station => station.eligible).length ?? 0;
  const installed = grids[0]?.stations.filter(station => station.installed).length ?? 0;
  const suitableSectors = sectorRecords.filter(sector => sector.use !== 'gathering' && sector.area >= 13);
  const active = suitableSectors.filter(sector => sector.use !== 'open').length;
  const civicUse = new Set(sectorRecords.filter(sector => sector.use !== 'open').map(sector => sector.use));
  const coverage = physicalArea / Math.max(1, area);
  const score = {
    regularity: eligible ? 0.55 * installed / count + 0.45 * installed / eligible : 0,
    sectorActivity: active / Math.max(1, suitableSectors.length),
    variety: clamp(civicUse.size / 4),
    activation: clamp(coverage / 0.12),
    openSpace: openSector ? 1 : 0.6,
    kioskSuitability: kioskTarget ? clamp(kioskSectors / kioskTarget) : 1,
    circulation: 1,
  };
  score.total = 100 * (0.25 * score.regularity + 0.23 * score.sectorActivity + 0.12 * score.variety +
    0.18 * score.activation + 0.08 * score.openSpace + 0.10 * score.kioskSuitability + 0.04 * score.circulation);
  for (const sector of sectorRecords) if (sector.use === 'open' && sector.modules) sector.use = 'landscape';
  context.trace?.event('civic-alternative', { alternative: variant, score, grids, sectors: sectorRecords.map(({ id, area, use, modules }) => ({ id, area, use, modules })), audit,
    physicalArea, operatingArea, kioskTarget, kioskSectors });
  return { index: variant, score, program: sectorRecords.map(sector => sector.use), modules, physicalArea, operatingArea,
    clearance, grids, sectors: sectorRecords, openSpace, audit, coverage, operatingCoverage: operatingArea / Math.max(1, area) };
}

export function planCircularCivicPlaza({ plaza, shape, walk, entrances, crossings, context, seed, validate }) {
  const plan = accessPlan(plaza, shape, walk, entrances, crossings);
  const alternatives = [0, 1, 2].map(variant => composition(plan, context, shape, seed, variant, validate));
  const selected = [...alternatives].sort((a, b) => b.score.total - a.score.total || a.index - b.index)[0];
  const activity = cleanArea(subtract(plan.available, selected.openSpace));
  const promenadeRoutes = [
    circlePoints(plan.center, plan.parkRadius + 0.2),
    circlePoints(plan.center, plan.roadwayRadius - 3.05 - 1.2),
  ];
  const routes = [...plan.corridors, ...plan.landingsToSpokes, ...promenadeRoutes].flatMap(path =>
    lines(intersection(line(path), walk)).map(part => part.getCoordinates().map(xy)));
  const design = {
    archetype: 'public-square',
    context: { area: shape.getArea(), depth: plan.outer - plan.inner, entrances: plan.gates.length, portals: plan.landings.length },
    circulation: { corridors: plan.circulation, routes, portals: plan.landings, doorAnchors: plan.gates,
      unlinkedAnchors: [], hub: null },
    zones: { facade: empty, streetTransition: plan.outerPromenade, activity, focal: empty,
      openSpace: selected.openSpace, circulation: plan.circulation },
    anchors: [], labelAt: plan.center,
  };
  const civic = {
    center: plan.center, innerRadius: plan.inner, outerRadius: plan.outer,
    bands: { innerPromenade: write(plan.fullInnerPromenade), outerPromenade: write(plan.fullOuterPromenade), activity: write(activity) },
    promenadeComponents: { inner: polygons(plan.fullInnerPromenade.buffer(-0.75)).length,
      outer: polygons(plan.fullOuterPromenade.buffer(-0.75)).length },
    radialCorridors: write(plan.radialCorridors),
    landingLinks: plan.landingsToSpokes, accessAxes: plan.axes, gateCount: plan.gates.length, landingCount: plan.landings.length,
    grids: selected.grids,
    sectors: selected.sectors.filter(sector => !sector.geometry.isEmpty()).map(sector => ({
      id: sector.id, start: sector.start, end: sector.end, use: sector.use, area: sector.area,
      geometry: write(sector.geometry), labelAt: xy(sector.geometry.getInteriorPoint().getCoordinate()),
    })),
    audit: selected.audit,
    alternatives: alternatives.map(candidate => ({
      index: candidate.index, coverage: candidate.coverage, operatingCoverage: candidate.operatingCoverage,
      itemCount: candidate.modules.reduce((sum, m) => sum + m.items.length, 0),
      gridBands: candidate.grids.length, score: candidate.score, audit: candidate.audit,
    })),
    reservedArea: plan.circulation.getArea(),
    physicalBudget: shape.getArea() * 0.15, operatingBudget: shape.getArea() * 0.22,
  };
  return { design, alternatives, selected, civic };
}
