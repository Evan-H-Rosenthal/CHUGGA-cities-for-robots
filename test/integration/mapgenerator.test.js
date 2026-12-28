import assert from 'node:assert/strict';
import test from 'node:test';
import { createMapCheckpoints, defaults, generateMap } from '../../public/vendor/mapgenerator/engine.mjs';

test('the upstream engine returns all generation layers and replays a metric seed exactly', async () => {
  const settings = { width: 500, height: 500, smallParks: 1, smooth: true };
  const random = Math.random;
  const map = await generateMap('99', settings);
  assert.equal(Math.random, random);
  assert.deepEqual(map, await generateMap('99', settings));
  assert.deepEqual([map.width, map.height, map.units], [500, 500, 'meters']);
  assert.deepEqual(map.generationBounds, { origin: { x: -50, y: -50 }, width: 600, height: 600 });
  assert.equal(map.tensor.bases.length, 5);
  assert(map.tensor.samples.some(sample => sample.major.x || sample.major.y));
  assert(map.roads.main.length && map.roads.major.length && map.roads.minor.length);
  assert(map.roads.coastal.length && map.roads.riverbank.length);
  assert(map.water.coastline.length > 3 && map.water.sea.length > 3 && map.water.river.length > 3);
  assert(map.parks.large.length && map.parks.small.length);
  assert(map.blocks.length && map.buildings.length > map.blocks.length);
  assert(map.development.trimmedEnds > 0);
  assert.equal(map.development.occupied, map.development.buildingLots);
  const paths = [...Object.values(map.roads).flat(), ...map.blocks, ...map.buildings, ...Object.values(map.water)];
  assert(paths.every(path => path.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))));
  assert.deepEqual(JSON.parse(JSON.stringify(map)), map);
});

test('original subdivision varies building area and leaves space within lots', async () => {
  const settings = { width: 500, height: 500, vacantLots: 0 };
  const whole = await generateMap('42', { ...settings, chanceNoDivide: 1 });
  const divided = await generateMap('42', { ...settings, chanceNoDivide: 0 });
  assert.deepEqual(whole.roads, divided.roads);
  assert.deepEqual(whole.blocks, divided.blocks);
  assert.equal(whole.development.vacant, 0);
  assert(whole.development.singleBuilding > divided.development.singleBuilding);
  assert(whole.buildings.length < divided.buildings.length);
  const area = ring => Math.abs(ring.reduce((sum, { x, y }, i) => {
    const next = ring[(i + 1) % ring.length];
    return sum + x * next.y - y * next.x;
  }, 0)) / 2;
  const footprintArea = map => map.buildings.reduce((sum, ring) => sum + area(ring), 0);
  assert(footprintArea(whole) > footprintArea(divided));
  assert(new Set(divided.buildings.map(ring => Math.round(area(ring)))).size > 20);
});

test('vacancy removes complete lots without changing the remaining footprint outlines', async () => {
  const settings = { width: 500, height: 500 };
  const full = await generateMap('42', { ...settings, vacantLots: 0 });
  const partial = await generateMap('42', { ...settings, vacantLots: 0.5 });
  const empty = await generateMap('42', { ...settings, vacantLots: 1 });
  assert.deepEqual(partial.roads, full.roads);
  assert.deepEqual(empty.blocks, full.blocks);
  assert.equal(partial.development.buildingLots, full.development.buildingLots);
  assert(partial.development.vacant > 0 && partial.development.occupied > 0);
  const fullFootprints = new Set(full.buildings.map(ring => JSON.stringify(ring)));
  assert(partial.buildings.every(ring => fullFootprints.has(JSON.stringify(ring))));
  assert.equal(empty.development.vacant, full.development.buildingLots);
  assert.deepEqual(empty.buildings, []);
});

test('world dimensions, field controls and seed changes affect structured output', async () => {
  const map = await generateMap('300', { width: 875, height: 605, water: false, radials: 0, grids: 2 });
  const another = await generateMap('42', { width: 875, height: 605, water: false, radials: 0, grids: 2 });
  assert.deepEqual([map.width, map.height, map.seed], [875, 605, '300']);
  assert.equal(map.roads.coastal.length + map.water.sea.length + map.water.river.length, 0);
  assert.equal(map.tensor.bases.filter(basis => basis.type === 'grid').length, 6);
  assert.notDeepEqual(map.roads.minor, another.roads.minor);
  assert.equal(defaults.minorSpacing, 20);
});

test('MapGenerator checkpoints preserve and replay the street graph without rebuilding terrain', async () => {
  const options = { width: 500, height: 500, water: false, bigParks: 1 };
  const session = await createMapCheckpoints('99', options);
  const terrain = structuredClone(session.terrain);
  assert.equal(terrain.buildings.length, 0);
  assert.equal(terrain.roads.minor.length, 0);
  await assert.rejects(session.buildings(), /Generate streets before buildings/);
  const streets = await session.streets({ minorSpacing: 28 });
  assert(streets.roads.minor.length > 0);
  assert.equal(streets.buildings.length, 0);
  const buildings = await session.buildings({ vacantLots: 0.2 });
  const expected = await generateMap('99', { ...options, minorSpacing: 28, vacantLots: 0.2 });
  assert.deepEqual(buildings, expected);
  const vacancy = await session.buildings({ vacantLots: 1 });
  assert.deepEqual(vacancy.roads, streets.roads);
  assert.deepEqual(vacancy.buildings, []);
  assert.deepEqual(await session.buildings({ vacantLots: 0.2 }), buildings);
  assert.deepEqual(await session.streets({ minorSpacing: 28 }), streets);
  assert.deepEqual(session.terrain, terrain);
});
