import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { readCity, writeCity } from '../src/contracts/city-example/city-file.mjs';
import { readGeometry, point, polygon } from '../src/engine/geometry/geometry.js';

const example = new URL('./fixtures/city-example/city.json', import.meta.url);
const original = () => JSON.parse(readFileSync(example, 'utf8'));
mkdirSync('Workspace', { recursive: true });
const run = mkdtempSync('Workspace/TASK-005-');
const saved = run + '/city.json';
writeCity(saved, readCity(example));
const find = (city, id) => city.features.find(f => f.id === id);
const near = (value, expected, epsilon = 1e-8) =>
  assert.ok(Math.abs(value - expected) <= epsilon, value + ' differs from ' + expected);
const distance = ([x, y], [a, b]) => Math.hypot(x - a, y - b);

test('save and reload the 69 by 40 meter example without rounding or losing settings', () => {
  const copy = readCity(saved);
  assert.deepEqual(copy, original());
  assert.equal(copy.features.length, 14);
  assert.equal(copy.source.seed, '540810844');
  assert.equal(copy.source.checkpoint, 'mapgenerator-corridors');
  assert.equal(copy.source.revision, '3aa23cc4ac96d6e98c0fbdc3d2c581fdcea8688d');
  assert.equal(copy.source.settings[0].width, 1000);
  assert.equal(copy.source.settings[1].options.corridorCheck, true);
  assert.deepEqual(copy.frame, { units: 'meters', x: 'right', y: 'down', width: 1000, height: 750,
    origin: [0, 0], elevation: null, window: [568, 15, 637, 55] });
  for (const feature of copy.features) {
    if (feature.geometry) assert.ok(readGeometry(feature.geometry).isValid(), feature.id);
  }
  console.log('Saved and read', saved);
});

test('the residential entrance meets its sidewalk and delivery region beside an asymmetric landmark', () => {
  const city = readCity(saved);
  const building = find(city, 'building:754');
  const entry = find(city, 'entrance:754:1');
  const signal = find(city, 'obstacle:1113');
  assert.equal(building.use, 'residential');
  assert.equal(entry.building, building.id);
  assert.equal(entry.sidewalk, 'sidewalk:entry');
  assert.equal(entry.robotCenter, 'robot:1');
  assert.equal(entry.robotAccessible, true);
  near(entry.threshold[0], 630.3459938275445);
  near(entry.threshold[1], 45.26095884076335);
  near(distance(...entry.door), 1.1);
  near(distance(entry.threshold, entry.deliveryPoint), 0.7425621425291237);
  near(readGeometry(building.geometry).getBoundary().distance(point(entry.threshold)), 0);
  const sidewalk = find(city, entry.sidewalk).geometry;
  const center = readGeometry(find(city, entry.robotCenter).geometry);
  assert.ok(readGeometry(sidewalk).covers(point(entry.deliveryPoint)));
  assert.ok(center.covers(point(entry.deliveryPoint)));
  assert.equal(center.covers(point(entry.threshold)), false);
  assert.equal(signal.type, 'trafficLight');
  near(signal.center[0], 620.0707145077763);
  near(signal.center[1], 45.20278293862534);
  assert.equal(signal.crossing, 'crossing:1113');
  assert.equal(signal.endIndex, 1);
  assert.equal(sidewalk.coordinates.length, 6);
  assert.ok(polygon(sidewalk.coordinates[0]).covers(point(signal.center)));
  assert.ok(readGeometry(signal.geometry).covers(point(signal.center)));
  assert.equal(readGeometry(sidewalk).covers(point(signal.center)), false);
  assert.equal(center.covers(point(signal.center)), false);
});

test('final access distinguishes an open walking route from a route wide enough for this robot', () => {
  const city = readCity(saved);
  const c = find(city, 'crossing:1113');
  assert.equal(city.clearance.stage, 6);
  assert.equal(c.street, 'minor:72');
  assert.deepEqual(c.ends.map(e => e.sidewalk), ['sidewalk:opposite', 'sidewalk:entry']);
  for (const end of c.ends) assert.ok(readGeometry(find(city, end.sidewalk).geometry).covers(point(end.probe)));
  near(distance(...c.ends.map(e => e.probe)), 11.22159876684216);
  near(c.minimumClearanceMeters, 0.6717339265105082);
  assert.ok(readGeometry(find(city, 'pavement').geometry).covers(readGeometry(c.geometry).getInteriorPoint()));
  assert.equal(c.connected, true);
  assert.equal(c.robotAccessible, false);
  const robot = city.clearance.robot;
  assert.deepEqual([robot.width, robot.length, robot.margin], [0.569, 0.678, 0.15]);
  near(robot.requiredClearanceMeters, 1.1851242850583188);
  assert.ok(c.minimumClearanceMeters < robot.requiredClearanceMeters);
  const roadPoint = point([580, 40]);
  assert.ok(readGeometry(find(city, 'pavement').geometry).covers(roadPoint));
  assert.equal(readGeometry(find(city, 'robot:1').geometry).covers(roadPoint), false);
});

