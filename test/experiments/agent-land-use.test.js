import assert from 'node:assert/strict';
import test from 'node:test';
import { createSimulation } from '../../experiments/agents/index.js';
import { normalize, compositionPenalty } from '../../experiments/agents/valuation.js';
import { PATCH } from '../../experiments/agents/config.js';

const world = { width: 780, height: 632, profile: 'mixed' };

function run(seed, settings, ticks) {
  const simulation = createSimulation(seed, settings);
  for (let i = 0; i < ticks; i++) assert.equal(simulation.step(), i + 1);
  return simulation;
}

function roadCells(snapshot) {
  const cells = new Set();
  for (const path of Object.values(snapshot.layers.roads)) {
    for (const [, left, top, right] of path.matchAll(/M([0-9.]+) ([0-9.]+)H([0-9.]+)V/g)) {
      for (let x = Math.round(Number(left) / PATCH); x < Math.ceil(Number(right) / PATCH - 0.0001); x++) {
        cells.add(x + ',' + Math.round(Number(top) / PATCH));
      }
    }
  }
  return cells;
}

test('paper normalization and share penalty agree at representative values', () => {
  assert.deepEqual([0, 0.5, 1, 2].map(value => normalize(value, 1)), [0, 0.5, 1, 1.5]);
  assert.equal(compositionPenalty(0.25, 0.25), 1);
  assert.equal(compositionPenalty(0.85, 0.25), 0.1);
});

test('identical seeds replay exactly, and another seed changes the road footprint', () => {
  const first = run('42', world, 40).snapshot();
  assert.deepEqual(first, run('42', world, 40).snapshot());
  assert(first.parcels > 0);
  const a = roadCells(first);
  const b = roadCells(run('300', world, 40).snapshot());
  const overlap = [...a].filter(cell => b.has(cell)).length / new Set([...a, ...b]).size;
  assert(overlap < 0.6);
});

test('off-grid dimensions survive water generation and clipping', () => {
  const simulation = createSimulation('99', { width: 2440, height: 360 });
  const { width, height, terrain, areas, layers } = simulation.snapshot();
  assert.deepEqual([width, height, terrain], [2440, 360, 'lake']);
  assert(areas.water > 0);
  assert(layers.roads.arterial);
  assert.equal(simulation.evaluate('commercial', 'road', 48.768), null);
});

test('preferences disable developers and density changes occupancy per developed area', () => {
  const settings = { ...world, preferences: [100, 0, 0, 0] };
  const low = run('42', { ...settings, density: 45 }, 35).snapshot();
  const high = run('42', { ...settings, density: 190 }, 35).snapshot();
  for (const snapshot of [low, high]) {
    assert(snapshot.areas.residential > 0);
    assert.equal(snapshot.areas.commercial + snapshot.areas.industrial + snapshot.areas.park, 0);
  }
  assert(high.population / high.areas.residential > low.population / low.areas.residential);
});

test('vector snapshots preserve road junctions, parcel access, and metric ownership', () => {
  const sim = run('42', { ...world, width: 781, height: 633 }, 100);
  const raw = sim.snapshot('raster');
  const drawing = sim.snapshot('vector');
  assert.deepEqual(drawing.areas, raw.areas);
  assert.deepEqual(sim.snapshot('raster'), raw, 'vectorization must not change the simulation');
  assert.equal(drawing.columns, 65);
  assert.equal(drawing.rows, 52);
  assert(drawing.vector.roads.some(road => road.d.includes('Q')));
  assert.equal(drawing.vector.access.length, drawing.parcels);

  const endpoints = new Map();
  for (const road of drawing.vector.roads) {
    for (const [id, point] of [[road.first, road.start], [road.last, road.end]]) {
      if (endpoints.has(id)) assert.deepEqual(point, endpoints.get(id));
      endpoints.set(id, point);
    }
  }

  const [, left, top] = raw.layers.uses.residential.match(/M([0-9.]+) ([0-9.]+)H/);
  const parcel = sim.inspect(Number(left) + 2, Number(top) + 2);
  assert.equal(parcel.use, 'residential');
  assert(parcel.age >= 0 && parcel.outline.endsWith('Z'));
  assert(parcel.area > 0 && parcel.area <= parcel.patches.length * PATCH ** 2 + 1e-6);
  for (const { column, row } of parcel.patches) {
    const x = (column - 1) * PATCH;
    const y = (row - 1) * PATCH;
    const inspected = sim.inspect((x + Math.min(x + PATCH, 781)) / 2, (y + Math.min(y + PATCH, 633)) / 2);
    assert.equal(inspected.id, parcel.id);
  }
  assert.equal(sim.inspect(781, 633), null);
});

test('tract mode replays independently and respects metric acquisition limits', () => {
  const options = { width: 780, height: 632, minTract: 110, maxTract: 150, frontage: 22 };
  function result(seed) {
    const simulation = createSimulation(seed, options, 'agent-tract');
    for (let i = 0; i < 100; i++) simulation.step();
    return simulation.snapshot('vector');
  }
  const city = result('42');
  assert.deepEqual(result('42'), city);
  assert.notDeepEqual(result('99').tracts, city.tracts);
  assert.equal(city.config.profile, 'suburban');
  const residential = city.tracts.filter(tract => tract.type === 'residential');
  assert(residential.length > 0);
  for (const tract of residential) {
    assert(tract.width >= 110 && tract.width <= 150 && tract.depth >= 110 && tract.depth <= 150);
    assert(tract.lots.length > 0 && tract.blocks.length > 0);
  }
  assert.equal(createSimulation('42', options).snapshot().tracts, undefined);
});
