import { detectCorridors } from './corridor-conflicts.js';
import { repairCorridors } from './corridor-repairs.js';
import { validateSurface } from './road-surface.js';
import { isAvenue, laneWidth, medianWidth, lanesPerDirection, metricRoadWidths, oneWayWidth, originalRoadWidths, sidewalkWidth } from '../mapgenerator-profiles.js';
import { avenueMedians, metricRoadDisplay, reserveStreetCorridors } from './metric-roads.js';

import {
  areaTolerance, cleanArea, empty, cleanPoints, point, edges, intersection, line, lines, overlayGuard, polygon, polygonal, polygons,
  seam, spatialIndex, streetBuffer, surfaceBand, subtract, union, write, readGeometry,
} from './geometry.js';
import { narrowMiniPark, parkingFeatures, planParking } from './parking.js';
import { compoundRoadJunctions, intersectionLegs, parkNetwork, parkPathWidth, roadCrossings } from './links.js';
import { evaluateClearance } from './clearance.js';
import { pedestrianBridges } from './bridges.js';
import {
  classifyVacantLots, coastalSidewalks, coastalSidewalkWidth, insetLot, lotFeatures, shorelineSetback, vacantParkArea, waterfrontParcels,
} from './land-use.js';
import { fencePark, parkSidewalkWidth } from './park-perimeter.js';
import { placeStreetFurniture, writeFurniture } from './furniture.js';
import { placePlazaFurniture } from './plaza-furniture.js';
import { placeDesignedPlazaFurniture } from './designed-plaza-furniture.js';
import { placeComposedPlazaFurniture } from './composed-plaza-furniture.js';
import { planIntersectionTraffic } from './intersection-traffic.js';
import { neighborhoodOneWays } from './one-way.js';
import { normalizeRadialStreets } from './radial-streets.js';
import { radialBuildingSites, fillVacantRadialBlocks, describeRadialSites } from './radial-blocks.js';
import { inspectCivicSurfaces } from './civic-diagnostics.js';
import { refineHabitableFootprints } from './habitable-buildings.js';
import { refineRoadNetwork, inspectRoadNetwork, inspectTrafficApproaches } from './road-refinement.js';
import { finalizeExpandedStreets, laneDimensions, planExpandedStreets, prepareStreetProfiles } from './expanded-streets.js';
import { describeBuildingEntrances, planBuildingEntrances, recheckBuildingEntrances } from './buildings.js';
import { fencedGreenspace, findPlazaCandidates } from './plazas.js';
import { smallParkPaths, smallParkPathWidth } from './small-parks.js';
import { pavedTree, treeRecord } from './tree-model.js';
import { furnishNativePark } from './native-park-furniture.js';
import { planMiniParks, describeMiniPark, openCellsFrontage } from './mini-park-planner.js';
import { planLargePark } from './large-park-planner.js';
import { planLandscapePark } from './landscape-park-planner.js';
import { planLandscapeComposition } from './landscape-composition-planner.js';
import { compositionDiagnostics } from './landscape-composition-diagnostics.js';
import { parkLayoutDiagnostics } from './park-layout-diagnostics.js';

// The map's original visible carriageway widths, without display outlines.
export const roadWidths = originalRoadWidths;

function areaRegions(input, source, bounds, problems, inset = 0, holes = []) {
  return input.flatMap((raw, index) => {
    if (!raw.length) return [];
    const points = cleanPoints(raw);
    let shape = polygon(points, holes[index]?.map(cleanPoints));
    if (shape.isEmpty() || !shape.isValid() || shape.getArea() <= areaTolerance) {
      shape = shape.buffer(0);
      problems.push({ source, index, action: shape.isEmpty() ? 'dropped' : 'repaired' });
    }
    if (shape.isEmpty()) return [];
    if (inset > 0) shape = shape.buffer(inset);
    return polygons(intersection(shape, bounds)).map(shape => ({ shape, index }));
  });
}

// Partition a district-scale overlay into indexed connected polygons for repeated queries.
function masked(geometry, exclusions, guard = overlayGuard) {
  if (geometry.isEmpty()) return empty;
  const mask = guard && !exclusions.isEmpty() ? exclusions.buffer(guard) : exclusions;
  const find = spatialIndex(polygons(mask));
  return cleanArea(union(polygons(geometry).map(shape => polygonal(subtract(shape, union(find(shape)))))));
}

function maskedSequential(geometry, exclusions, guard = 0) {
  return exclusions.reduce((remaining, exclusion) => exclusion.isEmpty() ? remaining : masked(remaining, exclusion, guard), geometry);
}

function validateSurfaces(surfaces) {
  const invalidPolygons = [];
  const overlappingSurfaces = [];
  const layers = Object.entries(surfaces).map(([layer, geometry]) => {
    const shapes = polygons(geometry);
    shapes.forEach((shape, index) => {
      if (!shape.isValid() || shape.getArea() <= 0) invalidPolygons.push({ layer, index });
    });
    if (shapes.length > 1 && !geometry.isValid()) invalidPolygons.push({ layer, index: null });
    return { layer, shapes, find: spatialIndex(shapes) };
  });
  layers.forEach(({ layer, shapes }, i) => {
    for (const other of layers.slice(i + 1)) {
      let area = 0;
      shapes.forEach(shape => other.find(shape).forEach(candidate => {
        area += intersection(shape, candidate).getArea();
      }));
      if (area > areaTolerance) overlappingSurfaces.push({ layers: [layer, other.layer], area });
    }
  });
  return { invalidPolygons, overlappingSurfaces };
}

function resolveOpenSpace(candidates, buildingPlans, pedestrian, curbs) {
  const closed = new Set();
  while (true) {
    const facingDoors = new Set(buildingPlans.flatMap(building => building.doors.map(door => door.plazaId)));
    const newlyClosed = candidates.filter(({ id, publicReserve }) => !publicReserve && !closed.has(id) && !facingDoors.has(id));
    if (!newlyClosed.length) break;
    newlyClosed.forEach(({ id }) => closed.add(id));
    pedestrian = masked(pedestrian, union(newlyClosed.map(({ shape }) => shape)), 0);
    // Closing a space can sever an approach to another door. Confirm the remaining public routes.
    buildingPlans = recheckBuildingEntrances(buildingPlans, pedestrian, curbs);
  }
  return {
    pedestrian, buildingPlans,
    openSpaces: candidates.map(candidate => closed.has(candidate.id)
      ? fencedGreenspace(candidate) : { ...candidate, use: 'plaza' }),
  };
}

function replaceLandlockedBuildings(plans, exclusions, curbs, firstId) {
  if (!curbs.length) return [];
  const unserved = plan => !plan.doors.length && plan.blockIndex !== null;
  const findKept = spatialIndex(plans.filter(plan => !unserved(plan)), plan => plan.shape);
  const findExclusions = spatialIndex(polygons(exclusions));
  return plans.filter(unserved).flatMap(({ shape, id, sourceBuildingIndex, blockIndex }) => {
    const obstacles = union([...findExclusions(shape), ...findKept(shape).map(building => building.shape)]);
    if (intersection(shape, obstacles).getArea() > areaTolerance) return [];
    return [{ shape, sourceBuildingIndex, blockIndex, replacedBuildingId: id }];
  }).map((record, index) => fencedGreenspace({ ...record, id: firstId + index, streetSidewalk: empty }));
}

