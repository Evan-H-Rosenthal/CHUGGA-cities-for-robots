import { seededRandom } from '../geometry/street-vectors.js';
import { angularBuffer, cleanArea, empty, intersection, line, point, polygons, spatialIndex, subtract, union, write, xy } from '../geometry/geometry.js';
import { furnitureRectangle } from '../furnishings/furniture.js';
import { occupiedFootprint } from './designed-plaza-furniture.js';
import { plazaFurnitureFootprint, retainRoutes } from './plaza-furniture.js';
import { analyzePlaza, describePlazaDesign } from './plaza-design.js';
import { architecturalFrontages, architecturalAxes } from './plaza-architecture.js';
import { compositionPrograms, moduleProposals, programSuitability, selectPalette } from './plaza-modules.js';
import { robotDefaults } from '../pedestrian/robot.js';
import { planCircularCivicPlaza } from './civic-plaza-furniture.js';
import { planArchitecturalPlaza } from './architectural-plaza-planner.js';
import { createPlazaTrace } from './plaza-trace.js';
import { refineOrdinaryComposition } from './ordinary-plaza-refinement.js';
import { allocatePlazaAmenities, describeAmenityAllocation } from './plaza-activity-program.js';
import { vendorVariants } from './plaza-activity-settings.js';

const robotRadius = Math.hypot(robotDefaults.width, robotDefaults.length) / 2 + robotDefaults.margin;
const offset = (at, vector, distance) => at.map((value, axis) => value + vector[axis] * distance);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const alignment = (a, b) => Math.max(Math.abs(dot(a, b)), Math.abs(a[0] * b[1] - a[1] * b[0]));
const areaOf = parts => parts.reduce((total, part) => total + part.getArea(), 0);
const clearanceArea = clearance => clearance.reduce((sum, layer) => sum + areaOf(layer.components), 0);
const clamp = value => Math.max(0, Math.min(1, value));

function occupiedItem(spec, palette, profile, random) {
  const { kind, site } = spec;
  const item = plazaFurnitureFootprint(kind, { ...site, at: site.center, role: 'activity' }, profile, random, palette, spec.assetVariant);
  const vendor = kind === 'kiosk' ? vendorVariants[spec.assetVariant] : null;
  const queueDepth = vendor?.queueDepth ?? spec.queueDepth;
  const queue = kind === 'kiosk' && queueDepth
    ? furnitureRectangle(offset(site.center, site.inward, item.width / 2 + queueDepth / 2 + 0.04 + (vendor?.serviceDepth ?? 0)),
      site.tangent, site.inward, vendor ? Math.min(item.length, 1.5) : 1.5, queueDepth) : null;
  const occupiedShape = cleanArea(union([occupiedFootprint(item, site), ...(vendor && item.service ? [item.service] : []), ...(queue ? [queue] : [])]));
  // The parked bikes project beyond the rack. Leave a full access strip beyond them.
  const access = kind === 'bikeRack'
    ? furnitureRectangle(offset(site.center, site.inward, 1.565), site.tangent, site.inward, item.length, 1.2)
    : item.service;
  const reservation = cleanArea(union([item.reservation, occupiedShape.buffer(0.12), ...(access ? [access] : [])]));
  const { service, ...record } = item;
  return { ...record, occupiedShape, reservation, placement: site.role, ...(access && { accessArea: write(access) }),
    ...(queue && { queueGeometry: write(queue) }) };
}

function reject(context, reason) {
  context.trace?.reject(reason, context.tracePhase ?? 'composition', context.traceCandidate);
  if (context.audit) context.audit.rejections[reason] = (context.audit.rejections[reason] ?? 0) + 1;
  return null;
}

