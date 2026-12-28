import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveCheckpoint } from '../src/engine/pipeline/checkpoints.js';
import {
  terrainSettings, streetInputs, sessionOptions, buildingInputs, groundInputs, furnitureInputs, clearanceInputs
} from '../src/engine/pipeline/generation-settings.js';
import { streetGenerationSettings } from '../src/engine/roads/mapgenerator-profiles.js';

// Captured from the worker at a7ead16 before sharing the runner mapping.
const cases = JSON.parse(readFileSync(new URL('./fixtures/pipeline/generation-settings.json', import.meta.url)));
const session = { refineParcelNetwork() {} };

for (const [id, expected] of Object.entries(cases)) {
  test(id + ' preserves effective inputs for all six stages', () => {
    const data = {
      ...resolveCheckpoint(id),
      settings: {
        minorSpacing: 38, minorTest: 23, minorLookahead: 7, collideEarly: false, smallParks: 3,
        minArea: 85, shrinkSpacing: 2, chanceNoDivide: 20, vacantLots: 4
      },
      streetSettings: { localParking: 0.62, avenueParking: 0.22, turningFrequency: 0.65 },
      robot: { width: 0.64, length: 0.78, margin: 0.15 },
      parkProbabilities: { ParkManager: 25, 'ProbableTrain Modified': 35, Cells: 40 },
      amenitySettings: { tables: 37 }
    };
    const terrain = terrainSettings(data);
    assert.deepEqual(terrain, expected[0]);
    const streets = streetInputs(data);
    assert.deepEqual(streets.local, expected[1].local);
    const callback = expected[1].options.refineParcelNetwork === 'session';
    assert.equal(streets.refineParcelNetwork, callback);
    assert.deepEqual(sessionOptions(streets, session), {
      ...expected[1].options, refineParcelNetwork: callback ? session.refineParcelNetwork : undefined
    });
    assert.deepEqual(buildingInputs(data), expected[2]);
    assert.deepEqual(groundInputs(), expected[3]);
    assert.deepEqual(furnitureInputs(data), expected[4]);
    assert.deepEqual(clearanceInputs(data), expected[5]);
  });
}

test('stage edits use current settings and preserve earlier arguments', () => {
  const data = {
    settings: streetGenerationSettings({ minorSpacing: 24 }, true),
    robot: { width: 0.6 },
    streetSettings: { localParking: 0.45 }
  };
  const terrain = terrainSettings(data);
  data.settings.minorSpacing = 38;
  const streets = streetInputs(data);
  data.robot = { width: 0.7 };
  const buildings = buildingInputs(data);
  data.amenitySettings = { social: 55 };
  const furniture = furnitureInputs(data);
  data.robot = { width: 0.8 };
  assert.equal(terrain.minorSpacing, 32);
  assert.equal(streets.local.minorSpacing, 38);
  assert.equal(streets.options.miniParkRobot.width, 0.6);
  assert.equal(buildings.robot.width, 0.7);
  assert.equal(furniture.amenityDefaults.social, 55);
  assert.equal(clearanceInputs(data).robot.width, 0.8);
});
