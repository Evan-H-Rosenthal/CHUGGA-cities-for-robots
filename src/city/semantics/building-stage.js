import { isAvenue, sidewalkWidth } from '../mapgenerator-profiles.js';
import { reserveStreetCorridors } from '../../engine/roads/metric-roads.js';
import {
  cleanArea, empty, point, edges, intersection, lines, overlayGuard, polygonal, polygons, seam,
  spatialIndex, subtract, union
} from '../../engine/geometry/geometry.js';
import { narrowMiniPark, planParking } from '../../engine/parcels/parking.js';
import { parkNetwork, roadCrossings } from '../../engine/pedestrian/links.js';
import { classifyVacantLots, coastalSidewalks, insetLot, waterfrontParcels } from '../../engine/parcels/land-use.js';
import { fencePark, parkSidewalkWidth } from '../../engine/parks/park-perimeter.js';
import { fillVacantRadialBlocks } from '../../engine/parcels/radial-blocks.js';
import { refineHabitableFootprints } from '../../engine/parcels/habitable-buildings.js';
import { describeBuildingEntrances, planBuildingEntrances } from '../../engine/parcels/buildings.js';
import { findPlazaCandidates } from '../../engine/plazas/plazas.js';
import { smallParkPaths, smallParkPathWidth } from '../../engine/parks/small-parks.js';
import { planMiniParks, openCellsFrontage } from '../../engine/parks/mini-park-planner.js';
import { areaRegions, masked } from '../../engine/geometry/stage-geometry.js';
import { prepareGround } from './ground-stage.js';

export function prepareBuildings({
  streetLayout, plazaOptions, trafficOptions, largeParkArchitecture, roadWidths,
  river, largeParks, water, smallParks, radialDisk, originalParks, shorePoints, roadLines,
  streetLines, coastalWidth, shoreBand, parkTraces, sourceInset, blockRecords, radialSites,
  streetIssues, ordinaryParkLand, sea, roadShapes
}, nextCity, report, parkRobot, parkProbabilities) {
  const {
    city, metricStreets, designedPlazas, miniParkAlgorithms, roadRefinement, bounds, expanded,
    pavement, widthAt, parkPlans
  } = streetLayout;
  const { refinedUrban, radialRecords } = plazaOptions;
  if (largeParkArchitecture && !parkPlans) throw new Error('Generate the Large Parks checkpoint before buildings.');
  // A retry must start with street diagnostics only.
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

  return {
    preview: () => ({ buildings: describeBuildingEntrances(initialPlans, curbs, 0, () => undefined) }),
    ground: progress => prepareGround({
      streetLayout, plazaOptions, trafficOptions,
      parkAccess: {
        reconciled, miniPlans, parkFence, parkSidewalk, paths, parkRestricted
      },
      parkFurniture: { largeReserve, regularNetwork, parkPedestrianOnly },
      roadWidths, sea, river, water, streetLines, shoreBand, roadShapes, buildings, road,
      waterfront, lots, parkingPlans, parkingLots, parkingIds, fenced, reserve, shoreline,
      obstacles, ring, blocks, smallReserve, pocketPaths, openParkLinks, smallNetwork,
      centerlines, entrances, parkFences, initialPedestrian, sidewalks, parkFacilities,
      miniFacilities, curbs, candidates, initialPlans, roadEdges, inputPolygonIssues
    }, progress)
  };
}
