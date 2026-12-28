
import assert from 'node:assert/strict';
import test from 'node:test';
import jsts from 'jsts';
import { angularBuffer, edges, intersection, line, lines, point, polygon, polygons, subtract, union } from '../src/engine/geometry/geometry.js';
import { createRoadSvg } from '../src/exporters/roads/road-export.js';
import { streetGenerationSettings, expandedDefaults } from '../src/engine/roads/mapgenerator-profiles.js';
import { roadCrossings } from '../src/engine/pedestrian/links.js';
import { placeStreetFurniture, writeFurniture } from '../src/engine/furnishings/furniture.js';
import { placePlazaFurniture } from '../src/engine/plazas/plaza-furniture.js';
import { placeDesignedPlazaFurniture } from '../src/engine/plazas/designed-plaza-furniture.js';
import { placeComposedPlazaFurniture } from '../src/engine/plazas/composed-plaza-furniture.js';
import { buildPedestrianSemantics, createPedestrianStages, derivePedestrianGeometry } from '../src/engine/pipeline/stages/index.js';
import { planExpandedStreets, laneDimensions } from '../src/engine/roads/expanded-streets.js';
import { radialBuildingSites, fillVacantRadialBlocks } from '../src/engine/parcels/radial-blocks.js';
import { refineHabitableFootprints, buildingFootprintLimits } from '../src/engine/parcels/habitable-buildings.js';
import { createMapCheckpoints, defaults, generateMap } from '../public/vendor/mapgenerator/engine.mjs';

const coords = (...points) => points.map(([x, y]) => ({ x, y }));
const rect = (l, t, r, b) => coords([l, t], [r, t], [r, b], [l, b]);
const reader = new jsts.io.GeoJSONReader();

function cityFixture() {
  return {
    width: 100, height: 100, seed: 'fixture',
    settings: { shrinkSpacing: 0 },
    roads: {
      main: [coords([50, 0], [50, 100])],
      major: [coords([0, 50], [100, 50])],
      minor: [coords([75, 50], [75, 93]), coords([92, 78], [92, 90])],
    },
    parks: { large: [rect(50, 50, 100, 100)], small: [] },
    blocks: [rect(0, 0, 50, 50), rect(50, 0, 100, 50), rect(0, 50, 50, 100), rect(50, 50, 100, 100)],
    buildings: [rect(12, 16, 29, 38)],
    water: { sea: [], river: [] },
  };
}

test('derive non-overlapping metric pedestrian surfaces, curbs, crossings and park access', () => {
  const city = cityFixture();
  city.buildings.push(rect(70, 16, 80, 24), rect(16, 68, 25, 79));
  const source = structuredClone(city);
  const model = derivePedestrianGeometry(city);
  const result = buildPedestrianSemantics(model);
  assert.deepEqual(city, source);
  assert.deepEqual(result, buildPedestrianSemantics(derivePedestrianGeometry(city)));
  assert.equal(result.units, 'meters');
  assert.deepEqual(result.validation.invalidPolygons, []);
  assert.deepEqual(result.validation.overlappingSurfaces, []);
  assert.deepEqual(result.validation.disconnectedCrossings, []);
  assert(result.curbs.length > 0);
  assert.equal(result.areas.building, 17 * 22 + 10 * 8 + 9 * 11);
  const sidewalk = reader.read(result.surfaces.pedestrian);
  const at = (x, y) => reader.read({ type: 'Point', coordinates: [x, y] });
  assert(reader.read(result.surfaces.plaza).covers(at(5, 5)), 'a door-facing plaza occupies the open block space');
  assert(model.traversable.covers(at(5, 5)), 'the plaza remains traversable');
  const furniture = reader.read(result.surfaces.streetFurniture);
  assert(model.traversable.intersection(furniture).getArea() < 0.0001);
  assert(reader.read(result.surfaces.plaza).intersection(furniture).getArea() < 0.0001);
  assert(reader.read(result.surfaces.parkSidewalk).intersection(furniture).getArea() < 0.0001);
  const plaza = result.plazaCandidates.find(space => reader.read(space.geometry).covers(at(5, 5)));
  assert.equal(plaza.use, 'plaza');
  assert(result.buildings.some(building => building.entrances.some(door => door.plazaId === plaza.id)));
  assert(!sidewalk.covers(at(15, 20)), 'footprint is a hole in the pedestrian polygon');
  assert(!sidewalk.covers(at(78, 78)), 'park landscaping is excluded');
  assert(!sidewalk.covers(at(50, 50)), 'road area is excluded');
  const perimeter = reader.read(result.surfaces.parkSidewalk);
  const fence = reader.read(result.surfaces.parkFence);
  const [park] = result.parkEntrances;
  assert.equal(park.kind, 'direct');
  assert(park.connected && park.robotAccessible);
  assert(perimeter.covers(at(...park.sidewalkProbe)));
  assert(model.traversable.covers(at(60, 53)));
  assert(fence.covers(at(60, 54.402)) && !model.traversable.covers(at(60, 54.402)));
  assert(!fence.covers(at(75, 54.402)), 'the walkable entrance breaks the fence');
  assert(result.crossings.some(crossing => crossing.robotAccessible &&
    crossing.robotComponent === park.robotComponent &&
    crossing.ends.some(end => perimeter.covers(at(...end.probe)))));
  assert.equal(result.validation.inaccessibleParkPathComponents.length, 1);
  assert(result.crossings.some(crossing => crossing.robotAccessible));
  assert(result.crossings.every(crossing => crossing.ends.length === 2 &&
    crossing.ends.every(end => end.ramp.point === end.curb)));
  const larger = buildPedestrianSemantics(model, { width: 2, length: 3, margin: 0.2 });
  assert.deepEqual(larger.surfaces, result.surfaces);
  assert(larger.robot.requiredClearanceMeters > result.robot.requiredClearanceMeters);
  assert(larger.connectivity.robotCenterArea < result.connectivity.robotCenterArea);
  assert(larger.validation.insufficientClearanceCrossings.length > 0);
});

test('reject crossings without two pedestrian landings and flag invalid input rings', () => {
  const city = cityFixture();
  city.blocks = [city.blocks[0], coords([30, 10], [33, 13], [30, 13], [33, 10])];
  city.parks.large = [];
  const result = buildPedestrianSemantics(derivePedestrianGeometry(city));
  assert.deepEqual(result.crossings, []);
  assert.deepEqual(result.validation.inputPolygonIssues, [{ source: 'blocks', index: 1, action: 'repaired' }]);
  assert.deepEqual(result.validation.invalidPolygons, []);
});

test('join an existing park path directly to an adjacent block on foot', () => {
  const city = cityFixture();
  city.roads = { minor: [coords([40, 55], [55, 55], [70, 55])] };
  city.parks.large = [rect(40, 40, 80, 80)];
  city.blocks = [rect(0, 0, 100, 100)];
  const result = buildPedestrianSemantics(derivePedestrianGeometry(city));
  assert.equal(result.crossings.length, 0);
  assert.equal(result.parkEntrances.length, 1);
  const [entrance] = result.parkEntrances;
  assert.equal(entrance.kind, 'direct');
  assert(entrance.connected && entrance.robotAccessible);
  assert.deepEqual(result.validation.inaccessibleParkPathComponents, []);
});

test('clearance splits a geometrically connected block at a narrow passage', () => {
  const city = cityFixture();
  city.roads = {};
  city.parks.large = [];
  city.blocks = [rect(0, 0, 100, 100)];
  city.buildings = [rect(45, 0, 55, 49.5), rect(45, 50.5, 55, 100)];
  const model = derivePedestrianGeometry(city);
  const small = buildPedestrianSemantics(model, { width: 0.45, length: 0.45, margin: 0.1 });
  const standard = buildPedestrianSemantics(model);
  assert.equal(small.connectivity.rawComponents.length, 1);
  assert.equal(small.connectivity.robotComponents.length, 1);
  assert.equal(standard.connectivity.robotComponents.length, 2);
});

test('areas without a facing door become fenced and leave a walkable street frontage', () => {
  const city = cityFixture();
  city.parks.large = [];
  city.roads = { major: city.roads.major };
  city.buildings = [
    rect(24, 0, 34, 46.4),
    rect(53, 3, 97, 45),
    rect(3, 53, 47, 97),
    rect(53, 53, 97, 97),
  ];
  const model = derivePedestrianGeometry(city);
  const normal = buildPedestrianSemantics(model);
  const wide = buildPedestrianSemantics(model, { width: 2.2, length: 0.9, margin: 0.15 });
  const at = (x, y) => reader.read({ type: 'Point', coordinates: [x, y] });
  const court = normal.plazaCandidates.find(candidate => reader.read(candidate.geometry).covers(at(12, 25)));
  assert.deepEqual(normal.crossings, []);
  assert.equal(court?.use, 'greenspace');
  assert.equal(court.robotAccessible, false);
  assert.equal(court.waitingPoint, null);
  assert(court.streetSidewalkAccessible);
  assert(reader.read(court.fence).getLength() > 0);
  assert(!model.traversable.covers(at(12, 25)));
  assert(model.traversable.intersection(reader.read(normal.surfaces.greenspace)).getArea() < 0.0001);
  assert.deepEqual(normal.validation.overlappingSurfaces, []);
  assert(model.traversable.covers(at(12, 47)));
  assert(!normal.buildings.some(building => building.entrances.some(door => door.plazaId === court.id)));
  const interior = reader.read(court.geometry);
  const sidewalk = reader.read(court.streetSidewalk);
  assert(interior.covers(at(23.99, 25)), 'the candidate reaches the building to millimeter precision');
  assert(interior.covers(at(0.01, 25)), 'the side away from the street has no setback');
  assert(sidewalk.covers(at(12, 47)));
  assert(!sidewalk.covers(at(23.99, 25)));
  assert(sidewalk.getEnvelopeInternal().getMinY() > 45.7);
  assert(interior.intersection(sidewalk).getArea() < 0.0001);
  assert(model.pedestrian.covers(sidewalk));
  const corners = court.geometry.coordinates[0];
  assert(corners.slice(1).every(([x, y], i) =>
    Math.abs(x - corners[i][0]) < 1e-7 || Math.abs(y - corners[i][1]) < 1e-7));
  assert(normal.plazaCandidates.every(candidate => candidate.blockIndex === 0), 'narrow building setbacks stay sidewalks');
  assert(!wide.plazaCandidates.find(({ id }) => id === court.id).streetSidewalkAccessible);
  assert.deepEqual(wide.surfaces, normal.surfaces);
});

test('landlocked buildings become fenced greenspace and retain their source footprint reference', () => {
  const city = {
    width: 160, height: 110, seed: 'entrances', blockInset: 0,
    roads: { major: [coords([0, 10], [160, 10])] },
    parks: { large: [], small: [] },
    blocks: [rect(0, 10, 160, 110)],
    buildings: [rect(8, 17, 48, 54), rect(60, 17, 80, 41), rect(91, 14, 101, 24),
      rect(116, 45, 122, 51), rect(114, 43, 124, 45), rect(114, 51, 124, 53),
      rect(114, 45, 116, 51), rect(122, 45, 124, 51)],
    water: { sea: [], river: [] },
  };
  const source = structuredClone(city);
  const model = derivePedestrianGeometry(city);
  const result = buildPedestrianSemantics(model);
  const [large, mixed, small] = result.buildings;
  assert.deepEqual(city, source);
  assert.deepEqual(result.buildings, buildPedestrianSemantics(derivePedestrianGeometry(city)).buildings);
  assert.equal(result.buildings.length, city.buildings.length - 1);
  assert.equal(result.removedBuildingCount, 1);
  assert.equal(large.use, 'residential');
  assert.equal(large.entrances.length, 2);
  assert(large.entrances.every(entrance => entrance.serves.join() === 'residential'));
  assert.equal(mixed.use, 'mixed-use');
  assert.equal(mixed.groundFloorUse, 'commercial');
  assert.equal(mixed.upperFloorUse, 'residential');
  assert.deepEqual(mixed.entrances.map(entrance => entrance.serves), [['commercial'], ['residential']]);
  assert.notDeepEqual(mixed.entrances[0].threshold, mixed.entrances[1].threshold);
  assert.equal(small.entrances.length, 1);
  assert(!result.buildings.some(building => building.sourceBuildingIndex === 3));
  const enclosed = result.plazaCandidates.find(space => space.sourceBuildingIndex === 3);
  assert.equal(enclosed.use, 'greenspace');
  assert.equal(enclosed.area, 36);
  assert(reader.read(enclosed.fence).getLength() > 0);
  const center = reader.read({ type: 'Point', coordinates: [119, 48] });
  assert(!reader.read(result.surfaces.building).covers(center));
  assert(reader.read(result.surfaces.greenspace).covers(center));
  assert(!model.traversable.covers(center));
  assert(result.buildings.some(building => building.entrances.some(entrance => entrance.access === 'plaza')));

  const at = coordinates => reader.read({ type: 'Point', coordinates });
  for (const building of result.buildings) {
    const facade = reader.read(building.geometry).getBoundary();
    for (const entrance of building.entrances) {
      assert(facade.distance(at(entrance.threshold)) < 1e-7);
      if (!entrance.robotAccessible) continue;
      assert(model.pedestrian.covers(at(entrance.deliveryPoint)));
      const component = result.connectivity.robotComponents.find(({ id }) => id === entrance.robotComponent);
      assert(reader.read(component.geometry).covers(at(entrance.deliveryPoint)));
    }
  }
  const wide = buildPedestrianSemantics(model, { width: 3, length: 3, margin: 0.2 });
  assert.deepEqual(wide.surfaces, result.surfaces);
  assert.deepEqual(wide.buildings[2].entrances[0].threshold, small.entrances[0].threshold);
  assert.equal(wide.buildings[2].entrances[0].deliveryPoint, null);
});