test('provisional travel runs north-east on the one-way street and only turns in the recorded order', () => {
  const city = readCity(saved);
  assert.deepEqual(city.traffic, { stage: 2, provisional: true });
  const street = find(city, 'oneway:11');
  assert.equal(street.oneWay, true);
  const lanes = city.features.filter(f => f.kind === 'lane' && f.street === street.id);
  assert.deepEqual(lanes.map(lane => lane.id), ['oneway:11:0:f0']);
  const [lane] = lanes;
  assert.equal(lane.direction, 1);
  near(lane.width, 3.4);
  const [start, end] = lane.geometry.coordinates;
  near(start[0], 574.9543462190795);
  near(start[1], 50.985531662080014);
  near(end[0], 583.4640798849028);
  near(end[1], 32.87664729534567);
  near(distance(start, end), 20.00867961838068);
  const turn = find(city, 'turn:33:right');
  assert.deepEqual([turn.from, turn.to, turn.turn, turn.status],
    ['oneway:11:0:f0', 'minor:72:2:f0', 'right', 'candidate']);
  const out = find(city, turn.to).geometry.coordinates;
  const path = turn.geometry.coordinates;
  assert.ok(distance(end, path[0]) < 0.16 && distance(path.at(-1), out[0]) < 0.24);
  assert.equal(find(city, 'minor:72:2:b0').direction, -1);
});

test('optional use may be omitted and unknown descriptive properties survive a copy', () => {
  const city = original();
  const building = find(city, 'building:754');
  delete building.use;
  building.futureLabel = 'blue';
  city.notes = { source: 'optional' };
  city.features.reverse();
  const path = run + '/extended.json';
  writeCity(path, city);
  assert.deepEqual(readCity(path), city);
  building.use = null;
  assert.throws(() => writeCity(run + '/bad.json', city), /building:754.*use/);
});

const negative = [
  ['new version', f => { f.version = 2; }, /version.*2/],
  ['duplicate ID', f => { f.features.push(f.features[0]); }, /duplicate ID oneway:11/],
  ['missing building', f => { find(f, 'entrance:754:1').building = 'gone'; }, /entrance:754:1.*building.*gone/],
  ['wrong sidewalk type', f => { find(f, 'entrance:754:1').sidewalk = 'pavement'; }, /entrance:754:1.*sidewalk.*pavement/],
  ['dangling turn', f => { find(f, 'turn:33:right').to = 'unknown'; }, /turn:33:right.*to.*unknown/],
  ['reversed travel', f => { find(f, 'oneway:11:0:f0').direction = -1; }, /oneway:11:0:f0.*direction/],
  ['invented robot access', f => { find(f, 'crossing:1113').robotAccessible = true; }, /crossing:1113.*robotAccessible/],
  ['flipped vertical axis', f => { f.frame.y = 'up'; }, /frame/],
  ['unclosed hole', f => { find(f, 'sidewalk:entry').geometry.coordinates[1].pop(); }, /sidewalk:entry.*coordinates\[1\]/],
  ['missing entrance link', f => { delete find(f, 'entrance:754:1').sidewalk; }, /entrance:754:1.*sidewalk/],
  ['invalid coordinate', f => { find(f, 'obstacle:1113').center[1] = null; }, /obstacle:1113.*center/],
  ['unmarked provisional traffic', f => { delete f.traffic.provisional; }, /traffic.provisional/],
  ['inconsistent robot', f => { f.clearance.robot.width = 1; }, /requiredClearanceMeters/],
  ['unknown kind', f => { f.features[0].kind = 'mesh'; }, /oneway:11.*kind/]
];
for (const [name, change, error] of negative) {
  test('reject ' + name + ' on read and write', () => {
    const city = original();
    change(city);
    const path = run + '/' + name + '.json';
    assert.throws(() => writeCity(path, city), error);
    writeFileSync(path, JSON.stringify(city), { flag: 'wx' });
    assert.throws(() => readCity(path), error);
  });
}
