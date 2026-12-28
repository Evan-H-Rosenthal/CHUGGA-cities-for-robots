import {
  isAvenue, laneWidth, medianWidth, lanesPerDirection, oneWayWidth, sidewalkWidth
} from '../mapgenerator-profiles.js';
import { avenueMedians, metricRoadDisplay } from '../../engine/roads/metric-roads.js';
import {
  areaTolerance, cleanArea, empty, point, intersection, polygonal, polygons, spatialIndex, subtract,
  union, write
} from '../../engine/geometry/geometry.js';
import { parkingFeatures } from '../../engine/parcels/parking.js';
import { parkPathWidth, roadCrossings } from '../../engine/pedestrian/links.js';
import { pedestrianBridges } from '../../engine/pedestrian/bridges.js';
import { coastalSidewalkWidth, lotFeatures, shorelineSetback, vacantParkArea } from '../../engine/parcels/land-use.js';
import { parkSidewalkWidth } from '../../engine/parks/park-perimeter.js';
import { finalizeExpandedStreets, laneDimensions } from '../../engine/roads/expanded-streets.js';
import { describeBuildingEntrances, recheckBuildingEntrances } from '../../engine/parcels/buildings.js';
import { fencedGreenspace } from '../../engine/plazas/plazas.js';
import { treeRecord } from '../../engine/furnishings/tree-model.js';
import { describeMiniPark } from '../../engine/parks/mini-park-planner.js';
import { masked, maskedSequential } from '../../engine/geometry/stage-geometry.js';
import { furnishGround } from './furniture-stage.js';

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

export function prepareGround({
  streetLayout, plazaOptions, trafficOptions, parkAccess, parkFurniture, roadWidths, sea, river,
  water, streetLines, shoreBand, roadShapes, buildings, road, waterfront, lots, parkingPlans,
  parkingLots, parkingIds, fenced, reserve, shoreline, obstacles, ring, blocks, smallReserve,
  pocketPaths, openParkLinks, smallNetwork, centerlines, entrances, parkFences, initialPedestrian,
  sidewalks, parkFacilities, miniFacilities, curbs, candidates, initialPlans, roadEdges,
  inputPolygonIssues
}, report) {
  const {
    city, metricStreets, designedPlazas, miniParkAlgorithms, roadRefinement, bounds, expanded,
    pavement, widthAt, parkPlans
  } = streetLayout;
  const {
    reconciled, miniPlans, parkFence, parkSidewalk, paths, parkRestricted
  } = parkAccess;
  // Crossing edits belong to this run, including when buildings are reused.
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
  // Cache only this run's shared descriptions. Surface geometry varies with furniture.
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

  return {
    preview,
    furniture: (progress, amenities, robot, programmed) =>
      furnishGround({
        streetLayout, plazaOptions, trafficOptions, parkAccess, parkFurniture,
        road, roadEdges, curbs, parking, buildingPlans, plazaCandidates, plaza, pedestrian,
        drivewayCrossing, crossingRoads, roadJunctions, parkGrass, entrancesOnLand, walking,
        bridges, crossings, expandedLayout, median, groundSurfaces, parkRegions, groundGeometry,
        inputPolygonIssues
      }, progress, amenities, robot, programmed)
  };
}