function completeModule(proposal, context, seed) {
  const traceCandidate = context.trace?.candidate(proposal, context.tracePhase ?? 'module-validation', seed);
  if (traceCandidate) context = { ...context, traceCandidate };
  if (context.audit) context.audit.proposalsTested++;
  const { shape, walk, protectedSpace, circulation, findProtected, adjacentStreet, earlier, palette, profile, clearance } = context;
  const items = [];
  for (const [i, spec] of proposal.sites.entries()) {
    if (traceCandidate) traceCandidate.fixtureIndex = i;
    if (!shape.covers(point(spec.site.center))) return reject(context, 'center-outside-plaza');
    const random = seededRandom(seed + ':fixture:' + i);
    const item = occupiedItem(spec, palette, profile, random);
    if (traceCandidate) {
      traceCandidate.evaluatedFixtures ??= [];
      traceCandidate.evaluatedFixtures.push({ kind: item.kind, center: item.center, length: item.length, width: item.width,
        bearingRadians: item.bearingRadians, occupiedArea: item.occupiedShape.getArea(), reservationArea: item.reservation.getArea() });
    }
    if (!shape.covers(item.reservation) || !walk.covers(item.reservation)) return reject(context, 'envelope-outside-walkable-plaza');
    if (item.occupiedShape.intersects(protectedSpace) ||
      (item.kind !== 'bollard' && item.reservation.intersects(circulation))) return reject(context, 'reserved-circulation-or-open-space');
    if (findProtected(item.reservation).some(obstacle => obstacle.intersects(item.reservation))) return reject(context, 'entrance-crossing-or-existing-obstacle');
    if ([...items, ...earlier].some(other => other.reservation.intersects(item.reservation))) return reject(context, 'fixture-envelope-conflict');
    if (item.kind === 'trashBin' && [...adjacentStreet, ...earlier, ...items].some(other =>
      other.kind === 'trashBin' && distance(item.center, other.center) < 13)) return reject(context, 'bin-spacing');
    items.push(item);
  }
  if (traceCandidate) traceCandidate.fixtureIndex = null;
  if (items.length < (proposal.allowSingle ? 1 : 2)) return reject(context, 'incomplete-module');
  const occupied = cleanArea(union(items.map(item => item.occupiedShape)));
  const reservation = cleanArea(union(items.map(item => item.reservation)));
  // A module boundary reserves the arrangement's internal spacing as a unit.
  // Curved rows use a narrow connecting strip, since their convex hull would cover the park.
  const treeCenters = items.filter(item => item.kind === 'tree').map(item => item.center);
  const boundary = proposal.curved && treeCenters.length >= 2 ?
    cleanArea(union([reservation, line(treeCenters).buffer(0.42)])) : reservation.convexHull();
  if (!shape.covers(boundary)) return reject(context, 'module-boundary-outside-plaza');
  const physicalArea = items.reduce((sum, item) => sum + item.shape.getArea(), 0);
  if (physicalArea > shape.getArea() * 0.15 || occupied.getArea() > shape.getArea() * 0.22) return reject(context, 'module-coverage-budget');
  const nextClearance = context.deferClearance ? clearance : retainRoutes(clearance, occupied);
  if (!nextClearance) return reject(context, 'robot-or-pedestrian-clearance');
  if (context.audit) context.audit.proposalsAccepted++;
  if (traceCandidate) Object.assign(traceCandidate, { fixtureIndex: null, result: 'valid', physicalArea, operatingArea: occupied.getArea(),
    clearanceTest: context.deferClearance ? 'deferred' : 'passed' });
  return { ...(traceCandidate && { traceId: traceCandidate.id }), type: proposal.type, variant: proposal.variant, items, occupied, reservation, boundary, physicalArea,
    ...(context.civicComposition && { nextClearance }), operatingArea: occupied.getArea(), axis: proposal.axis, alignment: proposal.alignment,
    suitability: clamp(proposal.suitability), rank: proposal.rank };
}

