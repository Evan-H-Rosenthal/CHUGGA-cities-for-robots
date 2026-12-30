import {inspectMounts,explainSignalDiagnostics} from '../../roads/signal-inspection.js';
import {
  areaTolerance, cleanArea, intersection, lines, polygons, spatialIndex, subtract, union, write
} from '../../geometry/geometry.js';
import { parkPathWidth } from '../../pedestrian/links.js';
import { placeStreetFurniture, writeFurniture } from '../../furnishings/furniture.js';
import { placePlazaFurniture } from '../../plazas/plaza-furniture.js';
import { placeDesignedPlazaFurniture } from '../../plazas/designed-plaza-furniture.js';
import { placeComposedPlazaFurniture } from '../../plazas/composed-plaza-furniture.js';
import { planIntersectionTraffic } from '../../roads/intersection-traffic.js';
import { pavedTree } from '../../furnishings/tree-model.js';
import { furnishNativePark } from '../../parks/native-park-furniture.js';
import { describeMiniPark } from '../../parks/mini-park-planner.js';
import { masked } from '../../geometry/stage-geometry.js';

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

export function furnishGround({
  streetLayout, plazaOptions, trafficOptions, parkAccess, parkFurniture, road, roadEdges, curbs,
  parking, buildingPlans, plazaCandidates, plaza, pedestrian, drivewayCrossing, crossingRoads,
  roadJunctions, parkGrass, entrancesOnLand, walking, bridges, crossings, expandedLayout, median,
  groundSurfaces, parkRegions, groundGeometry, inputPolygonIssues
}, report, amenitySettings, activityRobot, programmed = plazaOptions.activityPlazas) {
  const {
    metricStreets, designedPlazas, miniParkAlgorithms, roadRefinement, bounds, expanded, pavement,
    widthAt, parkPlans
  } = streetLayout;
  const {
    composedPlazas, refinedUrban, tracePlazas, architecturalPlazas, radialRecords
  } = plazaOptions;
  const { refinement, signalIds, signalPlan } = trafficOptions;
  const {
    reconciled, miniPlans, parkFence, parkSidewalk, paths, parkRestricted
  } = parkAccess;
  const { largeReserve, regularNetwork, parkPedestrianOnly } = parkFurniture;
  const { seed } = streetLayout.city;
  // Occupied areas replace individual layers without changing the ground preview.
  const surfaces = { ...groundSurfaces };
  report?.({ message: 'Placing street furniture' });
  const network = signalPlan ? planIntersectionTraffic(
    roadJunctions, crossingRoads, crossings, [], pavement, median, expanded,
    expandedLayout?.parkingGround, roadRefinement
  ) : null;
  // The clearance stage uses the circumscribed rectangle plus two buffers.
  const protectedWidth = activityRobot && Math.hypot(activityRobot.width, activityRobot.length) + 2 * activityRobot.margin;
  const { items: streetFurniture, trafficSignals, busRoutes, signalPlan: equipment } = placeStreetFurniture({
    signalNetwork: network ? { traffic: network, clearance: protectedWidth } : null,
    seed, sidewalks: union([surfaces.pedestrian, surfaces.coastalSidewalk]), curbs,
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
      seed, plazas: plazaCandidates, plazaSurface: surfaces.plaza, pedestrian,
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
    entrances:regularNetwork.entrances,sidewalk:parkSidewalk,fence:parkFence,road,seed,pathWidth:parkPathWidth
  })):[];
  const vegetationFurniture=(items,street)=>miniParkAlgorithms?items.map(item=>item.kind==="tree"&&!item.tree?pavedTree(item,seed,road,{street}):item):items;
  const furniture = [...vegetationFurniture(streetFurniture,true), ...vegetationFurniture(plazaFurniture.items,false), ...miniFurniture,...largeVegetation.flatMap(p=>p.items)];
  if (equipment) {
    const findings=inspectMounts(equipment,buildingPlans,furniture);
    equipment.advice=findings.filter(d=>d.advisory);
    equipment.diagnostics.push(...findings.filter(d=>!d.advisory));
    equipment.coverage.complete &&= equipment.diagnostics.length===0;
    explainSignalDiagnostics(equipment,network,crossings);
  }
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
        ...(equipment&&{signalPlan:{...equipment,stage:'final'}}),
        intersectionTraffic: network ?? planIntersectionTraffic(roadJunctions, crossingRoads, crossings, streetFurniture, pavement, median, expanded,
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