test('a public courtyard door needs a robot-clear connection back to the sidewalk', () => {
  const city = {
    width: 60, height: 80, seed: 'courtyard', blockInset: 0,
    roads: { major: [coords([0, 10], [60, 10])] },
    parks: { large: [], small: [] },
    blocks: [rect(0, 10, 60, 80)],
    buildings: [rect(0, 25, 29.6, 27), rect(30.4, 25, 60, 27), rect(20, 55, 30, 65)],
    water: { sea: [], river: [] },
  };
  const model = derivePedestrianGeometry(city);
  const standard = buildPedestrianSemantics(model).buildings[2];
  const compact = buildPedestrianSemantics(model, { width: 0.3, length: 0.3, margin: 0.05 }).buildings[2];
  assert.equal(standard.accessStatus, 'public-entrance');
  assert(standard.entrances.every(entrance => entrance.deliveryPoint === null));
  assert(compact.entrances.some(entrance => entrance.robotAccessible));
});

test('every road bridge gets paths on both sides with robot clearance on both banks', () => {
  const city = {
    width: 120, height: 120, seed: 'river',
    settings: { shrinkSpacing: 0 },
    roads: {
      main: [30, 54, 78].map(y => coords([0, y], [120, y])),
      riverbank: [49, 71].map(x => coords([x, 0], [x, 120])),
    },
    parks: { large: [], small: [] },
    blocks: [rect(0, 0, 55, 120), rect(65, 0, 120, 120)],
    buildings: [],
    water: { sea: [], river: rect(55, 0, 65, 120) },
  };
  for (const metricStreets of [false, true]) {
    const model = derivePedestrianGeometry(city, { metricStreets });
    const result = buildPedestrianSemantics(model);
    assert.deepEqual(result.validation.overlappingSurfaces, []);
    assert.equal(result.pedestrianBridges.length, 6);
    for (const road of [0, 1, 2]) {
      assert.deepEqual(result.pedestrianBridges.filter(bridge => bridge.roadIndex === road).map(bridge => bridge.side), [-1, 1]);
    }
    assert.equal(new Set(result.pedestrianBridges.map(bridge => bridge.robotComponent)).size, 1);
    for (const bridge of result.pedestrianBridges) {
      assert(bridge.robotAccessible);
      assert(bridge.centerline[0][0] < 55);
      assert(bridge.centerline.at(-1)[0] > 65);
      const component = result.connectivity.robotComponents.find(({ id }) => id === bridge.robotComponent);
      assert(reader.read(component.geometry).covers(reader.read({ type: 'LineString', coordinates: bridge.centerline })));
    }
    const bankCrossings = result.crossings.filter(crossing => crossing.kind === 'bridge-approach');
    assert.equal(bankCrossings.length, 12);
    assert(bankCrossings.every(crossing => crossing.requiresVehicleCheck && crossing.robotAccessible));
    assert(reader.read(result.bridgeDecks).getArea() > 0);
    assert.equal(result.areas.water, 1200);
    const wide = buildPedestrianSemantics(model, { width: 3, length: 1, margin: 0.15 });
    assert(wide.pedestrianBridges.every(bridge => bridge.connected && !bridge.robotAccessible));
  }

  // A road that stops in the river does not support a bridge.
  city.roads = { main: [coords([0, 20], [60, 20])] };
  const disconnected = buildPedestrianSemantics(derivePedestrianGeometry(city));
  assert.deepEqual(disconnected.pedestrianBridges, []);
});

test('a road bridge at a river mouth receives a deck on its seaward side', () => {
  const city = {
    width: 120, height: 100, seed: 'mouth', blockInset: 0,
    roads: { coastal: [coords([0, 63], [120, 63])], riverbank: [49, 71].map(x => coords([x, 0], [x, 63])) },
    parks: { large: [], small: [] }, buildings: [],
    blocks: [rect(0, 0, 55, 65), rect(65, 0, 120, 65)],
    water: { sea: rect(0, 65, 120, 100), river: rect(55, 0, 65, 65), coastline: coords([0, 65], [120, 65]) },
  };
  const result = buildPedestrianSemantics(derivePedestrianGeometry(city, { metricStreets: true }));
  const [inland, seaward] = result.pedestrianBridges;
  assert.equal(result.pedestrianBridges.length, 2);
  assert(inland.robotAccessible);
  const at = (x, y) => reader.read({ type: 'Point', coordinates: [x, y] });
  assert(reader.read(seaward.deck).covers(at(60, 67.6)));
  const allClear = result.connectivity.robotComponents.map(component => reader.read(component.geometry));
  assert(allClear.every(component => !component.covers(at(60, 85))));
  assert.deepEqual(result.validation.overlappingSurfaces, []);
});

test('the metric profile reserves sidewalk room and marks four and two lanes in meters', () => {
  const city = cityFixture();
  city.parks.large = [];
  city.blocks = [];
  city.roads = {
    main: [coords([0, 20], [100, 20])],
    major: [coords([0, 50], [100, 50])],
    minor: [coords([0, 80], [100, 80])],
  };
  city.buildings = [rect(30, 27, 53, 37)];
  const before = structuredClone(city);
  const metric = derivePedestrianGeometry(city, { metricStreets: true }).geometry;
  assert.deepEqual(city, before);
  assert.deepEqual([metric.roadWidths.minor, metric.roadWidths.major, metric.roadWidths.main], [6.1, 12.2, 14]);
  const across = y => reader.read({ type: 'LineString', coordinates: [[20, y - 12], [20, y + 12]] });
  for (const [kind, y] of [['minor', 80], ['major', 50], ['main', 20]]) {
    const road = reader.read(metric.metricRoads.byKind[kind]);
    assert(Math.abs(road.intersection(across(y)).getLength() - metric.roadWidths[kind]) < 1e-7);
  }
  const dividers = metric.metricRoads.markings.separators.coordinates;
  assert.deepEqual(dividers.map(coordinates => Math.round(coordinates[0][1] * 100) / 100).sort((a, b) => a - b),
    [16.05, 23.95, 46.95, 53.05]);
  assert.equal(metric.metricRoads.markings.center.coordinates.length, 4);
  const median = reader.read(metric.surfaces.median);
  assert.equal(median.intersection(reader.read(metric.metricRoads.byKind.major)).getArea(), 0);
  const building = reader.read(metric.surfaces.building);
  assert(building.getArea() > 0);
  assert(building.getEnvelopeInternal().getMinY() >= 20 + 7 + 2.25);
  const legacy = derivePedestrianGeometry(city).geometry;
  assert.equal(legacy.roadWidths.minor, 2);
  assert.equal(legacy.metricRoads, undefined);
});

test('metric parks render vehicle traces inside reserves as three-meter walkways', () => {
  const city = cityFixture();
  city.roads.major.push(coords([60, 82], [97, 82]));
  const result = derivePedestrianGeometry(city, { metricStreets: true }).geometry;
  const at = (x, y) => reader.read({ type: 'Point', coordinates: [x, y] });
  const road = reader.read(result.metricRoads.pavement);
  const paths = reader.read(result.surfaces.parkPath);
  assert(!road.covers(at(86, 82)));
  assert(paths.covers(at(86, 83.4)));
  assert(!paths.covers(at(86, 83.6)));
  assert(road.covers(at(50, 75)), 'a road running along the park boundary remains a street');
});

test('clipping can keep the lines in a mixed point and line intersection', () => {
  const bounds = polygon([[0, 0], [2, 0], [2, 2], [0, 2]]);
  const route = line([[-1, 0], [0, 0], [-1, 1], [2, 1]]);
  const mixed = intersection(route, bounds);
  assert.equal(mixed.getGeometryType(), 'GeometryCollection');
  const clip = polygon([[1, 0], [2, 0], [2, 2], [1, 2]]);
  assert.equal(lines(intersection(mixed, clip))[0].getLength(), 1);
  assert.equal(lines(subtract(mixed, clip))[0].getLength(), 1);
});

test('roomier streets change road spacing without scaling the world', () => {
  const settings = { width: 500, height: 500, minorSpacing: 20, minorTest: 15, majorSpacing: 100, majorTest: 30 };
  assert.deepEqual(streetGenerationSettings(settings, false), settings);
  assert.deepEqual(streetGenerationSettings(settings, true),
    { width: 500, height: 500, minorSpacing: 32, minorTest: 23, majorSpacing: 120, majorTest: 40 });
});

test('a four-lane avenue gets one ordinary crossing at a junction', () => {
  const rectShape = (l, t, r, b) => polygon([[l, t], [r, t], [r, b], [l, b]]);
  const roads = { main: [coords([0, 50], [100, 50])], minor: [coords([50, 0], [50, 100])] };
  const bounds = rectShape(0, 0, 100, 100);
  const pavement = union([rectShape(0, 43, 100, 57), rectShape(46.95, 0, 53.05, 100)]);
  const { crossings } = roadCrossings(roads, pavement, subtract(bounds, pavement), polygon([]), bounds, () => 14, kind => kind === 'main');
  const avenue = crossings.filter(crossing => crossing.kind === 'avenue');
  assert.equal(avenue.length, 1);
  assert.deepEqual(avenue[0].junction, [50, 50]);
  assert.equal(Math.abs(avenue[0].ends[0].curb[1] - avenue[0].ends[1].curb[1]), 14);
  const twoAvenues = { major: [coords([0, 50], [100, 50]), coords([50, 0], [50, 100])] };
  const wide = union([rectShape(0, 43.9, 100, 56.1), rectShape(43.9, 0, 56.1, 100)]);
  const all = roadCrossings(twoAvenues, wide, subtract(bounds, wide), polygon([]), bounds, () => 12.2, kind => kind === 'major');
  assert.equal(all.crossings.length, 4);
  assert(all.crossings.every(crossing => crossing.kind === 'avenue'));
});

test('two main avenues get a full-intersection scramble with four accessible corners', () => {
  const city = cityFixture();
  city.parks.large = [];
  city.buildings = [];
  city.roads = { main: [coords([0, 50], [100, 50]), coords([50, 0], [50, 100])] };
  // Narrow blocks keep this fixture focused on the streets and sidewalks.
  city.blocks = [rect(31, 31, 50, 50), rect(50, 31, 69, 50), rect(31, 50, 50, 69), rect(50, 50, 69, 69)];
  const result = buildPedestrianSemantics(derivePedestrianGeometry(city, { metricStreets: true }));
  assert.equal(result.crossings.length, 1);
  const [scramble] = result.crossings;
  assert.equal(scramble.kind, 'scramble');
  assert.equal(scramble.ends.length, 4);
  assert(scramble.robotAccessible);
  const crossing = reader.read(scramble.geometry);
  assert(crossing.covers(polygon([[43.1, 43.1], [56.9, 43.1], [56.9, 56.9], [43.1, 56.9]])));
  const clear = union(result.connectivity.robotComponents.map(component => reader.read(component.geometry)));
  for (const [a, b] of [[[44, 47], [56, 47]], [[47, 44], [47, 56]]]) {
    assert(clear.covers(line([a, b])));
  }
  const poles = result.streetFurniture.filter(item => item.kind === 'trafficLight');
  assert.equal(poles.length, 4);
  assert(poles.every(pole => {
    const crossing = result.crossings.find(c => c.id === pole.crosswalk?.id);
    const curb = crossing?.ends[pole.crosswalk.endIndex].curb;
    return curb && Math.hypot(pole.center[0] - curb[0], pole.center[1] - curb[1]) <= 2.45;
  }));
  assert(result.medianTrees.length > 0);
  const median = reader.read(result.surfaces.median);
  assert(median.getArea() > 0);
  assert(median.intersection(reader.read(result.surfaces.crossing)).getArea() < 1e-6);
});

