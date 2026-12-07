
import {
  areaTolerance, cleanArea, cleanPoints, edges, intersection, line, lines, overlayGuard, polygon, polygonal, polygons,
  seam, spatialIndex, streetBuffer, subtract, union, write,
} from './geometry.js';
import { parkNetwork, parkPathWidth, roadCrossings } from './links.js';
import { evaluateClearance } from './clearance.js';
import { pedestrianBridges } from './bridges.js';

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
    return polygons(intersection(shape, bounds));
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
  const regions = (input, source, inset, holes) => cleanArea(union(areaRegions(input, source, bounds, inputPolygonIssues, inset, holes)));
  const sea = regions([city.water.sea], 'sea');
  const river = regions([city.water.river], 'river');
  const water = cleanArea(union([sea, river]));
  const parkOutline = regions([...city.parks.large, ...city.parks.small], 'parks');
  const buildings = masked(regions(city.buildings, 'buildings', 0, city.buildingHoles), water);
  const roadLines = Object.fromEntries(Object.keys(roadWidths).map(kind => [kind,
    (city.roads[kind] ?? []).map(cleanPoints).filter(points => points.length >= 2).map(line)]));
  const findPark = spatialIndex(polygons(parkOutline));
  const pavement = union(Object.entries(roadLines).flatMap(([kind, lines]) =>
    lines.map(shape => {
      const street = kind === 'minor' ? subtract(shape, union(findPark(shape))) : shape;
      return polygonal(intersection(streetBuffer(street, roadWidths[kind] / 2), bounds));
    })));
  const road = masked(pavement, union([water, buildings]));
  const reserve = masked(parkOutline, union([water, buildings, road]));
  // Legacy engine snapshots exported blocks with half of the building setback.
  const inset = city.blockInset ?? (city.settings?.shrinkSpacing ?? 0) / 2;
  const blocks = regions(city.blocks, 'blocks', inset + seam, city.blockHoles);
  const pedestrian = masked(blocks, union([water, buildings, road, reserve]));
  const { paths, centerlines, entrances } = parkNetwork(roadLines.minor, reserve, pedestrian, bounds);
  const { crossings, junctions, candidateLegs } = roadCrossings(city.roads, road, pedestrian, paths, bounds);
  const crossing = cleanArea(union(crossings.map(({ shape }) => shape)));
  const surfaces = {
    pedestrian, road: masked(road, crossing), crossing, parkPath: paths, parkGrass: masked(reserve, paths),
    building: buildings, water,
  };
  const findPedestrian = spatialIndex(polygons(pedestrian).map(shape => shape.buffer(seam)));
  const curbs = edges(road.getBoundary()).flatMap(edge => findPedestrian(edge)
    .flatMap(surface => lines(intersection(edge, surface))).filter(curb => curb.getLength() > 0.01).map(write));
  const validation = { inputPolygonIssues, ...validateSurfaces(surfaces) };
  // Use the checked transition strips in the clearance graph to carry each
  // crossing through the curbs into both of its existing landing surfaces.
  const walking = cleanArea(union([pedestrian, paths, ...crossings.map(({ strip }) => strip),
    ...entrances.map(({ transition }) => transition)]));
  const bridges = pedestrianBridges({ roadLines, roadWidths, river, sea, bounds, buildings,
    grass: surfaces.parkGrass, pavement, walking });
  const traversable = cleanArea(union([walking, ...bridges.map(({ shape }) => shape)]));
  const parkRegions = polygons(reserve);
  const areas = Object.fromEntries(Object.entries(surfaces).map(([name, shape]) => [name, shape.getArea()]));
  const classified = Object.values(areas).reduce((total, area) => total + area, 0);
  return {
    pedestrian, paths, pathParts: polygons(paths), crossingLinks: crossings, entrances, bridges, traversable,
    geometry: {
      schema: 1, units: 'meters', width: city.width, height: city.height, seed: city.seed,
      surfaces: Object.fromEntries(Object.entries(surfaces).map(([name, shape]) => [name, write(shape)])),
      curbs, parkPathCenterlines: centerlines.map(write),
      parkRegions: parkRegions.map((shape, i) => ({ id: i + 1, area: shape.getArea(), geometry: write(shape),
        hasPaths: intersection(shape, paths).getArea() > areaTolerance })),
      roadWidths, parkPathWidth,
      areas: { ...areas, unclassified: bounds.getArea() - classified },
      junctions, candidateLegs,
    },
    validation: { ...validation,
      parksWithoutPaths: parkRegions.flatMap((shape, i) =>
        intersection(shape, paths).getArea() > areaTolerance ? [] : [i + 1]),
    },
  };
}

export function buildPedestrianSemantics(model, robot) {
  const { validation, ...result } = evaluateClearance(model, robot);
  return { ...model.geometry, ...result, validation: { ...model.validation, ...validation } };
}