function moduleLibrary(type, context, architecture, design, options, seed) {
  const proposals = moduleProposals(type, architecture, design, context.palette, options);
  context.trace?.event('module-library', { moduleType: type, generatedCount: proposals.length });
  const variants = new Map();
  for (const proposal of proposals) {
    if (!variants.has(proposal.variant)) variants.set(proposal.variant, []);
    variants.get(proposal.variant).push(proposal);
  }
  const candidates = [];
  // Retain a bounded catalogue of complete variants so later compositions can
  // choose a smaller arrangement when the larger one conflicts with another module.
  for (const [variant, choices] of variants) {
    let accepted = 0;
    for (const [index, proposal] of choices.slice(0, 9).entries()) {
      const module = completeModule(proposal, { ...context, tracePhase: 'library:' + type }, seed + ':' + type + ':' + variant + ':' + index);
      if (!module) continue;
      candidates.push(module);
      if (++accepted >= (options.circular && type === 'tree-row' ? 4 : 2)) break;
    }
    if (candidates.length >= 10) break;
  }
  return candidates;
}

function usableOpenSpace(shape, modules) {
  const remaining = cleanArea(subtract(shape, union(modules.map(module => module.boundary))));
  const core = polygons(remaining.buffer(-0.75));
  return { remaining, core, largest: Math.max(0, ...core.map(part => part.getArea())) };
}

function functionalProgram(design, modules) {
  const types = new Set(modules.map(module => module.type));
  const landscape = types.has('tree-row') || types.has('seating-island');
  const dining = types.has('dining-terrace');
  const amenity = types.has('amenity-station');
  const framing = types.has('entrance-framing');
  const focal = landscape || types.has('landmark-ensemble');
  switch (design.archetype) {
    case 'commercial-terrace': return 0.65 * dining + 0.20 * landscape + 0.15 * (amenity || framing);
    case 'office-forecourt': return 0.55 * focal + 0.30 * framing + 0.15 * amenity;
    case 'public-square': return 0.55 * focal + 0.30 * types.has('seating-island') + 0.15 * (amenity || dining || framing);
    case 'residential-courtyard': return 0.65 * (types.has('seating-island') || types.has('tree-row')) + 0.35 * (amenity || framing);
    case 'pedestrian-thoroughfare': return 0.65 * (types.has('tree-row') || framing) + 0.35 * amenity;
    default: return types.size ? 1 : 0;
  }
}

function scoreComposition(shape, design, architecture, program, modules, clearance, originalClearance, baseOpen) {
  if (!modules.length) return { total: 0, functional: 0, alignment: 0, coherence: 0, circulation: 1, openSpace: 1, completeness: 0 };
  const siteFit = modules.reduce((sum, module) => sum +
    (programSuitability(design.archetype, module.type) + module.suitability) / 2, 0) / modules.length;
  const functional = 0.65 * functionalProgram(design, modules) + 0.35 * siteFit;
  const axisAlignment = modules.reduce((sum, module) => sum + Math.max(module.alignment * 0.85, alignment(module.axis, architecture.frame.tangent)), 0) / modules.length;
  // Compatible axes and deliberate module separation are evaluated for the whole plaza.
  const pairs = modules.flatMap((module, i) => modules.slice(i + 1).map(other => alignment(module.axis, other.axis)));
  const coherence = pairs.length ? pairs.reduce((sum, value) => sum + value, 0) / pairs.length : 1;
  const open = usableOpenSpace(shape, modules);
  const openSpace = clamp(open.largest / Math.max(baseOpen.largest, 0.1));
  const circulation = clamp(clearanceArea(clearance) / Math.max(clearanceArea(originalClearance), 0.1));
  const completeness = modules.length / program.length;
  const total = 100 * (0.32 * functional + 0.12 * axisAlignment + 0.12 * coherence +
    0.18 * clamp(openSpace / 0.78) + 0.16 * clamp(circulation / 0.86) + 0.10 * completeness);
  return { total, functional, siteFit, alignment: axisAlignment, coherence, circulation, openSpace, completeness };
}