test('a road end inside the receiving pavement gets corner poles at its T-junction', () => {
  const city = cityFixture();
  city.parks.large = [];
  city.buildings = [];
  city.roads = { minor: [coords([0, 50], [100, 50]), coords([50, 0], [50, 49.5])] };
  const result = buildPedestrianSemantics(derivePedestrianGeometry(city, { metricStreets: true }));
  assert.equal(result.trafficSignals.length, 1);
  assert.deepEqual(result.trafficSignals[0].junction, [50, 50]);
  const poles = result.streetFurniture.filter(item => item.kind === 'trafficLight');
  assert.equal(poles.length, 2);
  assert(poles.every(({ center: [x, y] }) => Math.hypot(Math.abs(x - 50) - 3.05, y - 46.95) <= 2.75));
});

test('metric signal arms span incoming lane groups and multi-leg junctions propose lane-specific turns', () => {
  const city = cityFixture();
  city.parks.large = [];
  city.buildings = [];
  city.roads = { main: [coords([0, 50], [100, 50])], major: [coords([50, 0], [50, 100])] };
  city.blocks = [rect(31, 31, 50, 50), rect(50, 31, 69, 50), rect(31, 50, 50, 69), rect(50, 50, 69, 69)];
  const semantics = () => buildPedestrianSemantics(derivePedestrianGeometry(city, { metricStreets: true }));
  const ordinary = semantics();
  assert.equal(ordinary.crossings.length, 4);
  assert(ordinary.crossings.every(crossing => crossing.robotAccessible));
  const [junction] = ordinary.intersectionTraffic;
  const poleIds = ordinary.streetFurniture.filter(item => item.kind === 'trafficLight').map(item => item.id);
  assert.equal(junction.approaches.length, 4);
  assert.deepEqual(junction.signals.map(signal => signal.poleId), poleIds);
  assert.equal(new Set(junction.signals.map(signal => signal.approachId)).size, 4);
  for (const { arm: [[x, y], [endX, endY]], mountDirection: [dx, dy], approachId, heads } of junction.signals) {
    assert(Math.abs((endX - x) * dx + (endY - y) * dy) < 1e-8);
    const approach = junction.approaches.find(item => item.id === approachId);
    assert.deepEqual(heads.flatMap(head => head.laneIds), approach.incoming.map(lane => lane.id));
    assert(heads.every(head => head.facing[0] * approach.outward[0] + head.facing[1] * approach.outward[1] > 0.99));
  }

  city.roads.minor = [coords([50, 50], [90, 88])];
  const [complex] = semantics().intersectionTraffic;
  assert.equal(complex.approaches.length, 5);
  assert.deepEqual(new Set(complex.movements.map(move => move.turn)), new Set(['left', 'through', 'right']));
  for (const move of complex.movements) {
    const from = complex.approaches.find(item => item.incoming.some(lane => lane.id === move.fromLaneId));
    const to = complex.approaches.find(item => item.outgoing.some(lane => lane.id === move.toLaneId));
    assert(from && to && from !== to);
    if (move.turn === 'left') assert.equal(move.fromLaneId, from.incoming[0].id);
    if (move.turn === 'right') assert.equal(move.fromLaneId, from.incoming.at(-1).id);
  }
  assert.deepEqual(complex, semantics().intersectionTraffic[0]);
});

test('paired neighborhood one-ways retain two-way connectors and directional lane access', () => {
  const city = {
    width: 150, height: 150, seed: 'neighborhood', blockInset: 0,
    roads: {
      major: [20, 130].map(x => coords([x, 0], [x, 150])),
      minor: [coords([0, 50], [150, 50]), coords([0, 90], [150, 90]), coords([20, 115], [70, 115])],
    },
    blocks: [], buildings: [], parks: { large: [], small: [] }, water: { sea: [], river: [] },
  };
  const result = buildPedestrianSemantics(derivePedestrianGeometry(city, { metricStreets: true }));
  const routes = result.metricRoads.oneWayRoutes;
  assert.equal(routes.length, 2);
  assert.equal(result.roadWidths.oneway, 3.4);
  assert.equal(result.roadWidths.minor, 6.1);
  const east = routes.map(({ coordinates }) => coordinates.at(-1)[0] > coordinates[0][0]);
  assert.notEqual(east[0], east[1]);
  assert(routes.every(({ coordinates }) => Math.abs(coordinates.at(-1)[0] - coordinates[0][0]) === 110));
  assert(result.metricRoads.markings.oneWayArrows.coordinates.length > 0);
  const approaches = result.intersectionTraffic.flatMap(junction => junction.approaches).filter(a => a.kind === 'oneway');
  assert.equal(approaches.length, 4);
  assert.equal(approaches.filter(a => a.incoming.length === 1 && !a.outgoing.length).length, 2);
  assert.equal(approaches.filter(a => !a.incoming.length && a.outgoing.length === 1).length, 2);
  const local = reader.read(result.metricRoads.byKind.minor);
  assert(local.covers(reader.read({ type: 'Point', coordinates: [60, 115] })));
});

test('metric furniture groups benches, racks and companions in broad sidewalk pockets', () => {
  const curb = line([[0, 0], [180, 0]]);
  const sidewalks = polygon([[0, 0], [180, 0], [180, 9], [0, 9]]);
  const input = {
    seed: 'cluster-pockets', sidewalks, curbs: [curb], junctions: [], widthAt: () => 6.1,
    crossings: [], buildings: [{ use: 'mixed-use', doors: [{ threshold: [90, 9], outward: [0, -1] }] }],
    entrances: [], bridges: [],
  };
  const { items } = placeStreetFurniture(input);
  const clusters = items.filter(item => item.clusterId);
  assert(clusters.some(item => item.kind === 'bench' || item.kind === 'bikeRack'));
  assert(new Set(clusters.map(item => item.kind)).size > 1);
  for (const item of items) {
    assert(sidewalks.covers(item.shape) && sidewalks.covers(item.bypass));
    assert(items.every(other => item === other || !item.shape.intersects(other.bypass)));
  }
  assert.deepEqual(writeFurniture(items), writeFurniture(placeStreetFurniture(input).items));
});

test('expanded street compositions reserve consistent metric widths and directional turn pockets', () => {
  const bounds = polygon([[0, 0], [250, 0], [250, 250], [0, 250]]);
  const empty = polygon([]);
  const streets = {
    main: [50, 150, 210].map(y => line([[0, y], [250, y]])),
    major: [50, 130, 200].map(x => line([[x, 0], [x, 250]])),
    minor: [90, 180].map(y => line([[0, y], [250, y]])),
    oneway: [line([[0, 115], [250, 115]])],
  };
  const configuration = seed => planExpandedStreets(streets, bounds, empty, seed,
    { localParking: 1, avenueParking: 1, turningFrequency: 1 });
  const plans = Array.from({ length: 4 }, (_, i) => configuration('composition-' + i));
  const strategies = new Set(plans.flatMap(plan => plan.profiles.flatMap(profile => profile.pockets.map(pocket => pocket.strategy))));
  assert.deepEqual(strategies, new Set(['convert-travel', 'median-pocket', 'parking-pocket']));
  for (const plan of plans) {
    for (const profile of plan.profiles) {
      assert.equal(profile.lanes.filter(lane => lane.type === 'parking').length, 2);
      for (const section of profile.sections) {
        assert(Math.abs(section.lanes.reduce((sum, lane) => sum + lane.width, 0) - profile.width) < 1e-7);
        assert(section.lanes.filter(lane => lane.type === 'travel').every(lane => lane.width >= laneDimensions.travel - 1e-7));
        assert(section.lanes.filter(lane => lane.type === 'turn').every(lane => lane.width >= laneDimensions.turn - 1e-7 && lane.permittedTurns.length === 1));
      }
    }
  }
  const disabled = planExpandedStreets(streets, bounds, empty, 'composition-0',
    { localParking: 0, avenueParking: 0, turningFrequency: 0 });
  assert(disabled.profiles.every(profile => !profile.pockets.length && profile.lanes.every(lane => lane.type !== 'parking')));
});

test('expanded parking spaces avoid crosswalks and turn lanes with actual carriageway widths', () => {
  const city = {
    width: 180, height: 180, seed: 'expanded-grid', blockInset: 0,
    roads: { main: [coords([0, 90], [180, 90])], major: [coords([90, 0], [90, 180])] },
    blocks: [rect(0, 0, 90, 90), rect(90, 0, 180, 90), rect(0, 90, 90, 180), rect(90, 90, 180, 180)],
    buildings: [], parks: { large: [], small: [] }, water: { sea: [], river: [] },
  };
  const options = { expandedSettings: { localParking: 1, avenueParking: 1, turningFrequency: 1 } };
  const model = derivePedestrianGeometry(city, options);
  const result = buildPedestrianSemantics(model);
  const layout = result.metricRoads;
  const crossing = reader.read(result.surfaces.crossing);
  const turn = union(layout.lanes.filter(lane => lane.type === 'turn').map(lane => reader.read(lane.geometry)));
  const parking = union(layout.lanes.filter(lane => lane.type === 'parking').map(lane => reader.read(lane.geometry)));
  assert(intersection(parking, crossing).getArea() < 1e-7 && intersection(parking, turn).getArea() < 1e-7);
  const laneIds = new Set(layout.lanes.map(lane => lane.id));
  assert(result.intersectionTraffic.flatMap(junction => junction.approaches)
    .flatMap(approach => [...approach.incoming, ...approach.outgoing]).every(lane => laneIds.has(lane.laneId)));
  assert(layout.stalls.length > 4);
  const road = reader.read(layout.pavement);
  for (const stall of layout.stalls) {
    const shape = reader.read(stall.geometry);
    assert.equal(stall.width, 2.44);
    assert.equal(stall.length, 6);
    assert(Math.abs(shape.getArea() - 2.44 * 6) < 1e-6);
    assert(intersection(shape, crossing).getArea() < 1e-7 && intersection(shape, turn).getArea() < 1e-7);
    assert(subtract(shape, road).getArea() < 0.001);
    assert(intersection(shape, model.traversable).getArea() < 1e-7);
  }
  const main = layout.configurations.find(config => config.kind === 'main');
  const crossSection = line([[30, 64], [30, 116]]);
  assert(Math.abs(intersection(road, crossSection).getLength() - main.width) < 1e-7);
  assert.deepEqual(result.validation.overlappingSurfaces, []);
  assert.deepEqual(layout, derivePedestrianGeometry(city, options).geometry.metricRoads);
  assert.equal(derivePedestrianGeometry(city, { metricStreets: true }).geometry.metricRoads.configurations, undefined);
});

test('street spacing rerun uses the retained terrain and matches fresh subdivision', async () => {
  const settings = streetGenerationSettings({ ...defaults, width: 350, height: 350 }, true);
  const session = await createMapCheckpoints('42', settings);
  const terrain = structuredClone(session.terrain);
  const before = await session.streets();
  const changed = { minorSpacing: 38 };
  const rerun = await session.streets(changed);
  assert.deepEqual(session.terrain, terrain);
  assert.notDeepEqual(rerun.roads.minor, before.roads.minor);
  const buildings = await session.buildings();
  const fresh = await createMapCheckpoints('42', { ...settings, ...changed });
  assert.deepEqual(rerun, await fresh.streets());
  assert.deepEqual(buildings, await fresh.buildings());
});

test('replacing footprints starts from streets and keeps the prior entrance preview', () => {
  const city = cityFixture();
  const streets = createPedestrianStages({ ...city, buildings: [] });
  const original = streets.buildings(city);
  const before = structuredClone(original.preview());
  const vacant = { ...city, buildings: [] };
  const replacement = streets.buildings(vacant);
  assert.ok(before.buildings.length);
  assert.deepEqual(replacement.preview().buildings, []);
  assert.deepEqual(original.preview(), before);
  assert.deepEqual(buildPedestrianSemantics(replacement.ground().furniture()),
    buildPedestrianSemantics(derivePedestrianGeometry(vacant)));
});

test('ground replays preserve entrance plans and isolate parking and surface previews', () => {
  const buildings = createPedestrianStages(cityFixture(), { metricStreets: true }).buildings();
  const plans = structuredClone(buildings.preview());
  const first = buildings.ground();
  const before = structuredClone(first.preview());
  const second = buildings.ground();
  assert.deepEqual(second.preview(), before);
  assert.deepEqual(buildings.preview(), plans);
  assert.notEqual(first.preview().surfaces, second.preview().surfaces);
});

test('furniture progress and clearance reruns leave the unfurnished preview intact', () => {
  const city = cityFixture();
  const options = { metricStreets: true };
  const ground = createPedestrianStages(city, options).buildings().ground();
  const before = structuredClone(ground.preview());
  const messages = [];
  const model = ground.furniture(update => messages.push(update.message));
  assert.ok(messages.length);
  assert.ok(model.geometry.streetFurniture.length);
  const robot = { width: 0.85, length: 0.85, margin: 0.15 };
  buildPedestrianSemantics(model);
  assert.deepEqual(buildPedestrianSemantics(model, robot),
    buildPedestrianSemantics(derivePedestrianGeometry(city, options), robot));
  assert.deepEqual(ground.preview(), before);
});

