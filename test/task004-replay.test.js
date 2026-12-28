import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { replayPair } from '../scripts/replay/local-cases/focused.mjs';
import { replayNeighborhood } from '../scripts/replay/local-cases/neighborhood.mjs';

const read = name => JSON.parse(readFileSync(new URL('./fixtures/local-replay/' + name + '.json', import.meta.url)));
const cases = read('focused');

test('separating the two roads eliminates the single pavement overlap', () => {
  const { fail, pass } = replayPair('road', cases.road);
  assert.equal(fail.passes, false);
  assert.deepEqual(fail.counts, { overlap: 1 });
  assert.equal(fail.conflicts[0].overlapArea, 20);
  assert.equal(pass.passes, true);
  assert.deepEqual(pass.conflicts, []);
});

test('the seeded bench needs room for its bypass', () => {
  const { fail, pass } = replayPair('bench', cases.bench);
  assert.equal(fail.passes, false);
  assert.deepEqual(fail.items, []);
  assert.equal(pass.passes, true);
  assert.deepEqual(pass.items.map(item => item.kind), ['bench']);
  assert.ok(pass.bypass);
});

test('a connected doorway can split the robot surface until widened', () => {
  const { fail, pass } = replayPair('opening', cases.opening);
  assert.equal(fail.connected && pass.connected, true);
  assert.equal(fail.passes, false);
  assert.equal(pass.passes, true);
  assert.deepEqual([fail.regions, pass.regions], [2, 1]);
  assert.equal(fail.clearance, fail.meters);
  assert.equal(pass.clearance, pass.meters);
  assert.ok(fail.meters < fail.robot.requiredClearanceMeters && pass.meters > pass.robot.requiredClearanceMeters);
});

test('interior road and access results match the source including the disconnected park entrance', () => {
  const block = read('block');
  const actual = replayNeighborhood(block);
  assert.deepEqual(actual, block.expected);
  assert.equal(actual.crossings.length, 15);
  assert.equal(actual.conflicts.length, 18);
  assert.deepEqual(actual.entrances.filter(e => !e.connected).map(e => e.id), [14]);
  // A wider robot should change results even though the recorded geometry is fixed.
  block.source.settings.robot.width = 2;
  const wider = replayNeighborhood(block);
  assert.ok(wider.crossings.some(c => c.connected && !c.robotAccessible));
  assert.deepEqual(wider.conflicts, actual.conflicts);
});
