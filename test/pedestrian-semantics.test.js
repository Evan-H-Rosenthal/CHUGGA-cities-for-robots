
import assert from 'node:assert/strict';
import test from 'node:test';
import jsts from 'jsts';
import { buildPedestrianSemantics, derivePedestrianGeometry } from '../src/city/semantics/index.js';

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
  assert.equal(result.areas.building, 17 * 22);
  const sidewalk = reader.read(result.surfaces.pedestrian);
  const at = (x, y) => reader.read({ type: 'Point', coordinates: [x, y] });
  assert(sidewalk.covers(at(5, 5)), 'wide space inside a block survives');
  assert(!sidewalk.covers(at(15, 20)), 'footprint is a hole in the pedestrian polygon');
  assert(!sidewalk.covers(at(78, 78)), 'park landscaping is excluded');
  assert(!sidewalk.covers(at(50, 50)), 'road area is excluded');
  const park = result.parkEntrances.find(entrance => entrance.kind === 'crossing');
  assert(park?.connected && park.robotAccessible);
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

test('up to two existing bridges connect both riverbanks with robot clearance', () => {
  const city = {
    width: 120, height: 120, seed: 'river',
    settings: { shrinkSpacing: 0 },
    roads: { main: [20, 60, 100].map(y => coords([0, y], [120, y])) },
    parks: { large: [], small: [] },
    blocks: [rect(0, 0, 55, 120), rect(65, 0, 120, 120)],
    buildings: [],
    water: { sea: [], river: rect(55, 0, 65, 120) },
  };
  const result = buildPedestrianSemantics(derivePedestrianGeometry(city));
  assert.deepEqual(result.validation.overlappingSurfaces, []);
  assert.equal(result.pedestrianBridges.length, 2);
  assert.equal(new Set(result.pedestrianBridges.map(bridge => bridge.roadIndex)).size, 2);
  for (const bridge of result.pedestrianBridges) {
    assert(bridge.robotAccessible);
    assert(bridge.centerline[0][0] < 55);
    assert(bridge.centerline.at(-1)[0] > 65);
    const component = result.connectivity.robotComponents.find(({ id }) => id === bridge.robotComponent);
    assert(reader.read(component.geometry).covers(reader.read({ type: 'LineString', coordinates: bridge.centerline })));
  }
  assert.equal(result.areas.water, 1200);
  const wide = buildPedestrianSemantics(derivePedestrianGeometry(city), { width: 3, length: 1, margin: 0.15 });
  assert(wide.pedestrianBridges.every(bridge => bridge.connected && !bridge.robotAccessible));

  // A road that stops in the river does not support a bridge.
  city.roads = { main: [coords([0, 20], [60, 20])] };
  const disconnected = buildPedestrianSemantics(derivePedestrianGeometry(city));
  assert.deepEqual(disconnected.pedestrianBridges, []);
});
