// One-time source comparison. Normal replays read the committed neighborhood.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { defaultCheckpoint, resolveCheckpoint } from '../../../src/engine/pipeline/checkpoints.js';
import {
  terrainSettings, streetInputs, sessionOptions, buildingInputs, furnitureInputs, clearanceInputs
} from '../../../src/engine/pipeline/generation-settings.js';
import { createMapCheckpoints, defaults } from '../../../public/vendor/mapgenerator/engine.mjs';
import { streetGenerationSettings, expandedDefaults } from '../../../src/engine/roads/mapgenerator-profiles.js';
import { createPedestrianStages, buildPedestrianSemantics } from '../../../src/engine/pipeline/stages/index.js';
import { robotDefaults } from '../../../src/engine/pedestrian/robot.js';
import { amenityDefaults } from '../../../src/engine/plazas/plaza-activity-settings.js';
import { intersection, polygon, readGeometry, write } from '../../../src/engine/geometry/geometry.js';

const seed = '42';
const data = {
  ...resolveCheckpoint(defaultCheckpoint),
  settings: streetGenerationSettings({ ...defaults, width: 350, height: 350 }, true),
  streetSettings: expandedDefaults,
  robot: robotDefaults,
  amenitySettings: amenityDefaults,
  parkProbabilities: { ParkManager: 33, 'ProbableTrain Modified': 33, Cells: 34 }
};
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
if (git('status', '--porcelain', '-uno', '--', 'src', 'vendor', 'package-lock.json')) {
  throw Error('Capture needs clean generation sources and dependency lock.');
}
const revision = git('rev-parse', 'HEAD');
const session = await createMapCheckpoints(seed, terrainSettings(data));
const inputs = streetInputs(data);
const city = await session.streets(inputs.local);
const streets = createPedestrianStages(city, sessionOptions(inputs, session));
streets.preview();
const { parcels, robot, probabilities } = buildingInputs(data);
const built = await session.buildings(parcels);
const buildings = streets.buildings(built, undefined, robot, probabilities);
buildings.preview();
const ground = buildings.ground();
ground.preview();
const placement = furnitureInputs(data);
const model = ground.furniture(undefined, placement.amenityDefaults, placement.robot);
const result = buildPedestrianSemantics(model, clearanceInputs(data).robot);
const hash = createHash('sha256').update(JSON.stringify(result)).digest('hex');
const roads = streets.roadsExport();
const core = [100, 135, 185, 245];
const halo = 12;
const [x, y, right, bottom] = core;
const context = polygon([
  [x - halo, y - halo], [right + halo, y - halo],
  [right + halo, bottom + halo], [x - halo, bottom + halo]
]);
const crop = shape => write(intersection(shape, context));
const inside = ([a, b]) => a >= x && a <= right && b >= y && b <= bottom;

// Keep whole road profiles. Truncating at the frame would create false stops
// and change station distances used by junction masks.
const source = result.roadRefinement.corridors.after;
const retained = new Map();
const profiles = [];
for (const [i, profile] of result.metricRoads.configurations.entries()) {
  const pavement = source.corridors[i];
  if (profile.id !== pavement.id) throw Error('Road order changed');
  if (!readGeometry(pavement.geometry).intersects(context)) continue;
  retained.set(i, profiles.length);
  const { id, centerline, left, right } = profile;
  profiles.push({ id, centerline, left, right, pavement: pavement.geometry });
}
const junctions = [...roads.junctions, ...roads.networkConnections.filter(j => j.legs.length === 2)]
  .filter(j => [...j.legs, ...(j.internalConnectors ?? [])].every(l => retained.has(l.route)))
  .map(({ at, legs, internalConnectors, envelope }) => {
    const remap = ({ route, station }) => ({ route: retained.get(route), station });
    return { at, legs: legs.map(remap), internalConnectors: internalConnectors?.map(remap), envelope };
  });
const crossings = result.crossings.filter(c =>
  c.ends.every(e => inside(e.probe)) && (c.kind !== 'scramble' || inside(c.center)));
const entrances = result.parkEntrances.filter(e => e.kind === 'direct' && e.centerline.every(inside));
const expected = ({ id, connected, robotAccessible, minimumClearanceMeters }) =>
  ({ id, connected, robotAccessible, minimumClearanceMeters });
// Only the oracle below reads citywide status. Replay recomputes these values
// from shapes and approach points without reusing city component numbers.
const fixture = {
  source: { revision, seed, checkpoint: defaultCheckpoint, settings: data, citySha256: hash },
  core, halo, profiles, junctions,
  traversable: crop(model.traversable), pedestrian: crop(model.pedestrian), paths: crop(model.paths),
  furniture: crop(readGeometry(result.surfaces.streetFurniture)),
  pathsThroughFrame: result.parkPathCenterlines.filter(path => readGeometry(path).intersects(context)),
  crossings: crossings.map(({ id, ends, geometry, transition, kind, center }) => ({ id, ends, geometry, transition, kind, center })),
  entrances: entrances.map(({ id, kind, pathProbe, sidewalkProbe, centerline }) => ({ id, kind, pathProbe, sidewalkProbe, centerline })),
  expected: {
    crossings: crossings.map(expected), entrances: entrances.map(expected),
    conflicts: source.conflicts.filter(c => inside(c.at)).map(({ kind, roads, at, area }) => ({ kind, roads, at, area }))
  }
};
// Keep the recorded city and the checked-in fixture independent during review.
mkdirSync('Workspace', { recursive: true });
const dir = mkdtempSync('Workspace/TASK-004-capture-');
const output = dir + '/block.json';
// Group records by layer for review. Keep every original coordinate digit.
const layers = Object.entries(fixture).map(([name, value]) => {
  const json = ['source', 'expected'].includes(name) ? JSON.stringify(value, null, 2) : JSON.stringify(value);
  return '  "' + name + '": ' + json.replaceAll('\n', '\n  ');
});
writeFileSync(output, '{\n' + layers.join(',\n') + '\n}\n', { flag: 'wx' });
console.log(output, hash);