test('semantic checkpoints reuse streets and replay furniture and clearance exactly', () => {
  const city = cityFixture();
  const options = { expandedSettings: { localParking: 0.4, avenueParking: 0.25, turningFrequency: 0.7 } };
  const streets = createPedestrianStages({ ...city, buildings: [] }, options);
  const preview = streets.preview();
  assert(preview.layout.configurations.length > 0);
  const buildings = streets.buildings(city);
  assert(buildings.preview().buildings.length > 0);
  const ground = buildings.ground();
  const groundPreview = ground.preview();
  assert.equal(groundPreview.connectivity, undefined);
  assert.deepEqual(groundPreview.streetFurniture, []);
  const furniture = ground.furniture();
  assert(furniture.geometry.streetFurniture.length > 0);
  assert.deepEqual(furniture.geometry.metricRoads.pavement, preview.layout.pavement);
  const semantics = buildPedestrianSemantics(furniture);
  assert.deepEqual(semantics, buildPedestrianSemantics(derivePedestrianGeometry(city, options)));
  assert.deepEqual(buildPedestrianSemantics(ground.furniture()), semantics);
  assert.deepEqual(buildPedestrianSemantics(buildings.ground().furniture()), semantics);
  const wider = buildPedestrianSemantics(furniture, { width: 0.85, length: 0.85, margin: 0.15 });
  assert.deepEqual(wider.streetFurniture, semantics.streetFurniture);
  assert(wider.connectivity.robotCenterArea <= semantics.connectivity.robotCenterArea);
});

test('street checkpoints can switch off parking at a real generated road junction', async () => {
  const city = await generateMap('99', streetGenerationSettings({ ...defaults, width: 500, height: 500 }, true));
  const street = createPedestrianStages(city, {
    expandedSettings: { localParking: 0, avenueParking: 0 },
  }).preview();
  assert(street.layout.configurations.length > 0);
  assert.equal(street.layout.stalls.length, 0);
  assert(street.layout.configurations.every(config => config.lanes.every(lane => lane.type !== 'parking')));
});

test('a regular vacant lot gets a two-lane driveway and a sidewalk conflict zone', () => {
  const city = {
    width: 100, height: 100, seed: 'parking', blockInset: 0,
    roads: { minor: [coords([0, 30], [100, 30])] },
    parks: { large: [], small: [] },
    water: { sea: [], river: [] },
    buildings: [],
    blocks: [rect(6, 30, 28, 57), coords([45, 30], [66, 30], [56, 60])],
  };
  const model = derivePedestrianGeometry(city, { metricStreets: true });
  const result = buildPedestrianSemantics(model);
  assert.equal(result.parkingLots.length, 1);
  assert.equal(result.vacantLots.length, 1);
  const lot = result.parkingLots[0];
  assert.equal(lot.driveway.width, 6.1);
  assert.equal(lot.driveway.lanesPerDirection, 1);
  assert(lot.stalls.length >= 2);
  assert.equal(result.drivewayCrossings[0].requiresVehicleCheck, true);
  assert.equal(result.drivewayCrossings[0].robotAccessible, true);
  const driving = reader.read(result.surfaces.parkingLot);
  const walking = reader.read(result.surfaces.drivewayCrossing);
  assert(driving.intersection(model.traversable).getArea() < 1e-6);
  assert(Math.abs(walking.getArea() - walking.intersection(model.traversable).getArea()) < 1e-6);
  assert.deepEqual(result.validation.overlappingSurfaces, []);
});

test('signals require physical sidewalk poles and use distinct intersection corners', () => {
  const bounds = polygon([[0, 0], [80, 0], [80, 80], [0, 80]]);
  const roads = { minor: [coords([0, 40], [80, 40]), coords([25, 0], [25, 40]), coords([55, 0], [55, 80])] };
  const empty = polygon([]);
  const { crossings, roadJunctions } = roadCrossings(roads, bounds, empty, empty, bounds);
  const { items, trafficSignals } = placeStreetFurniture({
    seed: 'signals', sidewalks: empty, curbs: [], junctions: roadJunctions,
    crossings, buildings: [], entrances: [], bridges: [],
  });
  assert.deepEqual(crossings, []);
  assert.deepEqual(items, []);
  assert.deepEqual(trafficSignals, []);
  const cornerRings = [
    [[42, 27], [53, 27], [53, 38], [42, 38]],
    [[57, 27], [68, 27], [68, 38], [57, 38]],
    [[42, 42], [53, 42], [53, 53], [42, 53]],
    [[57, 42], [68, 42], [68, 53], [57, 53]],
  ];
  const sidewalks = union(cornerRings.map(ring => polygon(ring)));
  const cornerCurbs = [[cornerRings[0][2], cornerRings[0][3]], [cornerRings[1][2], cornerRings[1][3]],
    [cornerRings[2][0], cornerRings[2][1]], [cornerRings[3][0], cornerRings[3][1]]].map(line);
  const junction = roadJunctions.find(({ at }) => at[0] === 55);
  const placed = placeStreetFurniture({
    seed: 'signals', sidewalks, curbs: cornerCurbs, junctions: [junction],
    crossings, buildings: [], entrances: [], bridges: [],
  });
  const poles = placed.items.filter(item => item.kind === 'trafficLight');
  assert.equal(poles.length, 4);
  assert.equal(new Set(poles.map(pole => pole.corner)).size, 4);
  assert.deepEqual(placed.trafficSignals[0].poleIds, poles.map(pole => pole.id));
  assert(poles.every(pole => pole.width === 0.30 && sidewalks.covers(pole.shape) && sidewalks.covers(pole.bypass)));
});

test('street furniture is seeded, metric, and leaves room for approaches and through travel', () => {
  const area = (l, t, r, b) => polygon([[l, t], [r, t], [r, b], [l, b]]);
  const junction = [100, 0];
  const crossings = [96, 104].map((x, id) => ({
    id, junction, strip: area(x - 1.3, -3, x + 1.3, 3.15), ends: [{ kind: 'pedestrian', curb: [x, 2], probe: [x, 3.15] }],
  }));
  const parkGate = area(220, 2.1, 222, 5);
  const bridgeDeck = area(237, 0, 239, 4);
  const sidewalks = area(0, 2, 260, 9);
  const input = {
    seed: 'fixtures', sidewalks, crossings,
    junctions: [junction, [180, 0]].map(at => ({ at, approaches: [[1, 0], [-1, 0], [0, 1]] })),
    curbs: [line([[0, 2], [260, 2]])],
    buildings: [{ use: 'mixed-use', doors: [{ threshold: [30, 9], outward: [0, -1] }] }],
    entrances: [{ transition: parkGate }], bridges: [{ shape: bridgeDeck }],
  };
  const { items: furniture, trafficSignals } = placeStreetFurniture(input);
  assert.deepEqual(writeFurniture(furniture), writeFurniture(placeStreetFurniture(input).items));
  assert.notDeepEqual(writeFurniture(furniture), writeFurniture(placeStreetFurniture({ ...input, seed: 'different' }).items));
  assert.deepEqual(trafficSignals.map(signal => signal.junction), [junction, [180, 0]]);
  const withoutSpace = placeStreetFurniture({ ...input, curbs: [] });
  assert.deepEqual(withoutSpace.items, []);
  assert.deepEqual(withoutSpace.trafficSignals, []);
  const signalPoles = furniture.filter(item => item.kind === 'trafficLight' && item.junction === junction);
  assert.equal(signalPoles.length, 2);
  for (const pole of signalPoles) {
    const [curbX, curbY] = crossings[pole.crosswalk.id].ends[pole.crosswalk.endIndex].curb;
    assert(Math.abs(pole.center[0] - junction[0]) < Math.abs(curbX - junction[0]));
    assert(Math.hypot(pole.center[0] - curbX, pole.center[1] - curbY) <= 2.45);
  }
  assert(furniture.some(item => item.placement === 'wide-sidewalk'));
  const tree = furniture.find(item => item.kind === 'tree');
  const bench = furniture.find(item => item.kind === 'bench');
  assert(tree.canopyDiameter >= 3.4 && tree.shape.getArea() > 0.99 && tree.shape.getArea() < 1.01);
  assert(Math.abs(bench.shape.getArea() - 1.8 * 0.55) < 1e-7);
  const doorApproach = angularBuffer(line([[30, 9], [30, 5.8]]), 0.85);
  const protectedAreas = [...crossings.map(crossing => crossing.strip), doorApproach, parkGate, bridgeDeck];
  for (const item of furniture) {
    assert(sidewalks.covers(item.shape));
    assert(sidewalks.covers(item.bypass));
    const bypassLength = item.kind === 'trafficLight' ? 1.5 : item.length + 2;
    assert(Math.abs(item.bypass.getArea() / bypassLength - 1.5) < 1e-7);
    assert(protectedAreas.every(shape => !shape.intersects(item.shape)));
    assert(furniture.every(other => other === item || !other.shape.intersects(item.bypass)));
    if (item.curbLane) {
      assert(sidewalks.covers(item.curbLane));
      assert(Math.abs(item.curbLane.getArea() / (item.length + 2) - 1.5) < 1e-7);
      assert(furniture.every(other => other === item || !other.shape.intersects(item.curbLane)));
    }
  }
});

test('building-less lots are fenced or converted to parks and retain public sidewalks', () => {
  const city = {
    width: 190, height: 100, seed: 'lots',
    blockInset: 0,
    roads: { minor: [coords([0, 36], [190, 36])] },
    parks: { large: [], small: [] },
    blocks: Array.from({ length: 6 }, (_, i) => rect(2 + i * 22, 20, 20 + i * 22, 36))
      .concat([rect(10, 45, 56, 76), rect(145, 20, 168, 36)]),
    buildings: [rect(150, 25, 160, 30)],
    water: { sea: [], river: [] },
  };
  const model = derivePedestrianGeometry(city);
  const result = buildPedestrianSemantics(model);
  const vacant = result.vacantLots.filter(lot => lot.use === 'vacant');
  const [park] = result.vacantLots.filter(lot => lot.use === 'park');
  assert.deepEqual(vacant.map(lot => lot.blockIndex), [0, 1, 2, 3, 4, 5]);
  assert.equal(result.vacantLots.length, 7);
  assert.equal(park.blockIndex, 6);
  assert(!result.vacantLots.some(lot => lot.blockIndex === 7), 'built blocks retain their original use');
  assert.equal(result.areas.building, 50);
  for (const lot of vacant) {
    const interior = reader.read(lot.fencedInterior);
    assert(!model.traversable.covers(interior.getInteriorPoint()));
    const edge = reader.read(lot.fence);
    assert(edge.distance(reader.read(result.surfaces.road)) > 2);
    const x = interior.getInteriorPoint().getX();
    assert(model.pedestrian.covers(reader.read({ type: 'Point', coordinates: [x, 34] })));
  }
  assert(reader.read(park.park).getArea() > 750);
  assert(result.areas.parkPath > 0);
  assert.deepEqual(result.validation.overlappingSurfaces, []);
});

test('coastal sidewalks follow the road on dry land and leave the shoreline blocked', () => {
  const city = {
    width: 100, height: 100, seed: 'coast',
    blockInset: 0,
    roads: { coastal: [coords([0, 40], [100, 40])] },
    parks: { large: [], small: [] },
    blocks: [rect(0, 40, 100, 100)],
    buildings: [rect(20, 60, 30, 70)],
    water: { sea: rect(0, 0, 100, 40), river: [], coastline: coords([0, 40], [50, 48], [100, 40]) },
  };
  const model = derivePedestrianGeometry(city);
  const result = buildPedestrianSemantics(model);
  const sidewalk = reader.read(result.surfaces.coastalSidewalk);
  const at = (x, y) => reader.read({ type: 'Point', coordinates: [x, y] });
  assert(sidewalk.covers(at(50, 44)));
  assert.equal(sidewalk.intersection(reader.read(result.surfaces.water)).getArea(), 0);
  assert(!model.traversable.covers(at(50, 40)), 'the actual shore stays blocked');
  assert(model.traversable.covers(at(50, 48)), 'the inland parcel stays clear behind the coastal roadway');
  assert(!model.traversable.covers(at(50, 39)));
  assert.deepEqual(result.validation.overlappingSurfaces, []);
});

test('a large park spanning a river retains the original water and park traces on each bank', () => {
  const city = {
    width: 120, height: 100, seed: 'river park',
    blockInset: 0,
    roads: { minor: [coords([15, 50], [105, 50])] },
    parks: { large: [rect(12, 12, 108, 88)], small: [] },
    blocks: [],
    buildings: [],
    water: { sea: [], river: rect(54, 0, 66, 100) },
  };
  const result = buildPedestrianSemantics(derivePedestrianGeometry(city));
  assert.deepEqual(result.pedestrianBridges, []);
  assert.equal(result.areas.water, 1200);
  assert.equal(result.parkPathCenterlines.length, 2);
  assert(result.parkPathCenterlines.every(trace => trace.coordinates.every(([, y]) => y === 50)));
  assert.equal(result.connectivity.robotComponents.length, 2);
});