function assemble(program, context, library, preference) {
  context = { ...context, tracePhase: 'assembly:' + preference };
  context.trace?.event('assembly-start', { alternative: preference, program });
  const decision = (module, result, reason) => context.trace?.event('assembly-candidate', {
    alternative: preference, candidateId: module.traceId, result, ...(reason && { reason }),
  });
  const modules = [];
  let clearance = context.clearance;
  let physicalArea = context.existingArea, operatingArea = context.existingArea;
  const area = context.shape.getArea();
  for (const type of program) {
    const candidates = library(type);
    // Alternate compositions search the same coherent modules in different orders.
    // The preference is over complete arrangements, never the poses of single fixtures.
    const ranked = [...candidates].sort((a, b) => b.rank - a.rank || b.suitability - a.suitability);
    const shift = preference % Math.max(1, ranked.length);
    const ordered = preference ? [...ranked.slice(shift), ...ranked.slice(0, shift)] : ranked;
    for (const module of ordered) {
      if (physicalArea + module.physicalArea > area * 0.15 || operatingArea + module.operatingArea > area * 0.22) { reject(context, 'composition-coverage-budget'); decision(module, 'rejected', 'composition-coverage-budget'); continue; }
      if (modules.some(other => other.boundary.intersects(module.boundary) || other.reservation.intersects(module.reservation))) { reject(context, 'module-conflict'); decision(module, 'rejected', 'module-conflict'); continue; }
      if (module.items.some(item => item.kind === 'trashBin' && modules.some(other => other.items.some(member =>
        member.kind === 'trashBin' && distance(item.center, member.center) < 13)))) { reject(context, 'composition-bin-spacing'); decision(module, 'rejected', 'composition-bin-spacing'); continue; }
      const next = retainRoutes(clearance, module.occupied);
      if (!next) { reject(context, 'composition-clearance'); decision(module, 'rejected', 'composition-clearance'); continue; }
      // Commit all members and clearance changes together.
      modules.push(module);
      decision(module, 'installed-in-alternative');
      clearance = next;
      physicalArea += module.physicalArea;
      operatingArea += module.operatingArea;
      break;
    }
  }
  return { program, modules, clearance, physicalArea, operatingArea };
}

