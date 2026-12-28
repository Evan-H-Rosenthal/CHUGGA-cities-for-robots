import test from 'node:test';
import assert from 'node:assert/strict';
import { stageSignature } from '../src/engine/pipeline/stage-signatures.js';
import { resolveCheckpoint } from '../src/engine/pipeline/checkpoints.js';

function firstChanged(changes, features = {}) {
  const data = {
    seed: '42', fields: [{ key: 'width' }, { key: 'minorSpacing' }, { key: 'minArea' }],
    settings: { width: 350, minorSpacing: 32, minArea: 50 },
    streetSettings: { localParking: 0.45 }, robot: { width: 0.569 },
    parkProbabilities: {}, amenitySettings: {}, parkSettings: {}, ...features,
    stageOf: phase => features.largeParkArchitecture && phase >= 3 ? phase + 1 : phase,
    finalStage: features.largeParkArchitecture ? 7 : 6
  };
  const updated = { ...data, ...changes };
  for (let stage = 1; stage <= data.finalStage; stage++) {
    if (stageSignature(stage, data) !== stageSignature(stage, updated)) return stage;
  }
}

test('minor spacing retains terrain and invalidates streets and downstream stages', () => {
  const settings = { width: 350, minorSpacing: 38, minArea: 50 };
  assert.equal(firstChanged({ settings }), 2);
  assert.equal(firstChanged({ settings }, { largeParkArchitecture: true }), 2);
});

test('robot changes first invalidate the earliest consumer in each checkpoint', () => {
  const change = { robot: { width: 0.64 } };
  assert.equal(firstChanged(change, resolveCheckpoint('mapgenerator-linear')), 6);
  assert.equal(firstChanged(change, resolveCheckpoint('mapgenerator-activity-plazas')), 5);
  assert.equal(firstChanged(change, resolveCheckpoint('mapgenerator-corridors')), 3);
  assert.equal(firstChanged(change, { largeParkArchitecture: true }), 3);
  assert.equal(firstChanged({ settings: { width: 350, minorSpacing: 32, minArea: 70 } },
    { largeParkArchitecture: true }), 4);
});