test('ocean and river frontage stays untouched while an inland lot can still be fenced', () => {
  const city = {
    width: 110, height: 100, seed: 'waterfront', blockInset: 0, roads: {},
    parks: { large: [], small: [rect(38, 20, 65, 46)] },
    blocks: [rect(5, 20, 35, 55), rect(65, 57, 85, 95), rect(5, 57, 22, 75)],
    buildings: [],
    water: { sea: rect(0, 0, 110, 20), river: rect(85, 20, 95, 100),
      coastline: coords([0, 20], [110, 20]) },
  };
  const model = derivePedestrianGeometry(city);
  const result = buildPedestrianSemantics(model);
  const ground = reader.read(result.surfaces.waterfront);
  for (const coordinates of [[20, 35], [77, 73], [49, 30]]) {
    const sample = reader.read({ type: 'Point', coordinates });
    assert(ground.covers(sample));
    assert(!model.traversable.covers(sample));
  }
  assert.equal(result.parkRegions.length, 0);
  assert.deepEqual(result.vacantLots.map(lot => lot.blockIndex), [2]);
  assert.equal(result.vacantLots[0].use, 'vacant');
  assert.deepEqual(result.validation.overlappingSurfaces, []);
});

test('small parks get seeded narrow trails with occasional dead ends and branches', () => {
  const city = {
    width: 100, height: 100, seed: 'small park', blockInset: 0, roads: {},
    parks: { large: [], small: [rect(20, 22, 76, 75)] },
    blocks: [rect(0, 0, 100, 100)], buildings: [rect(3, 3, 10, 10)],
    water: { sea: [], river: [] },
  };
  let deadEnds = 0, branched = 0, doubled = 0;
  for (let seed = 0; seed < 16; seed++) {
    const result = buildPedestrianSemantics(derivePedestrianGeometry({ ...city, seed: String(seed) }));
    const trunks = result.smallParkPaths.filter(path => path.kind === 'through');
    const branches = result.smallParkPaths.filter(path => path.kind === 'branch');
    assert(trunks.length >= 1 && trunks.length <= 2);
    assert(branches.length <= 2);
    assert(result.smallParkPaths.every(path =>
      path.width === 2.1 && path.width < result.parkPathWidth && path.width - result.robot.requiredClearanceMeters > 0.85));
    assert(reader.read(result.smallParkSurface).getArea() > 0);
    const bounds = reader.read(result.parkRegions[0].geometry).getEnvelopeInternal();
    const assertGateAngle = ([x, y], [nextX, nextY]) => {
      const dx = Math.abs(nextX - x), dy = Math.abs(nextY - y);
      const toVertical = Math.min(Math.abs(x - bounds.getMinX()), Math.abs(x - bounds.getMaxX()));
      const toHorizontal = Math.min(Math.abs(y - bounds.getMinY()), Math.abs(y - bounds.getMaxY()));
      if (Math.min(toVertical, toHorizontal) > 0.03) return;
      const normalDistance = toVertical < toHorizontal ? dx : dy;
      assert(normalDistance / Math.hypot(dx, dy) >= Math.cos(25 * Math.PI / 180) - 0.001);
    };
    for (const { centerline: { coordinates } } of result.smallParkPaths) {
      assertGateAngle(coordinates[0], coordinates[1]);
      assertGateAngle(coordinates.at(-1), coordinates.at(-2));
    }
    for (const { centerline: [start, end] } of result.parkEntrances) assertGateAngle(start, end);
    const perimeter = reader.read(result.surfaces.parkSidewalk);
    const fence = reader.read(result.parkFences);
    const gate = result.parkEntrances.find(entrance => entrance.robotAccessible);
    assert(gate && perimeter.covers(reader.read({ type: 'Point', coordinates: gate.sidewalkProbe })));
    assert(fence.getLength() > 140);
    assert(!fence.intersects(reader.read({ type: 'LineString', coordinates: gate.centerline })));
    const [a, b, c] = trunks[0].centerline.coordinates;
    assert(Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 0.0001);
    deadEnds += trunks.filter(path => path.edgeConnections < 2).length;
    branched += branches.length > 0 ? 1 : 0;
    doubled += trunks.length === 2 ? 1 : 0;
  }
  assert(deadEnds > 0 && deadEnds < 8);
  assert(branched > 0 && branched < 16);
  assert(doubled > 0 && doubled < 16);
  const paths = () => buildPedestrianSemantics(derivePedestrianGeometry(city)).smallParkPaths;
  assert.deepEqual(paths(), paths());
});

test('expanded narrow mini-parks become parking where a driveway and stalls fit', () => {
  const city = {
    width: 160, height: 120, seed: 'narrow parks', blockInset: 0,
    roads: { minor: [coords([0, 30], [160, 30])] },
    parks: { large: [], small: [rect(6, 30, 42, 51), rect(105, 30, 145, 72)] },
    water: { sea: [], river: [] }, buildings: [],
    blocks: [rect(6, 30, 42, 51), rect(45, 30, 102, 51), rect(105, 30, 145, 72)],
  };
  const model = derivePedestrianGeometry(city, { expandedSettings: { localParking: 0, avenueParking: 0 } });
  const result = buildPedestrianSemantics(model);
  assert.equal(result.parkingLots.length, 2);
  assert(result.parkingLots.every(site => site.convertedMiniPark));
  assert.equal(result.parkRegions.length, 1);
  assert(result.parkRegions[0].hasPaths);
  for (const site of result.parkingLots) {
    assert(site.stalls.length >= 2);
    assert(intersection(reader.read(site.geometry), model.traversable).getArea() < 0.0001);
  }
  assert(result.drivewayCrossings.every(crossing => crossing.robotAccessible));
  assert.deepEqual(result.validation.overlappingSurfaces, []);
});

test('expanded river sidewalks meet bridge decks and leave the remaining banks inaccessible', () => {
  const city = {
    width: 120, height: 100, seed: 'river sidewalk', blockInset: 0,
    roads: {
      major: [coords([0, 50], [120, 50])],
      riverbank: [40, 80].map(x => coords([x, 0], [x, 100])),
    },
    parks: { large: [], small: [] }, buildings: [],
    blocks: [rect(0, 0, 40, 100), rect(40, 0, 54, 100),
      rect(66, 0, 80, 100), rect(80, 0, 120, 100)],
    water: { sea: [], river: rect(54, 0, 66, 100) },
  };
  const model = derivePedestrianGeometry(city, { expandedSettings: { localParking: 0, avenueParking: 0 } });
  const result = buildPedestrianSemantics(model);
  const sidewalk = reader.read(result.surfaces.coastalSidewalk);
  const visual = reader.read(result.watersideWalkways);
  const at = (x, y) => reader.read({ type: 'Point', coordinates: [x, y] });
  assert(sidewalk.covers(at(48, 20)) && sidewalk.covers(at(72, 20)));
  assert(!model.traversable.covers(at(52, 20)) && !model.traversable.covers(at(68, 20)));
  assert(!model.traversable.covers(at(60, 20)));
  assert.equal(result.pedestrianBridges.length, 2);
  assert(result.pedestrianBridges.every(bridge => bridge.robotAccessible));
  for (const bridge of result.pedestrianBridges) {
    const deck = reader.read(bridge.deck);
    assert(intersection(visual, deck).getArea() >= deck.getArea() - 0.001);
    assert(intersection(visual, subtract(reader.read(bridge.geometry), reader.read(result.surfaces.water))).getArea() > 2);
  }
  assert.deepEqual(result.validation.overlappingSurfaces, []);
  assert(result.streetFurniture.some(item => item.center[0] > 46.8 && item.center[0] < 50));
});

test('parking frontage increases trees while preserving their metric footprint and clear passage', () => {
  const area = (l, t, r, b) => polygon([[l, t], [r, t], [r, b], [l, b]]);
  const ground = area(0, 0, 200, 5);
  const input = {
    seed: 'parking trees', sidewalks: ground, curbs: [line([[0, 0], [200, 0]])],
    junctions: [], widthAt: () => 6.1, crossings: [], buildings: [], entrances: [], bridges: [],
  };
  const original = placeStreetFurniture(input).items.filter(item => item.kind === 'tree');
  const planted = placeStreetFurniture({ ...input, parkingFrontage: area(0, -2.44, 200, 0) }).items;
  const trees = planted.filter(item => item.kind === 'tree');
  assert(trees.length > original.length);
  assert(trees.every(tree => tree.length === 1 && tree.width === 1 && ground.covers(tree.bypass)));
  assert(trees.every(tree => planted.every(item => item === tree || !item.shape.intersects(tree.bypass))));
});

test('plaza furniture respects facade and street roles, metric footprints, and connected door approaches', () => {
  const box = (l, t, r, b) => polygon([[l, t], [r, t], [r, b], [l, b]]);
  const dimensions = [[0, 18, 8.6], [25, 44, 13], [52, 82, 20]];
  const plazas = dimensions.map(([left, right, bottom], i) => ({
    id: i + 1, use: 'plaza', shape: box(left, 3, right, bottom), streetSidewalk: box(left, 0, right, 3),
  }));
  plazas.push({ id: 4, use: 'greenspace', shape: box(90, 3, 110, 20), streetSidewalk: box(90, 0, 110, 3) });
  const buildings = dimensions.map(([left, right, bottom], i) => ({
    shape: box(left, bottom, right, bottom + 8), use: i === 0 ? 'residential' : 'mixed-use',
    doors: [{ threshold: [(left + right) / 2, bottom], outward: [0, -1] }],
  }));
  const streetBin = { kind: 'trashBin', center: [34, 1.5], shape: box(33.74, 1.24, 34.26, 1.76) };
  const input = {
    seed: 'plaza demo 1', plazas, plazaSurface: union(plazas.map(plaza => plaza.shape)),
    pedestrian: union(plazas.flatMap(plaza => [plaza.shape, plaza.streetSidewalk])),
    buildings, curbs: dimensions.map(([left, right]) => line([[left, 0], [right, 0]])),
    streetFurniture: [streetBin],
  };
  const { items, stats } = placePlazaFurniture(input);
  assert.deepEqual(writeFurniture(items), writeFurniture(placePlazaFurniture(input).items));
  assert.notDeepEqual(writeFurniture(items), writeFurniture(placePlazaFurniture({ ...input, seed: 'another' }).items));
  assert.deepEqual(stats.map(s => s.profile), ['neighborhood', 'mixed', 'public']);
  assert(stats.every(s => s.coverage >= 0.05 && s.coverage <= 0.15));
  assert(items.every(item => item.context === 'plaza' && item.plazaId <= 3));
  assert(items.some(item => item.kind === 'bench' && item.plazaId === 1 && item.placement === 'wall'));
  assert(items.some(item => item.kind === 'tree' && item.planter && item.canopyDiameter > item.width));
  assert(items.some(item => item.kind === 'tableSet' && item.plazaId === 1 && item.chairCount === 2));
  assert(items.some(item => item.kind === 'tableSet' && item.plazaId === 3 && item.chairCount === 4));
  assert(items.filter(item => ['bikeRack', 'bollard'].includes(item.kind)).every(item => item.placement === 'street'));
  assert(items.filter(item => item.kind === 'trashBin').every(item => Math.hypot(item.center[0] - 34, item.center[1] - 1.5) >= 13));
  assert(items.every(item => item.plazaId !== 1 || !['kiosk', 'sculpture', 'fountain'].includes(item.kind)));
  const footprint = union(items.map(item => item.shape));
  const clear = polygons(subtract(input.pedestrian, union([footprint, streetBin.shape])).buffer(-0.75));
  for (const [i, [left, right, bottom]] of dimensions.entries()) {
    const center = (left + right) / 2;
    const approach = angularBuffer(line([[center, bottom], [center, bottom - 3.2]]), 0.85);
    assert(intersection(footprint, approach).getArea() < 1e-6);
    assert(clear.some(component => component.covers(point([center, bottom - 1.1])) && component.covers(point([left + 2, 1.5]))));
    const placed = items.filter(item => item.plazaId === i + 1);
    assert(placed.every(item => plazas[i].shape.covers(item.shape)));
    assert(placed.every(item => placed.every(other => other === item || intersection(item.shape, other.shape).getArea() < 1e-6)));
  }
  assert(writeFurniture(items).every(item => !('reservation' in item) && item.geometry.type));
});

