import assert from 'node:assert/strict';
import test from 'node:test';
import { defaults, generateMap } from '../public/vendor/mapgenerator/engine.mjs';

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
  const paths = [...Object.values(map.roads).flat(), ...map.blocks, ...map.buildings, ...Object.values(map.water)];
  assert(paths.every(path => path.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))));
  assert.deepEqual(JSON.parse(JSON.stringify(map)), map);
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