export function createPedestrianStages(city, { metricStreets = false, expandedSettings = null, designedPlazas = false, composedPlazas = false, refinedUrban = !!city.civicReservations, tracePlazas = false, architecturalPlazas = false, activityPlazas = false, largeParkArchitecture = false, landscapeRooms = false, landscapeComposition = false, miniParkAlgorithms = false, miniParkRobot, corridorCheck=false,surfaceIntegrity=false,roadRefinement=false, refineParcelNetwork } = {}) {
  largeParkArchitecture ||= landscapeRooms || landscapeComposition;
  metricStreets ||= expandedSettings !== null;
  const roadWidths = metricStreets ? metricRoadWidths : originalRoadWidths;
  const bounds = polygon([[0, 0], [city.width, 0], [city.width, city.height], [0, city.height]]);
  const inputPolygonIssues = [];
  const readAreas = (input, source, inset = 0, holes) =>
    areaRegions(input, source, bounds, inputPolygonIssues, inset, holes);
  const regions = (input, source, holes) =>
    cleanArea(union(readAreas(input, source, 0, holes).map(({ shape }) => shape)));
  const sea = regions([city.water.sea], 'sea');
  const river = regions([city.water.river], 'river');
  const largeParks = readAreas(city.parks.large, 'large parks');
  const water = cleanArea(union([sea, river]));
  const smallParks = readAreas(city.parks.small, 'small parks');
  const radialRecords = designedPlazas ? (city.radialCenters ?? []).map(center => ({
    ...center, shape: polygon(cleanPoints(center.outer)), parkShape: polygon(cleanPoints(center.park)),
  })) : [];
  const radialDisk = cleanArea(union(radialRecords.map(record => record.shape)));
  const originalParks = [...largeParks, ...smallParks];
  const originalOutline = cleanArea(union(originalParks.map(({ shape }) => shape)));
  const shorePoints = cleanPoints(city.water.coastline ?? []);
  const roadLines = Object.fromEntries(Object.keys(roadWidths).map(kind => [kind,
    (city.roads[kind] ?? []).map(cleanPoints).filter(points => points.length >= 2).map(line)]));
  const findPark = spatialIndex(polygons(originalOutline));
  // Clip the interiors of individual parks so roads along shared park edges remain streets.
  const parkInteriors = metricStreets ? originalParks.flatMap(({ shape }) => polygons(shape.buffer(-0.35))) : [];
  const findParkInterior = spatialIndex(parkInteriors);
  const clippedStreets = metricStreets ? Object.fromEntries(Object.entries(roadLines).map(([kind, routes]) => [
    kind, routes.flatMap(route => lines(subtract(route, union(findParkInterior(route))))),
  ])) : roadLines;
  const radialStreets = designedPlazas && metricStreets && radialRecords.length
    ? normalizeRadialStreets(clippedStreets, radialRecords) : null;
  let streetLines = metricStreets ? neighborhoodOneWays(radialStreets?.normalized ?? clippedStreets,
    bounds, water, city.seed, designedPlazas, radialStreets?.configurations) : roadLines;
  if (radialStreets) {
    streetLines.minor = streetLines.minor.filter(route => !radialStreets.roundabouts.includes(route));
    streetLines.oneway.push(...radialStreets.roundabouts);
  }
  let refinement=null;
  if(roadRefinement){
    const prepared=prepareStreetProfiles(streetLines,water,city.seed,expandedSettings??{},designedPlazas,radialStreets?.configurations);
    refinement=refineRoadNetwork(streetLines,{surfaceIntegrity,bounds,water,protectedGround:union(parkInteriors),radialConfigurations:radialStreets?.configurations,
      widths:new Map(prepared.profiles.map(p=>[p.shape,Math.max(-p.left,p.right)*2]))});
    refinement.surfaceIntegrity=surfaceIntegrity;
    refinement.prepared=prepared;
    refinement.originalStreets=streetLines;
    streetLines=refinement.streets;
    if(corridorCheck){
      const inputs=new Map(prepared.profiles.map(p=>[p.shape,p]));
      const profiles=Object.values(streetLines).flat().map(shape=>{
        const p=inputs.get(refinement.sourceShapes.get(shape)??shape);
        return {...p,source:p.shape,shape,pavement:intersection(surfaceBand(shape,p.left,p.right),bounds)};
      });
      const network=Object.fromEntries(Object.entries(streetLines).map(([kind,items])=>[kind,items.map(s=>s.getCoordinates())]));
      const raw=intersectionLegs(network,subtract(bounds,water),.75,'connections');
      const controllers=compoundRoadJunctions(network,raw.filter(j=>j.legs.length>=3),profiles.map(p=>p.width));
      const before=detectCorridors(profiles,[...controllers,...raw.filter(j=>j.legs.length===2)]);
      const {roads,repairs}=repairCorridors(profiles,before,{bounds,protectedArea:union([water,...parkInteriors,radialDisk])});
      streetLines=Object.fromEntries(Object.keys(streetLines).map(kind=>[kind,roads.filter(p=>p.kind===kind).map(p=>p.shape)]));
      refinement.sourceShapes=new Map(roads.map(p=>[p.shape,p.source]));
      refinement.streets=streetLines;
      refinement.diagnostics.corridors={before,repairs};
    }
    if(refineParcelNetwork)refineParcelNetwork(Object.values(streetLines).flat().map(route=>cleanPoints(route.getCoordinates())));
  }
  const expanded = expandedSettings && planExpandedStreets(streetLines, bounds, water, city.seed,
    expandedSettings, designedPlazas, radialStreets?.configurations,refinement);
  if(corridorCheck){
    const network=Object.fromEntries(Object.entries(streetLines).map(([kind,items])=>[kind,items.map(s=>s.getCoordinates())]));
    const bends=intersectionLegs(network,subtract(bounds,water),.75,'connections').filter(j=>j.legs.length===2);
    refinement.diagnostics.corridors.after=detectCorridors(expanded.profiles,[...expanded.junctions,...bends]);
    const widths=new Map(expanded.profiles.map(p=>[p.shape,p.widthForCrossing]));
    const resolved=intersectionLegs(network,subtract(bounds,water),.75,true);
    refinement.diagnostics.corridors.networkBefore=refinement.diagnostics.after;
    refinement.diagnostics.after=inspectRoadNetwork(streetLines,resolved,widths);
  }
  // Preserve the shoreline setback on the shore side of the actual coastal carriageway.
  const coastalWidth = expanded?.byKind.coastal[0]?.width ?? roadWidths.coastal;
  const shoreLimit = sea.isEmpty() ? bounds : intersection(sea.buffer(coastalWidth / 2), bounds);
  const shoreBand = shorePoints.length >= 2
    ? cleanArea(intersection(streetBuffer(line(shorePoints), shorelineSetback), shoreLimit))
    : union([]);
  const parkTraces = metricStreets ? [
    ...roadLines.minor,
    ...radialRecords.flatMap(record => record.paths.map(path => line(cleanPoints(path)))),
    ...Object.entries(roadLines).filter(([kind]) => kind !== 'minor').flatMap(([, routes]) =>
      routes.flatMap(route => lines(intersection(route, union(findParkInterior(route)))))),
  ] : roadLines.minor;
  const roadShapes = Object.entries(streetLines).map(([kind, routes]) => [kind, routes.map((shape, index) => {
    if (expanded) return expanded.byKind[kind][index].pavement;
    const street = kind === 'minor' && !metricStreets ? subtract(shape, union(findPark(shape))) : shape;
    return polygonal(intersection(streetBuffer(street, roadWidths[kind] / 2), bounds));
  })]);
  const pavement = union(roadShapes.flatMap(([, shapes]) => shapes));
  if(surfaceIntegrity)refinement.diagnostics.surface=validateSurface(expanded.profiles,cleanArea(pavement),bounds);
  const findRoadWidth = metricStreets && spatialIndex(Object.entries(streetLines).flatMap(([kind, routes]) =>
    routes.map((shape, index) => ({ shape, width: expanded?.byKind[kind][index].widthForCrossing ?? roadWidths[kind] }))), item => item.shape);
  const widthAt = metricStreets ? at => {
    const site = point(at);
    return Math.max(roadWidths.minor, ...findRoadWidth(site, 0.8)
      .filter(({ shape }) => shape.isWithinDistance(site, 0.8)).map(({ width }) => width));
  } : undefined;
  const rawBlocks = readAreas(city.blocks, 'blocks', 0, city.blockHoles);
  const sourceInset = city.blockInset ?? (city.settings?.shrinkSpacing ?? 0) / 2;
  const findBlockRoad = expanded && spatialIndex(roadShapes.flatMap(([, shapes]) => shapes));
  const blockRecords = expanded ? rawBlocks.flatMap(({ shape, index }) => {
    const ground = intersection(shape.buffer(sourceInset + seam), bounds);
    return polygons(cleanArea(subtract(ground, union([...findBlockRoad(ground), radialDisk])))).map(shape => ({ shape, index }));
  }) : rawBlocks;
  const radialSites = composedPlazas && expanded ? radialBuildingSites(blockRecords, radialRecords,
    union([water, originalOutline, radialDisk, shoreBand]), expanded.profiles.map(profile => profile.corridor), water) : [];
  const radialSiteSummary = radialSites.length ? describeRadialSites(radialSites) : null;
  const streetIssues = inputPolygonIssues.slice();
  // Park plans are separate checkpoint data, derived from actual road surfaces.
  // The radial civic disks retain the existing native path generation.
  const ordinaryParkLand = largeParkArchitecture ? masked(union(largeParks.map(park=>park.shape)),union([radialDisk,water,pavement,shoreBand]),0) : empty;
  let parkPlans = null;
  function parksStage(report, settings, robot) {
    if (!largeParkArchitecture) return [];
    parkPlans = polygons(ordinaryParkLand).flatMap((land,index)=>polygons(insetLot(land,parkSidewalkWidth)).map((shape,part)=>{
      report?.({message:'Designing large park '+(index+1)+' destinations and paths'});
      const nearby=expanded?.profiles.filter(profile=>profile.pavement.isWithinDistance(land,14))??[];
      const junctions=expanded?.junctions.filter(junction=>Array.isArray(junction.at)&&land.isWithinDistance(point(junction.at),30))??[];
      const planner=landscapeComposition?planLandscapeComposition:landscapeRooms?planLandscapePark:planLargePark;
      return planner({id:'large-park-'+(index+1)+'-'+(part+1),shape,land,pavement,seed:city.seed,settings,robot,streetProfiles:nearby,junctions});
    }));
    return parkPlans.map(plan=>plan.record);
  }
  function streetPreview() {
    const largePaths = cleanArea(union(largeParks.flatMap(({ shape }) => {
      const reserve = masked(shape, union([water, pavement, ...(largeParkArchitecture?[ordinaryParkLand]:[])]));
      return parkTraces.flatMap(trace => lines(intersection(trace, reserve))
        .map(path => intersection(streetBuffer(path, parkPathWidth / 2), reserve)));
    })));
    const preliminary = expanded && finalizeExpandedStreets(expanded, bounds, water, expanded.junctions, [], empty, pavement, widthAt);
    const civicDiagnostics = inspectCivicSurfaces(city.civicDiagnostics, radialRecords, expanded, pavement, bounds);
    return {
      ...(refinement&&{roadRefinement:{...refinement.diagnostics,compoundJunctions:expanded?.junctions.filter(j=>j.members)??[]},refinedCenterlines:Object.fromEntries(Object.entries(streetLines).map(([kind,routes])=>[kind,routes.map(write)]))}),
      pavement: write(cleanArea(pavement)),
      byKind: Object.fromEntries(roadShapes.map(([kind, shapes]) => [kind, write(cleanArea(union(shapes)))])),
      bigParkPaths: write(largePaths),
      finalBlocks: write(union(blockRecords.map(record => record.shape))),
      ...(designedPlazas && { radialPlazas: write(masked(radialDisk, union([pavement, originalOutline, water]), 0)) }),
      ...(radialSiteSummary && { radialBuildable: radialSiteSummary }),
      ...(civicDiagnostics && { civicDiagnostics }),
      ...(preliminary && { layout: preliminary.displayed, median: write(preliminary.median) }),
    };
  }

  const signalIds=(signals,junctions)=>roadRefinement?signals.map(signal=>({...signal,id:junctions.findIndex(j=>j.at.join()===signal.junction.join())+1})):signals;
  function baselineTrafficMetrics(){
    const original=refinement.originalStreets;
    const plan=planExpandedStreets(original,bounds,water,city.seed,expandedSettings,designedPlazas,radialStreets?.configurations);
    const basePavement=cleanArea(union(plan.profiles.map(p=>p.pavement))),baseRoad=masked(basePavement,water,0);
    const baseSidewalk=masked(intersection(basePavement.buffer(3.2),bounds),union([basePavement,water]),0);
    const find=spatialIndex(plan.profiles,p=>p.shape);
    const baseWidth=at=>Math.max(roadWidths.minor,...find(point(at),.8).filter(p=>p.shape.isWithinDistance(point(at),.8)).map(p=>p.widthForCrossing));
    const roads=Object.fromEntries(Object.entries(original).map(([kind,routes])=>[kind,routes.map(route=>route.getCoordinates())]));
    const {crossings,roadJunctions}=roadCrossings(roads,baseRoad,baseSidewalk,empty,bounds,baseWidth,isAvenue,
      shape=>intersection(shape,water).getArea()>.001,plan.profiles.map(p=>p.widthForCrossing));
    const layout=finalizeExpandedStreets(plan,bounds,water,roadJunctions,crossings,empty,basePavement,baseWidth);
    return inspectTrafficApproaches(planIntersectionTraffic(roadJunctions,roads,crossings,[],basePavement,layout.median,plan,layout.parkingGround),layout.displayed.lanes);
  }

  function roadsExport(referenceTraffic=null){
    const road=masked(pavement,water,0);
    // A provisional dry roadside strip is sufficient for the original crossing and signal planners.
    // No buildings, park interiors, furniture or final accessibility are generated.
    const sidewalk=masked(intersection(pavement.buffer(3.2),bounds),union([pavement,water]),0);
    const crossingRoads=Object.fromEntries(Object.entries(streetLines).map(([kind,routes])=>[kind,routes.map(route=>route.getCoordinates())]));
    const {crossings,roadJunctions}=roadCrossings(crossingRoads,road,sidewalk,empty,bounds,widthAt,isAvenue,
      shape=>intersection(shape,water).getArea()>.001,expanded?.profiles.map(profile=>profile.widthForCrossing),roadRefinement,roadRefinement?expanded?.junctions:undefined);
    const curbs=edges(road.getBoundary());
    const {items,trafficSignals}=placeStreetFurniture({seed:city.seed,sidewalks:sidewalk,signalSidewalks:sidewalk,
      curbs,signalCurbs:curbs,junctions:roadRefinement?roadJunctions.filter(j=>j.legs.filter(l=>l.available>=widthAt(j.at)/2+3).length>=3):roadJunctions,widthAt,crossings,buildings:[],entrances:[],bridges:[],signalsOnly:true});
    const layout=expanded?finalizeExpandedStreets(expanded,bounds,water,roadJunctions,crossings,empty,pavement,widthAt):null;
    const signals=items.filter(item=>item.kind==='trafficLight');
    let routeIndex=0;
    const traffic=layout?planIntersectionTraffic(roadJunctions,crossingRoads,crossings,signals,pavement,layout.median,expanded,layout.parkingGround,roadRefinement):[];
    return {units:'meters',coordinates:{origin:[0,0],x:'right',y:'down'},checkpointStage:2,width:city.width,height:city.height,seed:city.seed,
      provisional:true,provisionalReason:'Crossings and signal poles use dry roadside strips before buildings and pedestrian surfaces are generated.',
      roadTypes:Object.fromEntries(Object.entries(streetLines).map(([kind,routes])=>[kind,routes.map((shape,index)=>({id:kind+'-'+(index+1),sourceId:expanded?.byKind[kind][index].id??kind+':'+index,routeIndex:routeIndex++,kind,centerline:write(shape),width:expanded?.byKind[kind][index].width??roadWidths[kind]}))])),
      pavement:write(cleanArea(pavement)),byKind:Object.fromEntries(roadShapes.map(([kind,shapes])=>[kind,write(cleanArea(union(shapes)))])),
      water:write(water),sidewalk:write(sidewalk),junctions:roadJunctions,
      ...(refinement&&{networkConnections:intersectionLegs(crossingRoads,road,.75,"connections").map((node,index)=>({...node,id:index+1,trafficJunction:node.legs.length>=3}))}),
      crossings:crossings.map(({shape,strip,...crossing})=>({...crossing,geometry:write(shape),transition:write(strip)})),
      signalPoles:writeFurniture(signals),trafficSignals:signalIds(trafficSignals,roadJunctions),
      ...(refinement&&{roadRefinement:{...refinement.diagnostics,...(surfaceIntegrity&&{surface:validateSurface(expanded.profiles,cleanArea(pavement),bounds,layout.displayed.lanes)}),compoundJunctions:roadJunctions.filter(j=>j.members),baselineTraffic:referenceTraffic??baselineTrafficMetrics(),exportedTraffic:inspectTrafficApproaches(traffic,layout?.displayed.lanes)}}),
      ...(layout&&{laneLayout:layout.displayed,median:write(layout.median),intersectionTraffic:traffic})};
  }

  function buildingsStage(nextCity = city, report, parkRobot = miniParkRobot, parkProbabilities) {
    if (largeParkArchitecture && !parkPlans) throw new Error('Generate the Large Parks checkpoint before buildings.');
    const inputPolygonIssues = [...streetIssues];
    report?.({ message: 'Fitting footprints to the street corridors' });
    const upstreamBuildings = areaRegions(nextCity.buildings, 'buildings', bounds, inputPolygonIssues, 0, nextCity.buildingHoles);
    const fittedBuildings = metricStreets ? reserveStreetCorridors(upstreamBuildings, streetLines, roadWidths,
      expanded?.profiles.map(profile => profile.corridor)) : upstreamBuildings;
    report?.({ message: 'Reserving building and waterfront surfaces' });
    let buildingRecords = radialDisk.isEmpty() ? fittedBuildings : fittedBuildings.flatMap(record =>
      polygons(masked(record.shape, radialDisk, 0)).map(shape => ({ ...record, shape })));
    if (radialSites.length) {
      buildingRecords.push(...fillVacantRadialBlocks(radialSites, buildingRecords, city.seed,
        nextCity.settings?.vacantLots ?? 0, nextCity.buildings.length));
    }
    if (refinedUrban) {
      report?.({ message: 'Checking usable building footprint dimensions' });
      buildingRecords = refineHabitableFootprints(buildingRecords, water);
    }
    const buildings = masked(cleanArea(union(buildingRecords.map(({ shape }) => shape))), water);
    const road = masked(pavement, union([water, buildings]));
    const shoreParcels = waterfrontParcels(water, shoreBand, pavement, union([]));
    const retainedSmall = smallParks.filter(({ shape }) => !shoreParcels.touches(shape));
    const retainedParks = new Set([...largeParks, ...retainedSmall]);
    const parkOutline = cleanArea(union([...retainedParks].map(({ shape }) => shape)));
    const suppressed = cleanArea(union(originalParks.filter(park => !retainedParks.has(park))
      .flatMap(({ shape }) => shoreParcels.dryParts(shape))));
    const rawWaterfront = masked(union([
      waterfrontParcels(water, shoreBand, pavement, parkOutline).ground(blockRecords), suppressed,
    ]), union([buildings, parkOutline]), 0);
    // Reserve a 3 m roadside walk along the river, using each actual carriageway footprint.
    // The rest of the bank remains excluded, including the immediate water edge.
    const riverVicinity = expanded && !river.isEmpty() ? river.buffer(35) : empty;
    const riverWalk = riverVicinity.isEmpty() ? empty : masked(
      intersection(union(expanded.profiles.filter(profile => profile.pavement.isWithinDistance(river, 35))
        .map(profile => profile.corridor.buffer(3 - sidewalkWidth))), intersection(bounds, riverVicinity)),
      union([pavement, water.buffer(0.5), buildings, parkOutline, shoreBand]), 0);
    const waterfront = expanded ? masked(rawWaterfront, riverWalk, 0) : rawWaterfront;
    report?.({ message: 'Classifying vacant land and parking' });
    const findParkingRoad = metricStreets && spatialIndex(polygons(road));
    const originalParking = expanded ? retainedSmall.flatMap(park => {
      const land = masked(park.shape, union([water, buildings, pavement, shoreBand, rawWaterfront]), 0);
      if (land.isEmpty()) return [];
      const interior = insetLot(land, parkSidewalkWidth);
      if (!narrowMiniPark(interior)) return [];
      const lot = { id: park.index, blockIndex: null, category: 'vacant', land, interior };
      const plans = planParking([lot], findParkingRoad);
      return plans.length ? [{ park, lot, plans }] : [];
    }) : [];
    const originalReserve = masked(parkOutline, union([water, buildings, road, shoreBand, waterfront,
      ...originalParking.map(({ park }) => park.shape)]));
    const lots = classifyVacantLots(blockRecords, buildings,
      union([water, buildings, pavement, parkOutline, shoreBand]), rawWaterfront);
    const parkingPlans = metricStreets ? planParking(lots, findParkingRoad) : [];
    if (expanded) {
      for (const lot of lots) {
        if (lot.category !== 'park' || !narrowMiniPark(lot.interior)) continue;
        const plans = planParking([{ ...lot, category: 'vacant' }], findParkingRoad);
        if (plans.length) {
          lot.category = 'vacant';
          parkingPlans.push(...plans.map(plan => ({ ...plan, convertedMiniPark: true })));
        }
      }
      for (const { lot, plans } of originalParking) {
        const id = lots.length + 1;
        lots.push({ ...lot, id });
        parkingPlans.push(...plans.map(plan => ({ ...plan, lotId: id, convertedMiniPark: true })));
      }
    }
    report?.({ message: 'Preparing park perimeters and open ground' });
    const convertedParks = lots.filter(lot => lot.category === 'park');
    const convertedPark = cleanArea(union(convertedParks.map(lot => lot.interior)));
    const parkingLots = cleanArea(union(parkingPlans.map(site => site.interior)));
    const parkingIds = new Set(parkingPlans.map(site => site.lotId));
    const fenced = cleanArea(union(lots.filter(lot => lot.category === 'vacant' && !parkingIds.has(lot.id)).map(lot => lot.interior)));
    const originalInterior = cleanArea(union(polygons(originalReserve).map(park => insetLot(park, parkSidewalkWidth))));
    const reserve = cleanArea(union([originalInterior, convertedPark]));
    const parkGround = cleanArea(union([originalReserve, ...convertedParks.map(lot => lot.land)]));
    const shoreline = masked(shoreBand, union([water, buildings, road, reserve, fenced, parkingLots, waterfront]));
    const obstacles = union([water, buildings, fenced, parkingLots, shoreBand, waterfront]);
    const pedestrianExclusions = union([obstacles, road, reserve]);
    const ring = masked(parkGround, pedestrianExclusions, 0.005);
    // Legacy engine snapshots exported blocks with half of the building setback.
    const inset = expanded ? 0 : sourceInset;
    const blocks = cleanArea(union(blockRecords.map(({ shape }) => polygonal(intersection(shape.buffer(inset + seam), bounds)))));
    // Upstream exports the shoreline road first, followed by a riverbank road.
    const coastRoad = shorePoints.length >= 2 ? roadLines.coastal[0] : undefined;
    // Keep the waterfront subtraction local to each walkway. Combining the entire
    // buffered city exclusion with the park perimeter can create near-coincident rings.
    const coastal = designedPlazas ? cleanArea(union([
      masked(masked(coastalSidewalks(coastRoad, coastalWidth, bounds, empty), pedestrianExclusions, 0.005), ring, 0),
      // River walkways already exclude roads, water, buildings and the waterfront
      // parcel mask. Subtract only land uses assigned afterwards and park sidewalks.
      masked(masked(riverWalk, union([fenced, parkingLots, reserve]), 0.005), ring, 0),
    ])) : cleanArea(union([
      coastalSidewalks(coastRoad, coastalWidth, bounds, union([pedestrianExclusions.buffer(overlayGuard), ring])),
      masked(riverWalk, union([pedestrianExclusions, ring]), 0),
    ]));
    const radialPublic = masked(radialDisk, pedestrianExclusions, 0);
    const publicGround = cleanArea(union([masked(blocks, pedestrianExclusions), coastal, ring, radialPublic,
      ...originalParking.map(({ lot }) => masked(lot.land, pedestrianExclusions, 0))]));
    const smallReserve = cleanArea(union([convertedPark,
      polygonal(intersection(originalInterior, union(retainedSmall.map(({ shape }) => shape))))]));
    const largeReserve = cleanArea(subtract(originalInterior, smallReserve));
    report?.({ message: 'Connecting park paths and gates' });
    const pocketPaths = miniParkAlgorithms ? [] : polygons(smallReserve).flatMap((shape, i) => smallParkPaths(shape, i + 1, city.seed));
    const plannedReserve = parkPlans ? intersection(largeReserve, union(parkPlans.map(plan=>plan.shape))) : empty;
    const regularNetwork = parkNetwork(parkTraces, parkPlans?masked(largeReserve,ordinaryParkLand,0):largeReserve, publicGround, bounds);
    const plannedPaths = parkPlans ? masked(intersection(union(parkPlans.map(plan=>plan.paths)),plannedReserve),obstacles,0) : empty;
    const reconciled = parkPlans?.map(plan=>{
      const entrances=plan.entrances.filter(gate=>publicGround.buffer(0.02).covers(point(gate.sidewalkProbe))&&plannedPaths.buffer(0.02).covers(point(gate.pathProbe))&&
        intersection(gate.transition,union([road,water,buildings])).getArea()<0.01);
      const facilities=plan.facilities.filter(f=>plannedReserve.buffer(0.02).covers(f.shape)&&intersection(f.shape,obstacles).getArea()<0.001);
      const incompatible=plan.facilities.filter(f=>!facilities.includes(f));
      return {...plan,facilities,entrances,record:{...plan.record,facilities:plan.record.facilities.filter(f=>facilities.some(actual=>actual.id===f.id)),
        omissions:[...plan.record.omissions,...incompatible.map(f=>({kind:f.kind,reason:'downstream-ground-conflict'}))],
        statistics:{...plan.record.statistics,facilityCount:facilities.length},entrances:plan.record.entrances.map(gate=>({...gate,reconciled:entrances.some(g=>g.id===gate.id)})),
        validation:{...plan.record.validation,unreconciledEntrances:plan.entrances.filter(gate=>!entrances.includes(gate)).map(gate=>gate.id),incompatibleFacilities:incompatible.map(f=>f.id)}}};
    })??[];
    const parkOptions={seed:city.seed,sidewalk:publicGround,road,streetLines,robot:parkRobot,parkProbabilities,
      crossings:miniParkAlgorithms?roadCrossings(Object.fromEntries(Object.entries(streetLines).map(([kind,routes])=>[kind,routes.map(route=>route.getCoordinates())])),
        road,publicGround,empty,bounds,widthAt,isAvenue,undefined,expanded?.profiles.map(profile=>profile.widthForCrossing),roadRefinement,roadRefinement?expanded?.junctions:undefined).crossings:[]};
    const miniPlans=miniParkAlgorithms?planMiniParks(smallReserve,parkOptions):[];
    const cellsPlans=miniPlans.filter(plan=>plan.cellData);
    const openParkLinks=openCellsFrontage(cellsPlans,publicGround);
    const smallNetwork = miniParkAlgorithms ? {centerlines:miniPlans.flatMap(plan=>plan.paths),entrances:miniPlans.flatMap(plan=>plan.gates),
      paths:cleanArea(union(miniPlans.map(plan=>plan.pathSurface)))} : parkNetwork(pocketPaths.map(({ centerline }) => centerline), smallReserve, publicGround, bounds, smallParkPathWidth);
    const centerlines = [...regularNetwork.centerlines, ...smallNetwork.centerlines,...reconciled.flatMap(plan=>plan.centerlines)];
    const entrances = [...regularNetwork.entrances, ...smallNetwork.entrances,...reconciled.flatMap(plan=>plan.entrances)];
    const { barrier: parkFence, linework: parkFences } = fencePark(miniParkAlgorithms ? largeReserve : reserve, entrances, bounds);
    const initialPedestrian = masked(publicGround, parkFence, 0);
    const parkSidewalk = masked(ring, parkFence, 0);
    const sidewalks = masked(coastal, parkFence, 0);
    const paths = masked(union([regularNetwork.paths, smallNetwork.paths,plannedPaths]), parkFence, 0);
    const parkFacilities = reconciled.flatMap(plan=>plan.facilities);
    const miniFacilities = miniPlans.flatMap(plan=>plan.facilities);
    const parkRestricted = masked(union([intersection(plannedReserve,union(parkFacilities.map(f=>f.restricted))),...miniFacilities.map(f=>f.restricted)]),paths,0);
    const parkPedestrianOnly=cleanArea(intersection(paths,union(reconciled.map(plan=>plan.pedestrianOnly))));
    report?.({ message: 'Extracting curb frontages and plaza candidates' });
    const findPedestrian = spatialIndex(polygons(initialPedestrian).map(shape => shape.buffer(seam)));
    const roadEdges = edges(road.getBoundary());
    const curbs = roadEdges.flatMap(edge => findPedestrian(edge)
      .flatMap(surface => lines(intersection(edge, surface))).filter(curb => curb.getLength() > 0.01));
    const streetGround = masked(initialPedestrian, union([sidewalks, parkSidewalk]), 0);
    const civicCandidates = radialRecords.flatMap(record => {
      const ground = cleanArea(intersection(record.shape, masked(radialPublic, union([parkSidewalk, parkFence]), 0)));
      const streetSidewalk = cleanArea(intersection(ground, intersection(pavement, record.shape.buffer(5)).buffer(sidewalkWidth)));
      const parts = polygons(masked(ground, streetSidewalk, 0)).filter(shape => shape.getArea() >= 32);
      // One civic composition and palette for the whole radial district, even
      // if existing obstacles split its usable annulus into multiple pieces.
      const sites = record.upstream && parts.length ? [cleanArea(union(parts))] : parts;
      return sites.map(shape => ({ shape, streetSidewalk, blockIndex: null, publicReserve: true, source: 'radial-center',
          ...(record.upstream && { civicCenter: { center: [record.center.x, record.center.y], parkRadius: record.parkRadius,
            roadwayRadius: record.radius, approaches: record.approaches.map(at => [at.x, at.y]) } }) }));
    });
    const candidates = [...(curbs.length ? findPlazaCandidates(blockRecords, buildings, streetGround, curbs) : []), ...civicCandidates]
      .map((candidate, index) => ({ ...candidate, id: index + 1 }));
    report?.({ message: 'Planning entrances and building uses' });
    const initialPlans = planBuildingEntrances(buildingRecords, blockRecords, initialPedestrian, curbs, candidates, city.seed);

    function groundStage(report) {
      const parking = parkingPlans.map(site => ({ ...site }));
      report?.({ message: 'Resolving plazas and greenspaces' });
      const resolved = resolveOpenSpace(candidates, initialPlans, initialPedestrian, curbs);
      const replacements = replaceLandlockedBuildings(resolved.buildingPlans,
        union([water, pavement, reserve, waterfront, shoreBand, fenced, parkingLots, parkFence]), curbs, candidates.length + 1);
      const replacedIds = new Set(replacements.map(space => space.replacedBuildingId));
      const buildingPlans = resolved.buildingPlans.filter(plan => !replacedIds.has(plan.id));
      const spaces = [...resolved.openSpaces, ...replacements];
      const replacementGround = union(replacements.map(space => space.shape));
      const greenspace = cleanArea(union(spaces.filter(space => space.use === 'greenspace').map(space => space.shape)));
      const remainingBuildings = metricStreets ? masked(buildings, greenspace) : masked(buildings, replacementGround, 0);
      const greenMask = greenspace.buffer(0.005);
      const plazaCandidates = spaces.map(space => ({
        ...space,
        shape: space.use === 'plaza' ? masked(space.shape, greenMask, 0) : space.shape,
        streetSidewalk: masked(space.streetSidewalk, greenMask, 0),
      }));
      const plaza = cleanArea(union(plazaCandidates.filter(space => space.use === 'plaza').map(space => space.shape)));
      const pedestrian = cleanArea(union([masked(resolved.pedestrian, greenMask, 0), plaza]));
      if (report) report({
        message: 'Finalizing parks and open spaces',
        ground: { parks: write(reserve), paths: write(paths), plazas: write(plaza), greenspaces: write(greenspace), fenced: write(fenced) },
        resolvedBuildings: describeBuildingEntrances(buildingPlans, curbs, 0, () => undefined),
      });
      for (const site of parking) site.crossing = cleanArea(intersection(site.crossing, pedestrian));
      const drivewayCrossing = cleanArea(union(parking.map(site => site.crossing)));
      const blocked = union([obstacles, parkFence, greenspace,parkRestricted]);
      const findBlocked = spatialIndex(polygons(blocked));
      const crossesBlockedGround = shape =>
        findBlocked(shape).some(obstacle => intersection(shape, obstacle).getArea() > areaTolerance);
      const crossingRoads = metricStreets ? Object.fromEntries(Object.entries(streetLines).map(([kind, routes]) =>
        [kind, routes.map(route => route.getCoordinates())])) : city.roads;
      report?.({ message: 'Connecting crossings and bridge approaches' });
      const { crossings: proposedCrossings, junctions, roadJunctions, candidateLegs } =
        roadCrossings(crossingRoads, road, pedestrian, paths, bounds, widthAt, metricStreets ? isAvenue : undefined,
          metricStreets ? crossesBlockedGround : undefined, expanded?.profiles.map(profile => profile.widthForCrossing),roadRefinement,roadRefinement?expanded?.junctions:undefined);
      const streetCrossings = metricStreets ? proposedCrossings : proposedCrossings.filter(({ strip }) => !crossesBlockedGround(strip));
      const parkGrass = masked(reserve, union([paths, parkFence,parkRestricted]));
      // Carry walkable links through their existing curb and park landings before routing bridge approaches.
      const entrancesOnLand = entrances.map(entrance => ({
        ...entrance,
        transition: crossesBlockedGround(entrance.transition)
          ? polygonal(subtract(entrance.transition, union(findBlocked(entrance.transition))))
          : entrance.transition,
      }));
      const openFrontage=masked(openParkLinks,union([blocked,road]),0);
      const walking = cleanArea(union([pedestrian, paths,openFrontage, ...streetCrossings.map(({ strip }) => strip),
        ...entrancesOnLand.map(({ transition }) => transition)]));
      const bridges = pedestrianBridges({ roadLines: streetLines, roadWidths, river, sea, bounds, buildings,
        grass: union([parkGrass, fenced, parkingLots, parkFence, shoreline, greenspace,parkRestricted]), pavement, roadGround: road, walking,
        widthFor: expanded ? (kind, index) => expanded.byKind[kind][index].width : undefined });
      const firstBridgeCrossing = Math.max(0, ...streetCrossings.map(({ id }) => id)) + 1;
      const crossings = [...streetCrossings, ...bridges.flatMap(bridge => bridge.bankCrossings)
        .map((crossing, i) => ({ ...crossing, id: firstBridgeCrossing + i }))];
      const crossing = cleanArea(union(crossings.map(({ shape }) => shape)));
      report?.({ message: 'Finishing lane geometry and pedestrian surfaces' });
      const expandedLayout = expanded && finalizeExpandedStreets(expanded, bounds, water, roadJunctions, crossings,
        drivewayCrossing.buffer(1.5), pavement, widthAt);
      const { median, planting } = expandedLayout || (metricStreets
        ? avenueMedians(streetLines, roadJunctions, crossings, widthAt, road, water) : { median: empty, planting: [] });
      const bridgeWalkways = expanded ? masked(union(bridges.map(({ shape }) => shape)), pavement, 0) : empty;
      const dryBridgeApproaches = expanded ? masked(bridgeWalkways,
        union([water, pedestrian, paths, parkSidewalk, parkFence, greenspace, crossing, drivewayCrossing]), 0) : empty;
      const waterfrontSidewalks = cleanArea(union([sidewalks, dryBridgeApproaches]));
      const sidewalkSurface = expanded ? masked(waterfrontSidewalks, union([road, water, crossing, drivewayCrossing, greenMask, plaza, parkSidewalk]), 0.005)
        : metricStreets ? masked(sidewalks, union([drivewayCrossing, greenMask]), 0) : sidewalks;
      const groundSurfaces = {
        pedestrian: designedPlazas ? maskedSequential(pedestrian, [sidewalks, parkSidewalk, plaza, drivewayCrossing], 0.005)
          : masked(pedestrian, union([sidewalks, parkSidewalk, plaza, drivewayCrossing]), 0.005),
        coastalSidewalk: sidewalkSurface,
        parkSidewalk,
        plaza: masked(plaza, drivewayCrossing, 0), greenspace, parkingLot: parkingLots, drivewayCrossing, median,
        road: designedPlazas ? maskedSequential(road, [crossing, median], 0.005)
          : expanded ? masked(road, union([crossing, median]), 0.005)
          : metricStreets ? masked(masked(road, crossing, 0), median) : masked(road, union([crossing, median])),
        crossing, parkPath: paths, parkGrass,
        ...(parkPlans && Object.fromEntries(['water','sports','playground','building'].map(category=>{
          const membership=parkFacilities.filter(f=>category==='building'?['court','service','cultural'].includes(f.category):f.category===category);
          return ['park'+category[0].toUpperCase()+category.slice(1),masked(intersection(parkRestricted,union(membership.map(f=>f.restricted))),parkFence,0)];
        }))),
        ...(miniParkAlgorithms && Object.fromEntries(['restaurant','playground','water','decorative'].map(kind=>['miniPark'+kind[0].toUpperCase()+kind.slice(1),cleanArea(union(miniFacilities.filter(f=>f.kind===kind).map(f=>f.restricted)))]))),
        parkFence,
        fencedLot: fenced,
        waterfront: designedPlazas ? maskedSequential(waterfront, [road, water, dryBridgeApproaches], 0.005)
          : expanded ? masked(waterfront, union([road, water, waterfrontSidewalks]), 0.005)
          : metricStreets ? masked(waterfront, road, 0) : waterfront,
        shoreline, building: remainingBuildings, water,
      };
      if (designedPlazas) {
        // The rounded perimeter and added pedestrian links share many long polygon edges.
        // Maintain the existing millimetre-scale seam between independently classified surfaces.
        groundSurfaces.pedestrian = maskedSequential(groundSurfaces.pedestrian,
          [groundSurfaces.road, groundSurfaces.crossing, groundSurfaces.parkPath], 0.005);
        groundSurfaces.coastalSidewalk = maskedSequential(groundSurfaces.coastalSidewalk,
          [groundSurfaces.parkingLot, groundSurfaces.fencedLot, groundSurfaces.building], 0.005);
      }
      const parkRegions = polygons(reserve);
      let describedGround;
      function groundGeometry(surfaces) {
        describedGround ??= {
          schema: 1, units: 'meters', width: city.width, height: city.height, seed: city.seed,
          bridgeDecks: write(cleanArea(union(bridges.map(({ deck }) => deck)))),
          ...(expanded && { watersideWalkways: write(masked(union([sidewalks, bridgeWalkways]), union([plaza, greenspace, parkSidewalk]), 0)) }),
          removedBuildingCount: replacements.length,
          vacantLots: lotFeatures(lots.filter(lot => !parkingIds.has(lot.id))), parkingLots: parkingFeatures(parking), vacantParkArea, coastalSidewalkWidth, shorelineSetback,
          parkSidewalkWidth, parkFences,
          ...(parkPlans&&{largeParkArchitecture:reconciled.map(plan=>({...plan.record,actualPedestrianSurface:write(intersection(paths,plan.shape)),
            actualLawns:write(intersection(parkGrass,plan.shape))}))}),
          minorRoadExclusion: write(cleanArea(union([smallReserve, ring, waterfront]))),
          smallParkPaths: pocketPaths.map(({ centerline, ...path }) => ({ ...path, centerline: write(centerline) })),
          smallParkSurface: write(masked(smallNetwork.paths, parkFence, 0)),
          ...(miniParkAlgorithms && {miniParkPlans:miniPlans.map(plan=>describeMiniPark(plan)),openParkFrontage:write(openFrontage),parkPathDisplay:write(paths)}),
          curbs: curbs.map(write), parkPathCenterlines: centerlines.map(write),
          parkRegions: parkRegions.map((shape, i) => ({ id: i + 1, area: shape.getArea(), geometry: write(shape),
            hasPaths: intersection(shape, paths).getArea() > areaTolerance })),
          roadWidths: expanded ? Object.fromEntries(Object.entries(expanded.byKind).map(([kind, profiles]) =>
            [kind, Math.max(roadWidths[kind], ...profiles.map(profile => profile.width))])) : roadWidths, parkPathWidth,
          ...(metricStreets && {
            streetProfile: { laneWidth, lanesPerDirection, sidewalkWidth, medianWidth: expanded ? laneDimensions.median : medianWidth, oneWayWidth },
            roadJunctionCount: roadJunctions.length,
            metricRoads: expandedLayout?.displayed ?? metricRoadDisplay(streetLines, Object.fromEntries(roadShapes.map(([kind, shapes]) => [kind, union(shapes)])),
              pavement, roadJunctions, crossings, widthAt, bounds, water),
            medianTrees: planting,
            ...(miniParkAlgorithms&&{medianVegetation:planting.map(position=>treeRecord({position,archetype:"columnar",maturity:.5,elevated:true,variationSeed:city.seed+":median:"+position.join(","),plantingBed:write(point(position).buffer(.35))}))}),
          }),
          ...(expanded && { expandedStreetConfiguration: { dimensions: laneDimensions, preferences: expanded.preferences },
            finalBlocks: write(masked(blocks, pavement, 0)) }),
          junctions, candidateLegs,
        };
        return { ...describedGround, surfaces: Object.fromEntries(Object.entries(surfaces).map(([name, shape]) => [name, write(shape)])) };
      }
      function preview() {
        return {
          ...groundGeometry(groundSurfaces),
          buildings: describeBuildingEntrances(buildingPlans, curbs, 0, () => undefined),
          plazaCandidates: plazaCandidates.map(({ shape, streetSidewalk, ...space }) =>
            ({ ...space, geometry: write(shape), streetSidewalk: write(streetSidewalk) })),
          crossings: crossings.map(({ shape, strip, center, ...link }) => ({ ...link, geometry: write(shape) })),
          streetFurniture: [],
        };
      }
      function furnitureStage(report, amenitySettings, activityRobot, programmed = activityPlazas) {
        const surfaces = { ...groundSurfaces };
        report?.({ message: 'Placing street furniture' });
        const { items: streetFurniture, trafficSignals, busRoutes } = placeStreetFurniture({
          seed: city.seed, sidewalks: union([surfaces.pedestrian, surfaces.coastalSidewalk]), curbs,
          signalSidewalks: metricStreets ? masked(pedestrian, drivewayCrossing, 0) : undefined,
          signalCurbs: metricStreets ? roadEdges : undefined,
          junctions: roadRefinement?roadJunctions.filter(j=>j.legs.filter(l=>l.available>=widthAt(j.at)/2+3).length>=3):roadJunctions, widthAt,
          parkingFrontage: expandedLayout?.parkingGround,
          busNetwork: refinedUrban && expanded ? { profiles: expanded.profiles, bounds } : undefined,
          busWalk: refinedUrban && expanded ? union([surfaces.pedestrian, surfaces.coastalSidewalk, surfaces.plaza, surfaces.parkSidewalk]) : undefined,
          crossings, buildings: buildingPlans, entrances: [...entrancesOnLand, ...parking.map(site => ({ transition: site.crossing }))], bridges,
          progress: report ? items => report({ message: 'Placing street furniture', furniture: writeFurniture(items) }) : undefined,
        });
        let plazaFurniture = { items: [], stats: [] };
        if (expanded) {
          if (report && streetFurniture.length % 100) {
            report({ message: 'Placing street furniture', furniture: writeFurniture(streetFurniture.slice(-(streetFurniture.length % 100))) });
          }
          report?.({ message: designedPlazas ? 'Designing plaza zones and furniture' : 'Furnishing plazas' });
          const furnish = composedPlazas ? placeComposedPlazaFurniture : designedPlazas ? placeDesignedPlazaFurniture : placePlazaFurniture;
          plazaFurniture = furnish({
            seed: city.seed, plazas: plazaCandidates, plazaSurface: surfaces.plaza, pedestrian,
            auditCircular: radialRecords.some(record => record.upstream), refinedOrdinary: refinedUrban, tracePlazas, architecturalPlazas, activityPlazas: programmed, amenitySettings, activityRobot,
            buildings: buildingPlans, curbs, streetFurniture, crossings,
            entrances: [...entrancesOnLand, ...parking.map(site => ({ transition: site.crossing }))], bridges,
            progress: report ? items => report({ message: 'Furnishing plazas', furniture: writeFurniture(items) }) : undefined,
          });
        }
        const miniFurniture = miniPlans.flatMap(plan=>plan.items);
        const nativePathIndex=miniParkAlgorithms?spatialIndex(regularNetwork.centerlines):null;
        const largeVegetation=miniParkAlgorithms?polygons(largeReserve).map((region,index)=>furnishNativePark({
          id:'native-park-'+(index+1),region,grass:parkGrass,paths,centerlines:nativePathIndex(region).flatMap(route=>lines(intersection(route,region))),
          entrances:regularNetwork.entrances,sidewalk:parkSidewalk,fence:parkFence,road,seed:city.seed,pathWidth:parkPathWidth
        })):[];
        const vegetationFurniture=(items,street)=>miniParkAlgorithms?items.map(item=>item.kind==="tree"&&!item.tree?pavedTree(item,city.seed,road,{street}):item):items;
        const furniture = [...vegetationFurniture(streetFurniture,true), ...vegetationFurniture(plazaFurniture.items,false), ...miniFurniture,...largeVegetation.flatMap(p=>p.items)];
        const furnitureGround = cleanArea(union(furniture.map(item => item.occupiedShape ?? item.shape)));
        const classifiedFurniture = miniParkAlgorithms ? masked(furnitureGround,parkRestricted,0) : furnitureGround;
        const furnitureMask = designedPlazas && !furnitureGround.isEmpty() ? furnitureGround.buffer(0.003) : furnitureGround;
        surfaces.streetFurniture = classifiedFurniture;
        if (miniParkAlgorithms) { surfaces.parkPath = masked(surfaces.parkPath,furnitureMask,0); surfaces.parkGrass = masked(surfaces.parkGrass,furnitureMask,0); }
        surfaces.pedestrian = masked(surfaces.pedestrian, furnitureMask, 0);
        surfaces.coastalSidewalk = masked(surfaces.coastalSidewalk, furnitureMask, 0);
        if (metricStreets) {
          surfaces.parkSidewalk = masked(surfaces.parkSidewalk, furnitureMask, 0);
          surfaces.plaza = masked(surfaces.plaza, furnitureMask, 0);
        }
        const findFurniture = expanded && spatialIndex(polygons(furnitureMask));
        const statsByPlaza = new Map(plazaFurniture.stats.map(stats => [stats.plazaId, stats]));
        const furnishedPlazas = expanded ? plazaCandidates.map(space => space.use === 'plaza' ? {
          ...space, furniture: statsByPlaza.get(space.id),
          walkableShape: cleanArea(subtract(space.shape, union(findFurniture(space.shape)))),
        } : space) : plazaCandidates;
        report?.({ message: 'Checking occupied surfaces and signal layouts' });
        const validation = { inputPolygonIssues, ...validateSurfaces(surfaces) };
        const pedestrianTraversable = masked(union([walking, plaza, ...bridges.map(({ shape }) => shape)]), furnitureMask, designedPlazas ? 0 : 0.003);
        const traversable = parkPlans&&!parkPedestrianOnly.isEmpty()?masked(pedestrianTraversable,parkPedestrianOnly,0):pedestrianTraversable;
        const areas = Object.fromEntries(Object.entries(surfaces).map(([name, shape]) => [name, shape.getArea()]));
        const classified = Object.values(areas).reduce((total, area) => total + area, 0);
        return {
          pedestrian, paths, pathParts: polygons(paths), crossingLinks: crossings, entrances: entrancesOnLand, bridges, traversable,
          ...(parkPlans&&{parkPlanShapes:reconciled.map(plan=>plan.shape),pedestrianTraversable}),
          plazaCandidates: furnishedPlazas, buildingPlans, curbs, parking,
          ...(tracePlazas && { plazaTrace: plazaFurniture.traces ?? [], exportFurniture: furniture.map(item => ({
            ...writeFurniture([item])[0],
            ...(item.reservation && { reservationGeometry: write(item.reservation) }),
            ...(item.bypass && { bypassGeometry: write(item.bypass) }),
            ...(item.curbLane && { curbLaneGeometry: write(item.curbLane) }),
          })) }),
          geometry: {
            ...groundGeometry(surfaces),
            streetFurniture: writeFurniture(furniture), trafficSignals:signalIds(trafficSignals,roadJunctions),
            ...(refinement&&{roadRefinement:refinement.diagnostics}),
            ...(miniParkAlgorithms && {miniParkPlans:miniPlans.map(plan=>describeMiniPark(plan,true)),largeParkVegetation:largeVegetation.map(({items,...stats})=>stats)}),
            ...(refinedUrban && expanded && { busRoutes }),
            ...(expanded && { plazaFurnitureStats: plazaFurniture.stats }),
            ...(designedPlazas && { plazaDesigns: plazaFurniture.designs ?? [] }),
            ...(plazaFurniture.amenityAllocation && { plazaAmenityAllocation: plazaFurniture.amenityAllocation }),
            ...(metricStreets && {
              intersectionTraffic: planIntersectionTraffic(roadJunctions, crossingRoads, crossings, streetFurniture, pavement, median, expanded,
                expandedLayout?.parkingGround,roadRefinement),
            }),
            areas: { ...areas, unclassified: bounds.getArea() - classified },
          },
          validation: { ...validation,
            parksWithoutPaths: parkRegions.flatMap((shape, i) =>
              intersection(shape, paths).getArea() > areaTolerance ? [] : [i + 1]),
          },
        };
      }
      return { preview, furniture: furnitureStage };
    }
    return {
      preview: () => ({ buildings: describeBuildingEntrances(initialPlans, curbs, 0, () => undefined) }),
      ground: groundStage,
    };
  }
  return { preview: streetPreview, roadsExport, parks: parksStage, buildings: buildingsStage };
}