test('landmarks are seeded occasional features of large open plazas', () => {
  const box = (l, t, r, b) => polygon([[l, t], [r, t], [r, b], [l, b]]);
  const plaza = { id: 1, use: 'plaza', shape: box(0, 3, 30, 20), streetSidewalk: box(0, 0, 30, 3) };
  const input = {
    plazas: [plaza], plazaSurface: plaza.shape, pedestrian: union([plaza.shape, plaza.streetSidewalk]),
    buildings: [{ shape: box(0, 20, 30, 28), use: 'mixed-use', doors: [{ threshold: [15, 20], outward: [0, -1] }] }],
    curbs: [line([[0, 0], [30, 0]])], streetFurniture: [],
  };
  const landmarks = seed => placePlazaFurniture({ ...input, seed: 'landmark ' + seed }).items
    .filter(item => item.kind === 'sculpture' || item.kind === 'fountain');
  assert.equal(landmarks(3)[0]?.kind, 'fountain');
  assert.equal(landmarks(66)[0]?.kind, 'sculpture');
  const sample = Array.from({ length: 12 }, (_, seed) => landmarks(seed));
  assert(sample.every(items => items.length <= 1));
  assert(sample.filter(items => items.length).length < sample.length / 3);
});

test('the designed plaza pass reserves door-to-sidewalk corridors before clustered furniture and its occupied space', () => {
  const box = (l, t, r, b) => polygon([[l, t], [r, t], [r, b], [l, b]]);
  const plaza = { id: 1, use: 'plaza', shape: box(0, 3, 30, 21), streetSidewalk: box(0, 0, 30, 3) };
  const buildings = [{ shape: box(0, 21, 30, 30), use: 'mixed-use',
    doors: [{ threshold: [6, 21], outward: [0, -1], plazaId: 1, serves: ['commercial'] },
      { threshold: [24, 21], outward: [0, -1], plazaId: 1, serves: ['commercial'] }] }];
  const input = { seed: 'commercial design', plazas: [plaza], plazaSurface: plaza.shape,
    pedestrian: union([plaza.shape, plaza.streetSidewalk]), buildings, curbs: [line([[0, 0], [30, 0]])], streetFurniture: [] };
  const result = placeDesignedPlazaFurniture(input);
  const { designs: [design], items, stats: [stats] } = result;
  assert.deepEqual(writeFurniture(items), writeFurniture(placeDesignedPlazaFurniture(input).items));
  assert.deepEqual(design, placeDesignedPlazaFurniture(input).designs[0]);
  assert.notDeepEqual(writeFurniture(items), writeFurniture(placeDesignedPlazaFurniture({ ...input, seed: 'other' }).items));
  assert(['commercial-terrace', 'public-square', 'pocket-plaza', 'pedestrian-thoroughfare'].includes(design.archetype));
  assert.equal(design.entranceAnchors.length, 2);
  assert(design.circulationRoutes.length >= 2);
  assert.deepEqual(Object.keys(design.zones).sort(), ['activity', 'circulation', 'facade', 'focal', 'openSpace', 'streetTransition']);
  const reserved = union([reader.read(design.zones.circulation), reader.read(design.zones.openSpace)]);
  const occupied = union(items.map(item => item.occupiedShape));
  assert(intersection(occupied, reserved).getArea() < 1e-5);
  assert(stats.coverage <= 0.15 && stats.operatingCoverage >= stats.coverage);
  assert(items.some(item => item.kind === 'tree'));
  assert(items.some(item => item.kind === 'bench' && item.placement === 'wall'));
  assert(items.some(item => item.group.startsWith('dining-')));
  assert(items.filter(item => ['tableSet', 'bikeRack'].includes(item.kind))
    .every(item => item.occupiedShape.getArea() > item.shape.getArea()));
  const clear = polygons(subtract(input.pedestrian, occupied).buffer(-0.75));
  for (const at of design.entranceAnchors) {
    assert(clear.some(component => component.covers(point(at)) && design.portals.some(portal => component.covers(point(portal)))));
  }
  for (const item of items) {
    assert(plaza.shape.covers(item.occupiedShape));
    assert(items.every(other => other === item || intersection(item.occupiedShape, other.occupiedShape).getArea() < 1e-6));
  }
});

test('eligible radial fields reserve a street-stage park and disk before building subdivision', async () => {
  const session = await createMapCheckpoints('100', streetGenerationSettings({ ...defaults, width: 1000, height: 750 }, true));
  const original = await session.streets();
  assert.equal(original.radialCenters, undefined);
  const designed = await session.streets({ designRadialCenters: true });
  assert.equal(designed.radialCenters.length, 1);
  const center = designed.radialCenters[0];
  assert(center.radius >= 30 && center.radius - center.parkRadius >= 16);
  assert(center.approaches.length >= 3);
  assert.equal(center.paths.length, 2);
  const disk = polygon(center.outer.map(({ x, y }) => [x, y]));
  const interior = disk.buffer(-0.05);
  for (const route of Object.values(designed.roads).flat()) {
    assert(intersection(line(route.map(({ x, y }) => [x, y])), interior).getLength() < 0.001);
  }
  const buildings = await session.buildings();
  assert(buildings.buildings.every(footprint =>
    intersection(polygon(footprint.map(({ x, y }) => [x, y])), interior).getArea() < 0.001));
  assert.deepEqual(await session.streets({ designRadialCenters: true }), designed);
});

test('a radial park is surrounded by a public plaza with park entrances and robot routes', () => {
  const center = { x: 60, y: 60 };
  const circle = r => Array.from({ length: 49 }, (_, i) => ({
    x: 60 + r * Math.cos(2 * Math.PI * (i % 48) / 48), y: 60 + r * Math.sin(2 * Math.PI * (i % 48) / 48),
  }));
  const outer = circle(30), park = circle(14);
  const city = {
    width: 120, height: 120, seed: 'radial park', blockInset: 0,
    roads: { minor: [outer, coords([60, 0], [60, 30]), coords([90, 60], [120, 60]),
      coords([60, 90], [60, 120]), coords([0, 60], [30, 60])] },
    parks: { large: [park], small: [] }, water: { sea: [], river: [] },
    blocks: [rect(0, 0, 60, 60), rect(60, 0, 120, 60), rect(60, 60, 120, 120), rect(0, 60, 60, 120)],
    buildings: [rect(8, 8, 23, 23), rect(97, 8, 112, 23), rect(97, 97, 112, 112), rect(8, 97, 23, 112)],
    radialCenters: [{ center, radius: 30, parkRadius: 14, outer, park,
      paths: [coords([42, 60], [78, 60]), coords([60, 42], [60, 78])], approaches: coords([60, 30], [90, 60], [60, 90], [30, 60]) }],
  };
  const stages = createPedestrianStages(city, { expandedSettings: { localParking: 0, avenueParking: 0 }, designedPlazas: true });
  assert(reader.read(stages.preview().radialPlazas).getArea() > 500);
  const ground = stages.buildings().ground();
  assert(ground.preview().plazaCandidates.some(space => space.use === 'plaza' && space.publicReserve));
  const result = buildPedestrianSemantics(ground.furniture());
  const plaza = result.plazaCandidates.find(space => space.publicReserve);
  assert(plaza.robotAccessible);
  assert.equal(plaza.furniture.archetype, 'public-square');
  assert(result.parkEntrances.filter(entrance => entrance.robotAccessible).length >= 2);
  assert(result.crossings.some(crossing => crossing.robotAccessible &&
    crossing.ends.some(end => reader.read(plaza.geometry).isWithinDistance(point(end.probe), 4))));
  assert.deepEqual(result.validation.overlappingSurfaces, []);
  assert.deepEqual(result.validation.invalidPolygons, []);
});

test('designed roundabouts replace previously skipped radial hubs and retain consistent circulation lanes', async () => {
  for (const seed of ['100', '42', '2844522007']) {
    const session = await createMapCheckpoints(seed, {
      ...streetGenerationSettings({ ...defaults, width: 500, height: 500 }, true), designRadialCenters: true,
    });
    const city = await session.streets({ designRadialCenters: true });
    const bases = city.tensor.bases.filter(base => base.type === 'radial');
    assert.equal(city.radialCenters.length, 1);
    assert.equal(bases.length, city.radialCenters.length);
    const center = city.radialCenters[0];
    assert.deepEqual(center.center, bases[0].center);
    assert(center.roundabout && center.approaches.length >= 2 && center.approaches.length <= 8);
    const disk = polygon(center.outer.map(({ x, y }) => [x, y]));
    const water = union([city.water.sea, city.water.river].map(points => polygon(points.map(({ x, y }) => [x, y]))));
    assert(intersection(disk.buffer(5), water).getArea() < 0.001);
    const inner = disk.buffer(-0.05);
    for (const route of Object.values(city.roads).flat()) {
      assert(intersection(line(route.map(({ x, y }) => [x, y])), inner).getLength() < 0.001);
    }
    for (const approach of center.approaches) {
      const at = point([approach.x, approach.y]);
      assert(Object.values(city.roads).flat().filter(route =>
        line(route.map(({ x, y }) => [x, y])).isWithinDistance(at, 0.001)).length >= 2);
    }
    const stages = createPedestrianStages(city, {
      expandedSettings: { localParking: 1, avenueParking: 1, turningFrequency: 1 }, designedPlazas: true,
    });
    const preview = stages.preview();
    const radial = preview.layout.configurations.filter(profile => profile.radialConfiguration);
    const rings = radial.filter(profile => profile.radialConfiguration === 'roundabout');
    assert.equal(rings.length, 1);
    const ring = rings[0];
    assert.equal(ring.kind, 'oneway');
    assert.equal(ring.width, 6.1);
    assert.deepEqual(ring.lanes.map(lane => [lane.type, lane.direction, lane.width]),
      [['travel', 1, 3.05], ['travel', 1, 3.05]]);
    const points = ring.centerline.coordinates;
    assert.deepEqual(points[0], points.at(-1));
    const signedArea = points.slice(1).reduce((sum, [x, y], index) =>
      sum + points[index][0] * y - x * points[index][1], 0);
    assert(signedArea < 0, 'counterclockwise in the downward-y map coordinates');
    assert(radial.every(profile => profile.width === 6.1 && profile.pockets.length === 0 &&
      profile.lanes.every(lane => lane.type === 'travel')));
    assert(radial.filter(profile => profile.radialConfiguration === 'circumferential').every(profile =>
      profile.kind === 'minor' && profile.lanes.map(lane => lane.direction).join() === '-1,1'));
    assert(reader.read(preview.radialPlazas).getArea() > 500);
    if (seed === '42') {
      const ground = stages.buildings(await session.buildings()).ground().preview();
      assert(ground.plazaCandidates.some(plaza => plaza.publicReserve && plaza.use === 'plaza'));
    }
  }
});

test('roundabout reservations remain separate in a multiple-radial city', async () => {
  const session = await createMapCheckpoints('9375', {
    ...streetGenerationSettings({ ...defaults, width: 750, height: 600, radials: 4 }, true), designRadialCenters: true,
  });
  const city = await session.streets({ designRadialCenters: true });
  assert.equal(city.radialCenters.length, 4);
  const disks = city.radialCenters.map(center => polygon(center.outer.map(({ x, y }) => [x, y])));
  for (const [index, disk] of disks.entries()) {
    assert(disks.every((other, i) => i === index || intersection(disk, other).getArea() < 0.001));
    const inner = disk.buffer(-0.05);
    assert(Object.values(city.roads).flat().every(route =>
      intersection(line(route.map(({ x, y }) => [x, y])), inner).getLength() < 0.001));
  }
  const repeat = await session.streets({ designRadialCenters: true });
  assert.deepEqual(repeat, city);
});

test('closely aligned roundabout approaches polygonize without a numerical intersection failure', async () => {
  const session = await createMapCheckpoints('7309', {
    ...streetGenerationSettings({ ...defaults, width: 500, height: 500, radials: 2 }, true), designRadialCenters: true,
  });
  const city = await session.streets();
  assert.equal(city.radialCenters.length, 2);
  assert(city.blocks.length > 0);
  assert(city.radialCenters.every(center => center.approaches.length >= 2 && center.approaches.length <= 8));
});


