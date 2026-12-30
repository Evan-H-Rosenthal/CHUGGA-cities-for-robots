import { detectCorridors } from '../../roads/corridor-conflicts.js';
import { repairCorridors } from '../../roads/corridor-repairs.js';
import { validateSurface } from '../../roads/road-surface.js';
import { isAvenue, metricRoadWidths, originalRoadWidths } from '../../roads/mapgenerator-profiles.js';
import {
  cleanArea, empty, cleanPoints, point, edges, intersection, line, lines, polygon, polygonal,
  polygons, seam, spatialIndex, streetBuffer, surfaceBand, subtract, union, write, readGeometry
} from '../../geometry/geometry.js';
import { compoundRoadJunctions, intersectionLegs, parkPathWidth, roadCrossings } from '../../pedestrian/links.js';
import { evaluateClearance } from '../../validation/clearance.js';
import { insetLot, shorelineSetback } from '../../parcels/land-use.js';
import { parkSidewalkWidth } from '../../parks/park-perimeter.js';
import { placeStreetFurniture, writeFurniture } from '../../furnishings/furniture.js';
import { planIntersectionTraffic } from '../../roads/intersection-traffic.js';
import { neighborhoodOneWays } from '../../roads/one-way.js';
import { normalizeRadialStreets } from '../../roads/radial-streets.js';
import { radialBuildingSites, describeRadialSites } from '../../parcels/radial-blocks.js';
import { inspectCivicSurfaces } from '../../validation/civic-diagnostics.js';
import { refineRoadNetwork, inspectRoadNetwork, inspectTrafficApproaches } from '../../roads/road-refinement.js';
import { finalizeExpandedStreets, planExpandedStreets, prepareStreetProfiles } from '../../roads/expanded-streets.js';
import { planLargePark } from '../../parks/large-park-planner.js';
import { planLandscapePark } from '../../parks/landscape-park-planner.js';
import { planLandscapeComposition } from '../../parks/landscape-composition-planner.js';
import { compositionDiagnostics } from '../../parks/landscape-composition-diagnostics.js';
import { parkLayoutDiagnostics } from '../../parks/park-layout-diagnostics.js';
import { areaRegions, masked } from '../../geometry/stage-geometry.js';
import { prepareBuildings } from './building-stage.js';

// The map's original visible carriageway widths, without display outlines.
export const roadWidths = originalRoadWidths;

export function createPedestrianStages(city, { metricStreets = false, expandedSettings = null, designedPlazas = false, composedPlazas = false, refinedUrban = !!city.civicReservations, tracePlazas = false, architecturalPlazas = false, activityPlazas = false, largeParkArchitecture = false, landscapeRooms = false, landscapeComposition = false, miniParkAlgorithms = false, miniParkRobot, signalPlan=false,corridorCheck=false,surfaceIntegrity=false,roadRefinement=false, refineParcelNetwork } = {}) {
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

  function roadsExport(referenceTraffic=null,signalTrace=null,captureSignalInputs=null){
    const road=masked(pavement,water,0);
    // A provisional dry roadside strip is sufficient for the original crossing and signal planners.
    // No buildings, park interiors, furniture or final accessibility are generated.
    const sidewalk=masked(intersection(pavement.buffer(3.2),bounds),union([pavement,water]),0);
    const crossingRoads=Object.fromEntries(Object.entries(streetLines).map(([kind,routes])=>[kind,routes.map(route=>route.getCoordinates())]));
    const {crossings,roadJunctions}=roadCrossings(crossingRoads,road,sidewalk,empty,bounds,widthAt,isAvenue,
      shape=>intersection(shape,water).getArea()>.001,expanded?.profiles.map(profile=>profile.widthForCrossing),roadRefinement,roadRefinement?expanded?.junctions:undefined);
    const curbs=edges(road.getBoundary());
    const layout=expanded?finalizeExpandedStreets(expanded,bounds,water,roadJunctions,crossings,empty,pavement,widthAt):null;
    const network=signalPlan&&layout?planIntersectionTraffic(roadJunctions,crossingRoads,crossings,[],pavement,layout.median,expanded,layout.parkingGround,roadRefinement):null;
    captureSignalInputs?.({curbs,sidewalk,water,crossings,network});
    const {items,trafficSignals,signalPlan:equipment}=placeStreetFurniture({seed:city.seed,sidewalks:sidewalk,signalSidewalks:sidewalk,
      curbs,signalCurbs:curbs,junctions:roadRefinement?roadJunctions.filter(j=>j.legs.filter(l=>l.available>=widthAt(j.at)/2+3).length>=3):roadJunctions,widthAt,crossings,buildings:[],entrances:[],bridges:[],signalsOnly:true,signalNetwork:network?{traffic:network,trace:signalTrace}:null});
    const signals=items.filter(item=>item.kind==='trafficLight');
    let routeIndex=0;
    const traffic=network??(layout?planIntersectionTraffic(roadJunctions,crossingRoads,crossings,signals,pavement,layout.median,expanded,layout.parkingGround,roadRefinement):[]);
    return {...(equipment&&{signalPlan:{...equipment,stage:'provisional'}}),units:'meters',coordinates:{origin:[0,0],x:'right',y:'down'},checkpointStage:2,width:city.width,height:city.height,seed:city.seed,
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

  // Read park plans at the start of each building run, after the optional park step.
  function buildingsStage(nextCity = city, report, parkRobot = miniParkRobot, parkProbabilities) {
    return prepareBuildings({
      streetLayout: {
        city, metricStreets, designedPlazas, miniParkAlgorithms, roadRefinement, bounds, expanded,
        pavement, widthAt, parkPlans
      },
      plazaOptions: {
        composedPlazas, refinedUrban, tracePlazas, architecturalPlazas, activityPlazas,
        radialRecords
      },
      trafficOptions: { refinement, signalIds, signalPlan },
      largeParkArchitecture, roadWidths, river, largeParks, water, smallParks,
      radialDisk, originalParks, shorePoints, roadLines, streetLines, coastalWidth, shoreBand,
      parkTraces, sourceInset, blockRecords, radialSites, streetIssues, ordinaryParkLand, sea,
      roadShapes
    }, nextCity, report, parkRobot, parkProbabilities);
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