export function derivePedestrianGeometry(city, options) {
  const stages=createPedestrianStages(city,options);
  if(options?.largeParkArchitecture||options?.landscapeRooms||options?.landscapeComposition)stages.parks(undefined,options.parkSettings,options.robot);
  return stages.buildings().ground().furniture();
}

export function buildPedestrianSemantics(model, robot) {
  const { validation, ...result } = evaluateClearance(model, robot);
  let architecture=model.geometry.largeParkArchitecture;
  if(architecture?.length) {
    const pedestrian=polygons(model.pedestrianTraversable??model.traversable).flatMap(shape=>polygons(shape.buffer(-0.75)));
    const clearance=result.connectivity.robotComponents.map(component=>readGeometry(component.geometry));
    const findPedestrian=spatialIndex(pedestrian),findClearance=spatialIndex(clearance);
    const connected=(find,a,b)=>find(point(a)).some(part=>part.covers(point(a))&&part.covers(point(b)));
    const direct=(find,gate)=>find(point(gate.pathProbe)).some(part=>part.covers(line(gate.centerline)));
    architecture=architecture.map((park,index)=>{
      const entrances=park.entrances.map(gate=>({...gate,pedestrianAccessible:!!gate.reconciled&&direct(findPedestrian,gate),
        robotAccessible:!!gate.reconciled&&direct(findClearance,gate)}));
      const accessible=at=>entrances.some(gate=>gate.robotAccessible&&connected(findClearance,at,gate.sidewalkProbe));
      const facilities=park.facilities.map(f=>({...f,interaction:{...f.interaction,robotAccessible:accessible(f.access)},
        ...(f.building&&{building:{...f.building,robotAccessible:accessible(f.building.deliveryPoint)}})}));
      const shape=model.parkPlanShapes[index];
      const actualPathDomain=intersection(model.paths,shape).buffer(0.015);
      const finalUncoveredGraphEdges=park.graph.edges.filter(edge=>!actualPathDomain.covers(line(edge.geometry.coordinates))).length;
      const finalPark={...park,entrances,facilities,actualRobotCenterSurface:write(intersection(shape,union(findClearance(shape)))),
        validation:{...park.validation,finalUncoveredGraphEdges,finalDisconnectedEntrances:entrances.filter(gate=>!gate.pedestrianAccessible).map(gate=>gate.id),
        finalInaccessibleRobotEntrances:entrances.filter(gate=>!gate.robotAccessible).map(gate=>gate.id),
        finalInaccessibleDestinations:facilities.filter(f=>!f.interaction.robotAccessible).map(f=>f.id),
        finalInaccessibleBuildings:facilities.filter(f=>f.building&&!f.building.robotAccessible).map(f=>f.id)}};
      if(park.planner==='landscape-composition-v1')finalPark.layoutDiagnostics=compositionDiagnostics(finalPark);
      if(park.planner==='landscape-rooms-v1')finalPark.layoutDiagnostics=parkLayoutDiagnostics(finalPark);
      return finalPark;
    });
  }
  const miniClearance = model.geometry.miniParkPlans ? spatialIndex(result.connectivity.robotComponents.map(component=>readGeometry(component.geometry))) : null;
  const miniParkPlans = model.geometry.miniParkPlans?.map(park=>{
    const gates=result.parkEntrances.filter(g=>g.miniParkId===park.id);
    const same=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<.01);
    const accessible=at=>miniClearance(point(at)).some(part=>part.covers(point(at))&&gates.some(g=>g.robotAccessible&&part.covers(point(g.sidewalkProbe))));
    const shape=readGeometry(park.geometry);
    const entrances=park.entrances.map(g=>{
      const actual=gates.find(actual=>same(actual.threshold,g.threshold));
      const crossing=result.crossings.find(c=>actual?.robotAccessible&&c.robotAccessible&&actual.robotComponent===c.robotComponent&&c.ends.some(e=>g.preferredCrossing&&same(e.probe,g.preferredCrossing))&&
        c.ends.some(e=>Math.hypot(e.probe[0]-g.sidewalkProbe[0],e.probe[1]-g.sidewalkProbe[1])<4));
      return {...g,robotAccessible:!!actual?.robotAccessible,...(crossing&&{crossingId:crossing.id})};
    });
    const destinations=park.destinations.map(d=>({...d,robotAccessible:accessible(d.at)}));
    return {...park,entrances,destinations,actualRobotCenterSurface:write(intersection(shape,union(miniClearance(shape)))),
      validation:{inaccessibleEntrances:entrances.filter(g=>!g.robotAccessible).map(g=>g.id),inaccessibleDestinations:destinations.filter(d=>!d.robotAccessible).map(d=>d.id)}};
  });
  return { ...model.geometry, ...result, ...(miniParkPlans&&{miniParkPlans}), ...(architecture&&{largeParkArchitecture:architecture}), validation: { ...model.validation, ...validation } };
}