test('composed plazas select whole aligned modules and consistently styled fixtures without blocking circulation', () => {
  const box = (l, t, r, b) => polygon([[l, t], [r, t], [r, b], [l, b]]);
  const plaza = { id: 1, use: 'plaza', shape: box(0, 3, 30, 21), streetSidewalk: box(0, 0, 30, 3) };
  const buildings = [{ shape: box(0, 21, 30, 30), use: 'mixed-use', doors: [
    { threshold: [6, 21], outward: [0, -1], plazaId: 1, serves: ['commercial'] },
    { threshold: [24, 21], outward: [0, -1], plazaId: 1, serves: ['commercial'] },
  ] }];
  const input = { seed: 'commercial design', plazas: [plaza], plazaSurface: plaza.shape,
    pedestrian: union([plaza.shape, plaza.streetSidewalk]), buildings, curbs: [line([[0, 0], [30, 0]])], streetFurniture: [] };
  const { items, designs: [design], stats: [stats] } = placeComposedPlazaFurniture(input);
  const replay = placeComposedPlazaFurniture(input);
  assert.deepEqual(design, replay.designs[0]);
  assert.deepEqual(writeFurniture(items), writeFurniture(replay.items));
  assert(design.axes.frontages.some(run => run.length >= 29));
  assert.equal(design.axes.entrance.length, 2);
  assert(design.composition.alternatives.length <= 4);
  assert(design.modules.some(module => module.type === 'dining-terrace'));
  assert(items.every(item => item.kind !== 'bollard')); // No vehicle-access ramp in this plaza.
  assert(design.modules.length >= 2);
  assert.equal(stats.itemCount, items.length);
  assert.equal(stats.moduleCount, design.modules.length);
  assert.equal(new Set(items.map(item => item.paletteId)).size, 1);
  assert(design.modules.every(module => module.itemIds.length >= 2 && module.itemIds.every(id =>
    items.some(item => item.id === id && item.moduleId === module.id))));
  assert.equal(design.modules.flatMap(module => module.itemIds).length, items.length);
  assert(items.filter(item => item.kind === 'tree').every(tree => tree.planter.width === design.palette.treeWell.size));
  const occupied = union(items.map(item => item.occupiedShape));
  assert(intersection(occupied, reader.read(design.zones.circulation)).getArea() < 1e-5);
  assert(stats.coverage <= 0.15 && stats.operatingCoverage <= 0.22);
  const clear = polygons(subtract(input.pedestrian, occupied).buffer(-0.75));
  for (const at of design.entranceAnchors) {
    assert(clear.some(component => component.covers(point(at)) && design.portals.some(portal => component.covers(point(portal)))));
  }
  for (const item of items) {
    assert(plaza.shape.covers(item.occupiedShape));
    assert(items.every(other => other === item || intersection(item.occupiedShape, other.occupiedShape).getArea() < 1e-6));
  }
});


test('composed plaza experiment replaces compact radial hubs with circular parks and clear plazas', async () => {
  const settings = streetGenerationSettings({ ...defaults, width: 350, height: 350, radials: 3 }, true);
  const session = await createMapCheckpoints('7', {
    ...settings, designRadialCenters: true, repairCircularRings: true,
  });
  const city = await session.streets();
  assert.equal(city.radialCenters.length, 3);
  assert(city.radialCenters.some(center => center.radius < 27));
  for (const center of city.radialCenters) {
    assert(center.parkRadius > 0 && center.radius - center.parkRadius >= 16);
    const disk = polygon(center.outer.map(({ x, y }) => [x, y]));
    const interior = disk.buffer(-0.05);
    assert(center.approaches.length >= 2);
    assert(Object.values(city.roads).flat().every(route =>
      intersection(line(route.map(({ x, y }) => [x, y])), interior).getLength() < 0.001));
  }
  const preview = createPedestrianStages(city, { metricStreets: true, expandedSettings: {},
    designedPlazas: true, composedPlazas: true }).preview();
  assert.equal(preview.layout.configurations.filter(profile => profile.radialConfiguration === 'roundabout').length, 3);
  assert(reader.read(preview.radialPlazas).getArea() > 0);
});


test('radial collector bends preserve the arterial class and smooth the terminal junction', async () => {
  const settings = streetGenerationSettings(defaults, true);
  const session = await createMapCheckpoints('1896344065', {
    ...settings, designRadialCenters: true, repairCircularRings: true,
  });
  const city = await session.streets();
  const center = city.radialCenters[0];
  assert(center.smoothApproaches);
  // The original major road at the northeast terminal now continues through
  // the collector's corner, with intermediate curve samples and one road class.
  const road = city.roads.major.find(route => route[0].x > 1000 &&
    Math.abs(Math.hypot(route.at(-1).x - center.center.x, route.at(-1).y - center.center.y) - center.transitionRadius) < 0.15 &&
    route.at(-1).y < center.center.y && route.length >= 12);
  assert(road);
  const interior = polygon(center.outer.map(({ x, y }) => [x, y])).buffer(-0.05);
  assert(Object.values(city.roads).flat().every(route =>
    intersection(line(route.map(({ x, y }) => [x, y])), interior).getLength() < 0.001));
});


test('rebuilt radial streets form complete rings and developable sectors at the street checkpoint', async () => {
  const settings = streetGenerationSettings({ ...defaults, width: 500, height: 500, radials: 2 }, true);
  const session = await createMapCheckpoints('100', {
    ...settings, designRadialCenters: true, repairCircularRings: true, rebuildRadialGraph: true,
  });
  const city = await session.streets();
  assert(city.radialCenters.every(center => center.rebuiltGraph));
  assert(city.radialCenters.some(center => center.outerCollector));
  const roads = Object.values(city.roads).flat().map(route => line(route.map(({ x, y }) => [x, y])));
  for (const center of city.radialCenters) {
    const disk = polygon(center.outer.map(({ x, y }) => [x, y]));
    const interior = disk.buffer(-0.05);
    assert(roads.every(route => intersection(route, interior).getLength() < 0.001));
    for (const approach of center.approaches) {
      const at = point([approach.x, approach.y]);
      assert(roads.filter(route => route.isWithinDistance(at, 0.001)).length >= 2);
    }
    if (center.outerCollector) assert(roads.some(route => route.isClosed() &&
      Math.abs(route.getLength() - 2 * Math.PI * center.transitionRadius) < 2));
  }
  const stages = createPedestrianStages(city, { metricStreets: true, expandedSettings: {},
    designedPlazas: true, composedPlazas: true });
  const preview = stages.preview();
  assert(preview.radialBuildable.blockCount >= 5);
  assert(preview.radialBuildable.area > 1000);
  const ground = reader.read(preview.radialBuildable.geometry);
  const pavement = reader.read(preview.pavement);
  assert(intersection(ground, pavement).getArea() < 0.001);
  const district = union(city.radialCenters.map(center =>
    polygon(center.outer.map(({ x, y }) => [x, y])).buffer(center.transitionRadius - center.radius + 20)));
  for (const profile of preview.layout.configurations) {
    const nearby = intersection(reader.read(profile.centerline), district);
    assert(subtract(nearby, pavement.buffer(0.03)).getLength() < 0.1);
  }
});

test('radial infill preserves existing footprints, water setbacks, and deliberate vacancy', () => {
  const box = (l, t, r, b) => polygon([[l,t],[r,t],[r,b],[l,b]]);
  const center = { shape: box(0,0,20,20), radius: 10, transitionRadius: 50, rebuiltGraph: true };
  const blocks = [
    { index: 1, shape: box(21,0,41,20) },
    { index: 2, shape: box(21,21,41,41) },
    { index: 3, shape: box(42,0,62,20) },
    { index: 4, shape: box(21,42,26,60) },
  ];
  const water = box(62,0,70,20);
  const sites = radialBuildingSites(blocks, [center], water, [], water);
  assert.deepEqual(sites.map(site => site.index), [1,2]);
  const existing = [{ shape: box(24,3,36,17), index: 0 }];
  const result = fillVacantRadialBlocks(sites, existing, 'infill', 0, 10);
  assert.equal(result.length, 1);
  assert(blocks[1].shape.covers(result[0].shape));
  assert.equal(fillVacantRadialBlocks(sites, existing, 'infill', 1, 10).length, 0);
});


test('upstream civic infrastructure reserves rings and portals before native road growth and replays deterministically', async () => {
  const settings = streetGenerationSettings({ ...defaults, width: 500, height: 500, radials: 2 }, true);
  const session = await createMapCheckpoints('100', {
    ...settings, designRadialCenters: true, upstreamCivicCenters: true,
  });
  assert.equal(session.terrain.civicReservations.length, 2);
  for (const reservation of session.terrain.civicReservations) {
    assert(reservation.portals.length >= 3);
    assert(reservation.transition.length >= 64);
  }
  const city = await session.streets();
  assert.deepEqual(city, await session.streets());
  assert(city.radialCenters.every(center => center.upstream && center.repairedEndpoints >= 2));
  assert(city.civicDiagnostics.connectedPortals >= 8);
  assert.equal(city.civicDiagnostics.disconnectedRoads.length, 0);
  assert.equal(city.civicDiagnostics.fragments.length, 0);
  const roads = Object.values(city.roads).flat().map(route => line(route.map(({ x, y }) => [x, y])));
  for (const center of city.radialCenters) {
    const interior = polygon(center.outer.map(({ x, y }) => [x, y])).buffer(-0.05);
    assert(roads.every(route => intersection(route, interior).getLength() < 0.001));
    assert(center.approaches.every(approach => roads.filter(route =>
      route.isWithinDistance(point([approach.x, approach.y]), 0.001)).length >= 2));
  }
  const stages = createPedestrianStages(city, { metricStreets: true, expandedSettings: {},
    designedPlazas: true, composedPlazas: true });
  const preview = stages.preview();
  assert(preview.radialBuildable.blockCount > 0);
  assert.equal(preview.civicDiagnostics.uncoveredCenterlines.length, 0);
  assert(Array.isArray(preview.civicDiagnostics.surfaceOverlaps));
  assert(Array.isArray(preview.civicDiagnostics.invalidJunctions));
  assert(preview.civicDiagnostics.approaches.every(a => a.maxTurn <= 55));
});

test('upstream civic mode preserves non-radial native road and building generation', async () => {
  const settings = streetGenerationSettings({ ...defaults, width: 500, height: 500, radials: 0 }, true);
  const baseline = await generateMap('42', { ...settings, designRadialCenters: true });
  const upstream = await generateMap('42', { ...settings, designRadialCenters: true, upstreamCivicCenters: true });
  assert.deepEqual(upstream.roads, baseline.roads);
  assert.deepEqual(upstream.blocks, baseline.blocks);
  assert.deepEqual(upstream.buildings, baseline.buildings);
  assert.deepEqual(upstream.parks, baseline.parks);
});