export function placeComposedPlazaFurniture({ seed, plazas, plazaSurface, pedestrian, buildings, curbs, streetFurniture,
  crossings = [], entrances = [], bridges = [], progress, auditCircular = false, refinedOrdinary = false, tracePlazas = false, architecturalPlazas = false, activityPlazas = false, amenitySettings, preallocatedAmenities, activityRobot = robotDefaults }) {
  const findBuilding = spatialIndex(buildings, building => building.shape);
  const findCurb = spatialIndex(curbs);
  const findPlaza = spatialIndex(polygons(plazaSurface));
  const findWalk = spatialIndex(polygons(pedestrian));
  const findStreet = spatialIndex(streetFurniture, item => item.occupiedShape ?? item.shape);
  const findCrossings = spatialIndex(crossings, crossing => crossing.strip);
  const findProtected = spatialIndex([
    ...buildings.flatMap(({ doors }) => doors.map(({ threshold, outward }) =>
      angularBuffer(line([threshold, offset(threshold, outward, 3.2)]), 0.85))),
    ...crossings.map(({ strip }) => strip.buffer(1.1)),
    ...entrances.map(({ transition }) => transition.buffer(0.7)),
    ...bridges.map(({ shape }) => shape.buffer(0.6)),
    ...streetFurniture.flatMap(item => [item.occupiedShape ?? item.shape, item.bypass, item.curbLane].filter(Boolean)),
  ]);
  const items = [], stats = [], designs = [], traces = [];
  const allocation = activityPlazas ? preallocatedAmenities ?? allocatePlazaAmenities(plazas, seed, amenitySettings, findBuilding) : null;
  for (const plaza of plazas.filter(space => space.use === 'plaza')) {
    const random = seededRandom(seed + ':composed-plaza:' + plaza.id);
    const shape = cleanArea(intersection(plaza.shape, union(findPlaza(plaza.shape))));
    const area = shape.getArea();
    const trace = tracePlazas ? createPlazaTrace(plaza.id) : null;
    if (trace) traces.push(trace.records);
    if (area < 1) { trace?.event('skipped', { reason: 'usable-plaza-below-1m2', area }); continue; }
    const neighborhood = shape.buffer(4);
    const earlier = items.filter(item => item.reservation.getEnvelopeInternal().intersects(neighborhood.getEnvelopeInternal()));
    const adjacentStreet = findStreet(neighborhood, 13);
    const existing = union([...adjacentStreet.map(item => item.occupiedShape ?? item.shape), ...earlier.map(item => item.occupiedShape)]);
    const walk = cleanArea(subtract(intersection(neighborhood, union(findWalk(neighborhood))), existing));
    const adjacentBuildings = findBuilding(neighborhood, 4);
    const architecture = architecturalFrontages(shape, plaza, findBuilding, findCurb);
    const civicMode = !!plaza.civicCenter;
    const nearbyCrossings = findCrossings(neighborhood, 4);
    let design = civicMode ? { archetype: 'public-square', context: { depth: 0 } } :
      analyzePlaza({ plaza, shape, walk, findBuilding, findCurb, buildings: adjacentBuildings,
        entrances, crossings: nearbyCrossings, random, architecture, sharedPlanning: architecturalPlazas });
    const compact = ['residential-courtyard', 'pocket-plaza', 'pedestrian-thoroughfare'].includes(design.archetype);
    const palette = selectPalette(design.archetype, random);
    const profile = compact ? 'neighborhood' : design.archetype === 'public-square' ? 'public' : 'mixed';
    const requiredRadius = activityPlazas && !civicMode ? Math.hypot(activityRobot.width,activityRobot.length)/2 + activityRobot.margin : robotRadius;
    const clearance = [0.75, requiredRadius].map(radius => ({ radius, components: polygons(walk.buffer(-radius)) }));
    const vehicleEntries = findCrossings(neighborhood, 4).flatMap(crossing => (crossing.ends ?? [])
      .filter(end => end.ramp && shape.isWithinDistance(point(end.curb), 4))
      .map(end => ({ curb: end.curb, towardCrossing: end.ramp.towardCrossing })));
    const options = { circular: !!plaza.publicReserve, vehicleEntries,
      kiosk: area >= 180 && ['public-square', 'commercial-terrace'].includes(design.archetype) && random() < 0.28,
      landmark: area >= 125 && design.context.depth >= 5 && design.archetype !== 'pedestrian-thoroughfare' && random() < 0.16
        ? (area >= 185 && random() < 0.5 ? 'fountain' : 'sculpture') : null };
    const context = { ...(trace && { trace }), shape, walk, protectedSpace: civicMode ? empty : union([design.zones.circulation, design.zones.openSpace]),
      circulation: civicMode ? empty : design.zones.circulation, earlier, adjacentStreet, findProtected, palette, profile, clearance,
      existingArea: intersection(shape, existing).getArea() };
    if (auditCircular && plaza.publicReserve && !civicMode) context.audit = {
      rejections: {}, proposalsTested: 0, proposalsAccepted: 0,
      reservedArea: context.protectedSpace.getArea(), physicalBudget: area * 0.15, operatingBudget: area * 0.22,
    };
    trace?.event('strategy', { strategy: civicMode ? 'circular-civic' : activityPlazas ? 'activity-programmed-rooms-rails-bays' : architecturalPlazas ? 'rooms-rails-bays' : refinedOrdinary && !plaza.publicReserve ? 'composed-and-ordinary-refinement' : 'composed',
      archetype: design.archetype, context: design.context, palette,
      options: allocation && !civicMode ? { vehicleEntries, activityRequests: allocation.assigned.get(plaza.id) ?? [] } : options, existingArea: context.existingArea,
      physicalBudget: area * 0.15, occupiedBudget: area * 0.22, clearanceRadii: clearance.map(layer => layer.radius),
      initialZones: civicMode ? null : Object.fromEntries(Object.entries(design.zones).map(([name, zone]) => [name, write(zone)])),
      initialActivityAnchors: design.anchors ?? [], architecturalFrame: architecture.frame });
    let alternatives, selected, civic, architectural;
    if (civicMode) {
      const result = planCircularCivicPlaza({ plaza, shape, walk, entrances, crossings: nearbyCrossings,
        context, seed: seed + ':civic:' + plaza.id, validate: completeModule });
      ({ design, alternatives, selected, civic } = result);
    } else if (architecturalPlazas) {
      ({ design, alternatives, selected, architectural } = planArchitecturalPlaza({
        shape, context, design, architecture, findBuilding, validate: completeModule, options, seed: seed + ':architectural:' + plaza.id,
        ...(allocation && { activityRequests: allocation.assigned.get(plaza.id) ?? [] }),
      }));
    } else {
      const libraries = new Map();
      const library = type => {
        if (!libraries.has(type)) libraries.set(type, moduleLibrary(type, context, architecture, design, options, seed + ':' + plaza.id));
        return libraries.get(type);
      };
      const openGround = cleanArea(intersection(shape, walk));
      const baseOpen = usableOpenSpace(openGround, []);
      alternatives = compositionPrograms(design, options).map((program, index) => {
        const composition = assemble(program, context, library, index);
        const score = scoreComposition(openGround, design, architecture, program, composition.modules,
          composition.clearance, clearance, baseOpen);
        if (options.circular && composition.modules.length) {
          const activation = Math.min(1, composition.modules.reduce((sum, module) =>
            sum + (module.type === 'tree-row' ? module.items.filter(item => item.kind === 'tree').length : 1), 0) / 15);
          score.publicActivation = activation;
          score.total = 0.88 * score.total + 12 * activation;
        }
        return { ...composition, index, score };
      });
      const landmarkCompositions = options.landmark ? alternatives.filter(candidate => candidate.modules.some(module => module.type === 'landmark-ensemble')) : [];
      const eligible = landmarkCompositions.length ? landmarkCompositions : alternatives;
      selected = [...eligible].sort((a, b) => b.score.total - a.score.total || a.index - b.index)[0];
      trace?.event('base-selection', { alternative: selected.index, landmarkPreferenceApplied: !!landmarkCompositions.length,
        scores: alternatives.map(candidate => ({ index: candidate.index, program: candidate.program, score: candidate.score, installed: candidate.modules.map(module => module.traceId) })) });
      if (refinedOrdinary && !plaza.publicReserve) {
        selected = refineOrdinaryComposition({ shape, context, selected, architecture, design, findBuilding, findCurb,
          seed: seed + ':ordinary:' + plaza.id, validate: completeModule });
        const installedProgram = selected.modules.map(module => module.type);
        selected.program = installedProgram.length > selected.program.length ? installedProgram : selected.program;
        selected.score = scoreComposition(openGround, design, architecture, selected.program, selected.modules,
          selected.clearance, clearance, baseOpen);
      }
    }
    const records = [];
    for (const [i, module] of selected.modules.entries()) {
      const moduleId = plaza.id + '-module-' + (i + 1);
      const itemIds = [];
      for (const item of module.items) {
        const placed = { ...item, id: streetFurniture.length + items.length + 1, context: 'plaza',
          plazaId: plaza.id, archetype: design.archetype, group: moduleId, moduleId, moduleType: module.type,
          ...(civic && { sectorId: module.sectorId, band: module.band }),
          ...(module.railId && { roomId: module.roomId, railId: module.railId, bayId: module.bayId }),
          ...(activityPlazas && module.roomId && { roomId: module.roomId }) };
        items.push(placed);
        itemIds.push(placed.id);
      }
      if (architectural && module.bayId) {
        const bay = architectural.rails.flatMap(rail => rail.bays).find(bay => bay.id === module.bayId);
        if (bay) { bay.moduleId = moduleId; bay.itemIds = itemIds; }
      }
      if (architectural?.activity) {
        for (const feature of [...architectural.activity.pads, ...architectural.activity.patches, ...architectural.activity.supportingAmenities]) {
          if (feature.id === module.activityId) Object.assign(feature, { moduleId, itemIds });
        }
      }
      trace?.event('final-module', { candidateId: module.traceId, moduleId, itemIds, moduleType: module.type, variant: module.variant });
      records.push({ id: moduleId, type: module.type, variant: module.variant, axis: module.axis, itemIds,
        geometry: write(module.boundary), occupiedGeometry: write(module.occupied),
        labelAt: xy(module.boundary.getInteriorPoint().getCoordinate()),
        ...(civic && { sectorId: module.sectorId, band: module.band }),
        ...(module.railId && { roomId: module.roomId, railId: module.railId, bayId: module.bayId }),
        ...(activityPlazas && module.roomId && { roomId: module.roomId }) });
      // Publish complete modules together, so the staged preview never shows a half installation.
      progress?.(items.slice(-module.items.length));
    }
    const composition = { selected: selected.index, score: selected.score, program: selected.program,
      ...(selected.supplementalModules !== undefined && { supplementalModules: selected.supplementalModules, audit: selected.audit }),
      ...(selected.focalVariant && { focalVariant: selected.focalVariant }),
      alternatives: alternatives.map(candidate => ({ index: candidate.index, program: candidate.program,
        moduleTypes: candidate.modules.map(module => module.type), score: candidate.score })) };
    designs.push({ ...describePlazaDesign(plaza, design), palette, axes: architecturalAxes(shape, architecture, design, adjacentBuildings, plaza),
      modules: records, composition, ...(civic && { civic }), ...(architectural && { architectural, morphology: architectural.morphology }) });
    stats.push({ plazaId: plaza.id, profile: design.archetype, archetype: design.archetype, area,
      occupiedArea: selected.physicalArea, operatingArea: selected.operatingArea,
      coverage: selected.physicalArea / area, operatingCoverage: selected.operatingArea / area,
      itemCount: records.reduce((sum, module) => sum + module.itemIds.length, 0), moduleCount: records.length,
      palette: palette.name, compositionScore: selected.score.total,
      ...(context.audit && { audit: { ...context.audit, programLength: selected.program.length } }),
      ...(selected.supplementalModules !== undefined && { supplementalModules: selected.supplementalModules, audit: selected.audit }),
      ...(selected.focalVariant && { focalVariant: selected.focalVariant }),
      ...(architectural && { morphology: architectural.morphology, roomCount: architectural.rooms.length, railCount: architectural.rails.length,
        installedBays: selected.score.installedBays, roomDecisions: architectural.roomDecisions, routeLength: architectural.routeLength,
        unlinkedTerminals: architectural.unlinkedTerminals.length }),
      ...(civic && { civic: true, audit: civic.audit, treeCount: civic.grids.reduce((sum, grid) =>
        sum + grid.stations.filter(station => station.installed).length, 0),
        gridStations: civic.grids.reduce((sum, grid) => sum + grid.count, 0),
        sectorUses: civic.sectors.map(sector => sector.use), reservedArea: civic.reservedArea,
        physicalBudget: civic.physicalBudget, operatingBudget: civic.operatingBudget,
        radialAccessCount: civic.accessAxes.length, gateCount: civic.gateCount, landingCount: civic.landingCount }) });
    trace?.event('final-selection', { stats: stats.at(-1), composition, finalCounts: Object.fromEntries([...new Set(selected.modules.flatMap(module => module.items.map(item => item.kind)))].map(kind => [kind, selected.modules.reduce((count, module) => count + module.items.filter(item => item.kind === kind).length, 0)])),
      furnitureCountTarget: null, ...(architectural?.activity ? { activityGoalRequests: architectural.activity.requested,
        targetUnavailableReason: 'Citywide amenity goals are soft site assignments. Room activity targets are recorded in the composition score; individual fixture counts emerge from complete modules.' } :
        { targetUnavailableReason: 'Ordinary compositions use module programs and coverage caps; circular tree station targets are in civic grids.' }) });
  }
  // The trace is exported separately from normal map geometry.
  return { items, stats, designs, ...(tracePlazas && { traces }), ...(allocation && { amenityAllocation: describeAmenityAllocation(allocation, items) }) };
}
