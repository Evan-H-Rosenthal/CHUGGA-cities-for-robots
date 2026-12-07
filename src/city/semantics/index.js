
import {
  areaTolerance, cleanArea, cleanPoints, edges, intersection, line, lines, overlayGuard, polygon, polygonal, polygons,
  seam, spatialIndex, streetBuffer, subtract, union, write,
} from './geometry.js';
import { parkNetwork, parkPathWidth, roadCrossings } from './links.js';
import { evaluateClearance } from './clearance.js';
import { pedestrianBridges } from './bridges.js';
import {
  classifyVacantLots, coastalSidewalks, coastalSidewalkWidth, lotFeatures, shorelineSetback, vacantParkArea, waterfrontParcels,
} from './land-use.js';
import { largeParksAcrossRiver, planRiverParks, parkRiverLinks } from './park-river.js';
import { smallParkPaths, smallParkPathWidth } from './small-parks.js';

// The map's original visible carriageway widths, without display outlines.
export const roadWidths = { minor: 2, major: 4, riverbank: 4, main: 5, coastal: 5 };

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
  const mask = guard && !exclusions.isEmpty() ? exclusions.buffer(guard) : exclusions;
  const find = spatialIndex(polygons(mask));
  return cleanArea(union(polygons(geometry).map(shape => polygonal(subtract(shape, union(find(shape)))))));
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

