import assert from 'node:assert/strict';
import test from 'node:test';
import { createUrbanSimulation, urbanExperiments } from '../../experiments/urban/index.js';
import { roadGraph } from '../../experiments/urban/graph.js';
import { point } from '../../src/engine/geometry/street-vectors.js';

test('crossings and overlaps are noded, and filaments do not become blocks', () => {
  const graph = roadGraph({ clear: () => true, masks: [] });
  graph.path([point(0, 0), point(100, 0), point(100, 100), point(0, 100), point(0, 0)], 'arterial');
  graph.insert(point(0, 50), point(100, 50), 'local');
  graph.insert(point(50, 50), point(50, 75), 'local');
  graph.insert(point(25, 0), point(75, 0), 'local');
  assert.equal(graph.components().length, 1);
  assert.equal([...graph.adjacency().values()].filter(peers => peers.length === 3).length, 3);
  assert.deepEqual(graph.faces().map(face => face.area).sort(), [5000, 5000]);
});

const finish = simulation => {
  while (simulation.step?.()) {}
  return simulation.snapshot();
};

test('urban experiments generate independently and replay exactly at 500 meters', () => {
  for (const { id } of urbanExperiments) {
    const first = finish(createUrbanSimulation(id, '42'));
    assert.deepEqual(finish(createUrbanSimulation(id, '42')), first);
    assert.notDeepEqual(finish(createUrbanSimulation(id, '99')).roads, first.roads);
    assert.deepEqual([first.width, first.height, first.components], [500, 500, 1]);
    assert(first.blocks.length > 8 && first.blocks.every(block => block.area >= 260 && block.width >= 12));
  }
});

test('traffic builds additional corridors under higher inter-center demand', () => {
  const first = createUrbanSimulation('urban-traffic', '42', { demand: 30, capacity: 4 });
  const second = createUrbanSimulation('urban-traffic', '42', { demand: 220, capacity: 4 });
  const initial = first.snapshot();
  assert.equal(initial.status.tick, 0);
  assert.deepEqual(initial.roads, second.snapshot().roads);
  const low = finish(first), high = finish(second);
  assert(high.status.investments > low.status.investments);
  assert(high.lengths.arterial > low.lengths.arterial);
  assert(high.status.unsatisfied > 0);
  assert.equal(high.status.tick, high.status.limit);
});