test('circular civic grammar preserves access corridors and composes formal grids, kiosks and activity sectors', () => {
  const center = [70, 70], roadwayRadius = 58, parkRadius = 36;
  const disk = radius => point(center).buffer(radius, 40);
  const shape = subtract(disk(roadwayRadius - 3.05 - 2.25), disk(parkRadius));
  const streetSidewalk = subtract(disk(roadwayRadius - 3.05), disk(roadwayRadius - 3.05 - 2.25));
  const pedestrian = subtract(disk(roadwayRadius - 3.05), disk(parkRadius - 2.15));
  const at = (radius, angle) => [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
  const angles = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
  const entrances = angles.map(angle => ({ sidewalkProbe: at(parkRadius, angle),
    transition: line([at(parkRadius - 2.15, angle), at(parkRadius + 0.5, angle)]).buffer(1) }));
  const crossings = angles.flatMap(angle => [-0.09, 0.09].map(shift => ({
    ends: [{ probe: at(roadwayRadius - 3.4, angle + shift), curb: at(roadwayRadius - 3.05, angle + shift) }],
    strip: line([at(roadwayRadius - 3.55, angle + shift), at(roadwayRadius + 3.05, angle + shift)]).buffer(1.1),
  })));
  const plaza = { id: 1, use: 'plaza', publicReserve: true, shape, streetSidewalk,
    civicCenter: { center, parkRadius, roadwayRadius, approaches: angles.map(angle => at(roadwayRadius, angle)) } };
  const input = { seed: 'wide organized civic plaza', plazas: [plaza], plazaSurface: shape, pedestrian,
    buildings: [], curbs: [], streetFurniture: [], crossings, entrances };
  const { items, designs: [design], stats: [stats] } = placeComposedPlazaFurniture(input);
  assert(stats.civic);
  assert.equal(design.civic.gateCount, 4);
  assert.equal(design.civic.landingCount, 8);
  assert.equal(design.civic.accessAxes.length, 4);
  assert.equal(design.civic.alternatives.length, 3);
  assert(design.civic.alternatives.some(candidate => candidate.gridBands === 2));
  assert(design.civic.sectors.some(sector => sector.use === 'gathering'));
  assert(items.some(item => item.kind === 'kiosk' && item.queueGeometry));
  assert(items.some(item => item.kind === 'tableSet'));
  assert(stats.treeCount >= 20);
  assert(stats.coverage <= 0.15 && stats.operatingCoverage <= 0.22);
  assert(stats.audit.proposalsTested > 0);
  const clearance = reader.read(design.zones.circulation);
  const occupied = union(items.map(item => item.occupiedShape));
  assert(intersection(clearance, occupied).getArea() < 1e-5);
  assert(intersection(reader.read(design.zones.openSpace), occupied).getArea() < 1e-5);
  assert(items.every(item => shape.covers(item.occupiedShape)));
  const treeStations = design.civic.grids.flatMap(grid => grid.stations.filter(station => station.installed));
  assert.equal(treeStations.length, stats.treeCount);
  for (const grid of design.civic.grids) {
    assert(grid.spacing >= 5 && grid.spacing <= 7);
    assert(grid.stations.every(station =>
      Math.abs(Math.hypot(station.at[0] - center[0], station.at[1] - center[1]) - grid.radius) < 1e-5));
  }
  assert(items.filter(item => item.kind === 'kiosk').every(item => item.occupiedShape.covers(reader.read(item.queueGeometry))));
  assert.equal(polygons(subtract(pedestrian, occupied).buffer(-0.75)).length, polygons(pedestrian.buffer(-0.75)).length);
  const repeated = placeComposedPlazaFurniture({ ...input, tracePlazas: true, architecturalPlazas: true });
  assert.deepEqual(writeFurniture(items), writeFurniture(repeated.items));
  assert.deepEqual(design.civic, repeated.designs[0].civic);
  assert.deepEqual([stats], repeated.stats);
  assert.equal(repeated.traces.length, 1);
  assert.equal(repeated.traces[0].events.filter(event => event.type === 'civic-alternative').length, 3);
  assert(repeated.traces[0].candidates.some(candidate => candidate.result === 'valid'));
});


test('ordinary plaza refinement furnishes broad activity bays while retaining clearance', () => {
  const box = (l, t, r, b) => polygon([[l, t], [r, t], [r, b], [l, b]]);
  const plaza = { id: 1, use: 'plaza', shape: box(0, 3, 36, 23), streetSidewalk: box(0, 0, 36, 3) };
  const buildings = [{ id: 1, use: 'mixed-use', shape: box(0, 23, 36, 30), doors: [
    { threshold: [6, 23], outward: [0, -1], plazaId: 1, serves: ['commercial'] },
    { threshold: [28, 23], outward: [0, -1], plazaId: 1, serves: ['residential'] },
  ] }];
  const input = { seed: 'sample square', plazas: [plaza], plazaSurface: plaza.shape,
    pedestrian: union([plaza.shape, plaza.streetSidewalk]), buildings, curbs: [line([[0, 0], [36, 0]])], streetFurniture: [] };
  const baseline = placeComposedPlazaFurniture(input);
  const refined = placeComposedPlazaFurniture({ ...input, refinedOrdinary: true });
  assert(refined.items.length > baseline.items.length);
  assert(refined.stats[0].coverage > baseline.stats[0].coverage);
  assert(refined.items.some(item => item.kind === 'tableSet'));
  const occupied = union(refined.items.map(item => item.occupiedShape));
  assert.equal(polygons(subtract(input.pedestrian, occupied).buffer(-0.75)).length,
    polygons(input.pedestrian.buffer(-0.75)).length);
  assert(refined.stats[0].coverage <= 0.15 && refined.stats[0].operatingCoverage <= 0.22);
});

test('bounded pedestrian thoroughfares receive vehicle barriers at both street mouths', () => {
  const box = (l, t, r, b) => polygon([[l, t], [r, t], [r, b], [l, b]]);
  const plaza = { id: 1, use: 'plaza', shape: box(0, 3, 8, 27),
    streetSidewalk: union([box(-10, 0, 18, 3), box(-10, 27, 18, 30)]) };
  const buildings = [{ id: 1, use: 'residential', shape: box(-10, 3, 0, 27), doors: [] },
    { id: 2, use: 'residential', shape: box(8, 3, 18, 27), doors: [] }];
  const input = { seed: 'sample passage', plazas: [plaza], plazaSurface: plaza.shape,
    pedestrian: union([plaza.shape, plaza.streetSidewalk]), buildings, curbs: [line([[-10, 0], [18, 0]]),
      line([[-10, 30], [18, 30]])], streetFurniture: [], refinedOrdinary: true };
  const result = placeComposedPlazaFurniture(input);
  const barriers = result.designs[0].modules.filter(module => module.type === 'vehicle-barrier');
  assert.equal(barriers.length, 2);
  assert(barriers.every(module => module.itemIds.length >= 2));
  const posts = result.items.filter(item => item.kind === 'bollard');
  assert(posts.some(post => post.center[1] < 8) && posts.some(post => post.center[1] > 22));
  const occupied = union(result.items.map(item => item.occupiedShape));
  assert.equal(polygons(subtract(input.pedestrian, occupied).buffer(-0.75)).length, 1);
  for (const row of barriers) {
    const items = posts.filter(item => row.itemIds.includes(item.id)).sort((a, b) => a.center[0] - b.center[0]);
    assert(items.slice(1).every((item, i) => Math.abs(item.center[0] - items[i].center[0] - 1.8) < 1e-5));
  }
});

test('habitable footprint refinement consolidates abutting small lots and removes narrow isolated remnants', () => {
  const box = (l, t, r, b) => polygon([[l, t], [r, t], [r, b], [l, b]]);
  const records = [
    { index: 1, shape: box(0, 0, 6, 6) }, { index: 2, shape: box(6, 0, 9, 6) },
    { index: 3, shape: box(12, 0, 15, 6) }, { index: 4, shape: box(15, 0, 18, 6) },
    { index: 5, shape: box(20, 0, 22, 30) }, { index: 6, shape: box(30, 0, 34, 4) },
  ];
  const refined = refineHabitableFootprints(records, union([]));
  assert.equal(refined.length, 2);
  assert(refined.every(record => record.shape.getArea() >= buildingFootprintLimits.area));
  assert(refined.every(record => record.shape.buffer(-buildingFootprintLimits.halfWidth).getArea() >= buildingFootprintLimits.coreArea));
  assert(intersection(union(refined.map(record => record.shape)), box(9, 0, 12, 6)).getArea() < 1e-6);
  assert(union(records.map(record => record.shape)).covers(union(refined.map(record => record.shape))));
});


test('bus service uses a connected directional loop, paired curbside stops and protected waiting areas', () => {
  const bounds = polygon([[0, 0], [400, 0], [400, 400], [0, 400]]);
  const corners = [[100, 100], [280, 100], [280, 280], [100, 280]];
  const streets = { major: corners.map((at, i) => line([at, corners[(i + 1) % 4]])) };
  const generate = avenueParking => {
    const plan = planExpandedStreets(streets, bounds, polygon([]), '42', { avenueParking, turningFrequency: 0 });
    const pavement = union(plan.profiles.map(profile => profile.pavement));
    const sidewalk = subtract(pavement.buffer(5), pavement);
    const result = placeStreetFurniture({ seed: '42', sidewalks: sidewalk, curbs: edges(pavement.getBoundary()),
      junctions: [], crossings: [], buildings: [], entrances: [], bridges: [],
      busNetwork: { profiles: plan.profiles, bounds }, busWalk: sidewalk });
    return { result, pavement, sidewalk };
  };
  const { result, pavement, sidewalk } = generate(0);
  const [route] = result.busRoutes;
  assert(route.stops.length >= 3);
  assert.deepEqual(route.geometry.coordinates[0], route.geometry.coordinates.at(-1));
  assert.equal(new Set(route.legs.map(leg => leg.roadId)).size, 4);
  assert.equal(route.length, 720);
  assert.deepEqual(result.busRoutes, generate(0).result.busRoutes);
  assert.equal(generate(1).result.busRoutes.length, 0);
  for (const stop of route.stops) {
    const shelter = result.items.find(item => item.id === stop.shelterId);
    const sign = result.items.find(item => item.id === stop.signId);
    assert.equal(shelter.kind, 'busShelter');
    assert.equal(sign.kind, 'busStopSign');
    assert.equal(shelter.busStopId, sign.busStopId);
    assert.equal(shelter.length, 3.2);
    assert(shelter.shape.distance(pavement) < 0.3);
    assert(shelter.occupiedShape.getArea() > shelter.shape.getArea());
    assert(sidewalk.covers(shelter.occupiedShape));
    assert(sidewalk.covers(shelter.bypass));
    assert(result.items.filter(item => item.id !== shelter.id && item.id !== sign.id)
      .every(item => !shelter.occupiedShape.intersects(item.shape) && !shelter.bypass.intersects(item.shape)));
  }
  assert(result.items.some(item => item.kind === 'trashBin' && item.busStopId));
  assert(result.items.some(item => item.kind === 'tree' && item.busStopId));
});


test('ordinary focal planning provides public destinations and courtyard shade only where a complete arrangement fits', () => {
  const box = (l, t, r, b) => polygon([[l, t], [r, t], [r, b], [l, b]]);
  const input = (width, depth, residential, seed) => {
    const plaza = { id: 1, use: 'plaza', shape: box(0, 3, width, depth + 3), streetSidewalk: box(0, 0, width, 3) };
    const use = residential ? 'residential' : 'office';
    const buildings = [{ id: 1, use, shape: box(0, depth + 3, width, depth + 9), doors: [
      { threshold: [width / 2, depth + 3], outward: [0, -1], plazaId: 1, serves: [use] },
    ] }];
    if (residential) buildings.push(
      { id: 2, use, shape: box(-5, 3, 0, depth + 3), doors: [] },
      { id: 3, use, shape: box(width, 3, width + 5, depth + 3), doors: [] });
    return { seed, plazas: [plaza], plazaSurface: plaza.shape, pedestrian: union([plaza.shape, plaza.streetSidewalk]),
      buildings, curbs: [line([[0, 0], [width, 0]])], streetFurniture: [], refinedOrdinary: true };
  };
  for (const [fixture, expected, archetype] of [
    [input(27, 18, false, '1'), 'kiosk', 'public-square'],
    [input(9, 8, true, '2'), 'tree', 'residential-courtyard'],
    [input(13, 12, true, '2'), 'tree', 'residential-courtyard'],
  ]) {
    const result = placeComposedPlazaFurniture(fixture);
    const [design] = result.designs, [stats] = result.stats;
    assert.equal(design.archetype, archetype);
    assert(stats.focalVariant);
    const module = design.modules.find(module => module.variant === stats.focalVariant);
    const furnishings = result.items.filter(item => module.itemIds.includes(item.id));
    assert(furnishings.some(item => item.kind === expected));
    assert(furnishings.some(item => item.kind === 'bench'));
    if (expected === 'kiosk') {
      const kiosk = furnishings.find(item => item.kind === 'kiosk');
      assert(kiosk.occupiedShape.covers(reader.read(kiosk.queueGeometry)));
    }
    const occupied = union(result.items.map(item => item.occupiedShape));
    const gathering = reader.read(design.zones.openSpace);
    assert(gathering.getArea() > 0);
    assert(intersection(occupied, gathering).getArea() < 0.001);
    assert.equal(polygons(subtract(fixture.pedestrian, occupied).buffer(-0.75)).length,
      polygons(fixture.pedestrian.buffer(-0.75)).length);
    assert(stats.coverage <= 0.15 && stats.operatingCoverage <= 0.22);
    const traced = placeComposedPlazaFurniture({ ...fixture, tracePlazas: true });
    assert.deepEqual(writeFurniture(result.items), writeFurniture(traced.items));
    assert.deepEqual(result.stats, traced.stats);
    assert.deepEqual(result.designs, traced.designs);
    assert.equal(traced.traces[0].id, 'plaza-1');
    assert(traced.traces[0].candidates.some(candidate => candidate.result === 'rejected' && candidate.reason));
    const committed = traced.traces[0].events.filter(event => event.type === 'final-module');
    assert.deepEqual(committed.flatMap(event => event.itemIds), result.items.map(item => item.id));
    assert(committed.every(event => traced.traces[0].candidates.some(candidate => candidate.id === event.candidateId)));
    assert.doesNotThrow(() => JSON.stringify(traced.traces));
  }
  const landmarkSite = { ...input(30, 21, false, '2'), buildings: [] };
  const landmark = placeComposedPlazaFurniture(landmarkSite);
  assert.equal(landmark.stats[0].archetype, 'public-square');
  assert(landmark.items.some(item => item.kind === 'fountain' || item.kind === 'sculpture'));
  assert(landmark.stats[0].focalVariant);
  const tiny = placeComposedPlazaFurniture(input(5, 6, true, '0'));
  assert.equal(tiny.stats[0].focalVariant, undefined);
  assert(!tiny.items.some(item => ['tree', 'kiosk', 'fountain', 'sculpture'].includes(item.kind)));
});
test('stage two road export produces provisional crossings and signal poles without buildings',()=>{
  const city=cityFixture();delete city.buildings;
  const stages=createPedestrianStages(city,{metricStreets:true,expandedSettings:expandedDefaults});
  const before=stages.preview(),roads=stages.roadsExport();
  assert(roads.provisional&&roads.checkpointStage===2);
  assert(roads.roadTypes.main.length&&roads.crossings.length&&roads.signalPoles.length);
  assert(roads.signalPoles.every(p=>p.kind==='trafficLight'));
  assert(roads.laneLayout.configurations.length>0);
  assert.deepEqual(before,stages.preview());
  assert.equal(JSON.parse(JSON.stringify(roads)).signalPoles.length,roads.signalPoles.length);
  assert(createRoadSvg(roads).includes('width="4096"'));
});