export function derivePedestrianGeometry(city) {
  const bounds = polygon([[0, 0], [city.width, 0], [city.width, city.height], [0, city.height]]);
  const inputPolygonIssues = [];
  const readAreas = (input, source, inset = 0, holes) =>
    areaRegions(input, source, bounds, inputPolygonIssues, inset, holes);
  const regions = (input, source, holes) =>
    cleanArea(union(readAreas(input, source, 0, holes).map(({ shape }) => shape)));
  const sea = regions([city.water.sea], 'sea');
  const originalRiver = regions([city.water.river], 'river');
  const largeParks = readAreas(city.parks.large, 'large parks');
  const riverParks = largeParksAcrossRiver(largeParks, union([sea, originalRiver]), originalRiver);
  const { plans: riverPlans, river } = planRiverParks(riverParks, originalRiver, city.seed);
  const water = cleanArea(union([sea, river]));
  const smallParks = readAreas(city.parks.small, 'small parks');
  const originalParks = [...largeParks, ...smallParks];
  const originalOutline = cleanArea(union(originalParks.map(({ shape }) => shape)));
  const buildings = masked(regions(city.buildings, 'buildings', city.buildingHoles), water);
  const shorePoints = cleanPoints(city.water.coastline ?? []);
  // The detailed shoreline is rendered with more noise than the roadway and sea edge.
  // Preserve its setback on the shore side without allowing that noise to mark inland lots.
  const shoreLimit = sea.isEmpty() ? bounds : intersection(sea.buffer(roadWidths.coastal / 2), bounds);
  const shoreBand = shorePoints.length >= 2
    ? cleanArea(intersection(streetBuffer(line(shorePoints), shorelineSetback), shoreLimit))
    : union([]);
  const roadLines = Object.fromEntries(Object.keys(roadWidths).map(kind => [kind,
    (city.roads[kind] ?? []).map(cleanPoints).filter(points => points.length >= 2).map(line)]));
  const findPark = spatialIndex(polygons(originalOutline));
  const pavement = union(Object.entries(roadLines).flatMap(([kind, lines]) =>
    lines.map(shape => {
      const street = kind === 'minor' ? subtract(shape, union(findPark(shape))) : shape;
      return polygonal(intersection(streetBuffer(street, roadWidths[kind] / 2), bounds));
    })));
  const road = masked(pavement, union([water, buildings]));
  const blockRecords = readAreas(city.blocks, 'blocks', 0, city.blockHoles);
  const crossRiverParks = new Set(riverParks.map(park => park.parkIndex));
  const shoreParcels = waterfrontParcels(water, shoreBand, pavement, union([]));
  // Large parks spanning the river are managed places with intentional paths on their banks.
  const retainedLarge = largeParks.filter(({ shape, index }) => crossRiverParks.has(index) || !shoreParcels.touches(shape));
  const retainedSmall = smallParks.filter(({ shape }) => !shoreParcels.touches(shape));
  const retainedParks = new Set([...retainedLarge, ...retainedSmall]);
  const parkOutline = cleanArea(union([...retainedParks].map(({ shape }) => shape)));
  const suppressed = cleanArea(union(originalParks.filter(park => !retainedParks.has(park))
    .flatMap(({ shape }) => shoreParcels.dryParts(shape))));
  const waterfront = masked(union([
    waterfrontParcels(water, shoreBand, pavement, parkOutline).ground(blockRecords), suppressed,
  ]), union([buildings, parkOutline]), 0);
  const originalReserve = masked(parkOutline, union([water, buildings, road, shoreBand, waterfront]));
  const lots = classifyVacantLots(blockRecords, buildings,
    union([water, buildings, pavement, parkOutline, shoreBand]), city.seed, waterfront);
  const convertedParks = lots.filter(lot => lot.category === 'park').map(lot => lot.interior);
  const convertedPark = cleanArea(union(convertedParks));
  const fenced = cleanArea(union(lots.filter(lot => lot.category === 'vacant').map(lot => lot.interior)));
  const reserve = cleanArea(union([originalReserve, convertedPark]));
  const shoreline = masked(shoreBand, union([water, buildings, road, reserve, fenced, waterfront]));
  const blocked = union([water, buildings, fenced, shoreBand, waterfront]);
  const pedestrianExclusions = union([blocked, road, reserve]);
  // Legacy engine snapshots exported blocks with half of the building setback.
  const inset = city.blockInset ?? (city.settings?.shrinkSpacing ?? 0) / 2;
  const blocks = cleanArea(union(blockRecords.map(({ shape }) => polygonal(intersection(shape.buffer(inset + seam), bounds)))));
  // Upstream exports the shoreline road first, followed by a riverbank road.
  const coastRoad = shorePoints.length >= 2 ? roadLines.coastal[0] : undefined;
  const sidewalks = coastalSidewalks(coastRoad, roadWidths.coastal, bounds,
    pedestrianExclusions.buffer(overlayGuard));
  const pedestrian = cleanArea(union([masked(blocks, pedestrianExclusions), sidewalks]));
  const smallReserve = cleanArea(union([convertedPark,
    polygonal(intersection(originalReserve, union(retainedSmall.map(({ shape }) => shape))))]));
  const largeReserve = cleanArea(subtract(originalReserve, smallReserve));
  const riverParkGround = cleanArea(union(riverPlans.map(plan => plan.shape)));
  const nativeParkRoads = roadLines.minor.flatMap(shape => lines(subtract(shape, riverParkGround)));
  const pocketPaths = polygons(smallReserve).flatMap((shape, i) => smallParkPaths(shape, i + 1, city.seed));
  const regularNetwork = parkNetwork([...nativeParkRoads, ...riverPlans.flatMap(plan => plan.routes)],
    largeReserve, pedestrian, bounds);
  const smallNetwork = parkNetwork(pocketPaths.map(({ centerline }) => centerline), smallReserve, pedestrian, bounds, smallParkPathWidth);
  const parkPaths = cleanArea(union([regularNetwork.paths, smallNetwork.paths]));
  const parkLinks = parkRiverLinks(riverPlans, parkPaths, river, union([sea, shoreBand, fenced, waterfront, buildings]), road);
  const paths = cleanArea(union([parkPaths, ...parkLinks.map(({ shape }) => polygonal(intersection(shape, reserve)))]));
  const centerlines = [...regularNetwork.centerlines, ...smallNetwork.centerlines];
  const entrances = [...regularNetwork.entrances, ...smallNetwork.entrances];
  const riverParkApproaches = riverPlans.flatMap(plan => plan.routes
    .flatMap(path => lines(intersection(path, largeReserve))));
  const { crossings: proposedCrossings, junctions, candidateLegs } =
    roadCrossings(city.roads, road, pedestrian, paths, bounds, riverParkApproaches);
  const findBlocked = spatialIndex(polygons(blocked));
  const crossesBlockedGround = shape =>
    findBlocked(shape).some(obstacle => intersection(shape, obstacle).getArea() > areaTolerance);
  const crossings = proposedCrossings.filter(({ strip }) => !crossesBlockedGround(strip));
  const crossing = cleanArea(union(crossings.map(({ shape }) => shape)));
  const surfaces = {
    pedestrian: masked(pedestrian, sidewalks, 0), coastalSidewalk: sidewalks,
    road: masked(road, crossing), crossing, parkPath: paths, parkGrass: masked(reserve, paths),
    fencedLot: fenced, waterfront, shoreline, building: buildings, water,
  };
  const findPedestrian = spatialIndex(polygons(pedestrian).map(shape => shape.buffer(seam)));
  const curbs = edges(road.getBoundary()).flatMap(edge => findPedestrian(edge)
    .flatMap(surface => lines(intersection(edge, surface))).filter(curb => curb.getLength() > 0.01).map(write));
  const validation = { inputPolygonIssues, ...validateSurfaces(surfaces) };
  // Use the checked transition strips in the clearance graph to carry each
  // crossing through the curbs into both of its existing landing surfaces.
  const entrancesOnLand = entrances.map(entrance => ({
    ...entrance,
    transition: crossesBlockedGround(entrance.transition)
      ? polygonal(subtract(entrance.transition, union(findBlocked(entrance.transition))))
      : entrance.transition,
  }));
  const walking = cleanArea(union([pedestrian, paths, ...crossings.map(({ strip }) => strip),
    ...entrancesOnLand.map(({ transition }) => transition)]));
  const bridges = pedestrianBridges({ roadLines, roadWidths, river, sea, bounds, buildings,
    grass: union([surfaces.parkGrass, fenced, shoreBand]), pavement, walking });
  const traversable = cleanArea(union([walking, ...bridges.map(({ shape }) => shape), ...parkLinks.map(({ shape }) => shape)]));
  const parkRegions = polygons(reserve);
  const areas = Object.fromEntries(Object.entries(surfaces).map(([name, shape]) => [name, shape.getArea()]));
  const classified = Object.values(areas).reduce((total, area) => total + area, 0);
  return {
    pedestrian, paths, pathParts: polygons(paths), crossingLinks: crossings, entrances: entrancesOnLand, bridges, parkLinks, traversable,
    geometry: {
      schema: 1, units: 'meters', width: city.width, height: city.height, seed: city.seed,
      surfaces: Object.fromEntries(Object.entries(surfaces).map(([name, shape]) => [name, write(shape)])),
      vacantLots: lotFeatures(lots), vacantParkArea, coastalSidewalkWidth, shorelineSetback,
      minorRoadExclusion: write(cleanArea(union([smallReserve, waterfront, riverParkGround]))),
      riverGeometry: write(river),
      riverParkSurface: write(polygonal(intersection(paths, riverParkGround))),
      riverParkStreamlines: riverPlans.flatMap(plan => plan.routes.map(shape => write(shape))),
      smallParkPaths: pocketPaths.map(({ centerline, ...path }) => ({ ...path, centerline: write(centerline) })),
      smallParkSurface: write(smallNetwork.paths),
      curbs, parkPathCenterlines: centerlines.map(write),
      parkRegions: parkRegions.map((shape, i) => ({ id: i + 1, area: shape.getArea(), geometry: write(shape),
        hasPaths: intersection(shape, paths).getArea() > areaTolerance })),
      roadWidths, parkPathWidth,
      areas: { ...areas, unclassified: bounds.getArea() - classified },
      junctions, candidateLegs,
    },
    validation: { ...validation,
      riverParksWithoutLink: riverParks.filter(park => !parkLinks.some(link => link.parkIndex === park.parkIndex))
        .map(park => park.parkIndex),
      parksWithoutPaths: parkRegions.flatMap((shape, i) =>
        intersection(shape, paths).getArea() > areaTolerance ? [] : [i + 1]),
    },
  };
}

export function buildPedestrianSemantics(model, robot) {
  const { validation, ...result } = evaluateClearance(model, robot);
  return { ...model.geometry, ...result, validation: { ...model.validation, ...validation } };
}
