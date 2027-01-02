import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readGeometry, point} from '../src/engine/geometry/geometry.js';
import {parseCity, serializeCity} from '../src/contracts/city/codec.js';

const bytes = readFileSync(new URL('./fixtures/city/terrain.city', import.meta.url));
const city = parseCity(bytes.toString('utf8'));
const {land, water, greens, groundZ} = city.terrain;

test('reference bytes and terrain partition', () => {
  assert.deepEqual(Buffer.from(serializeCity(city)), bytes);
  const [banks, island, river, park] = [...land, ...water, ...greens].map(record => readGeometry(record.geometry));
  assert.equal(river.getArea(), 3800);
  assert.equal(banks.getArea() + island.getArea(), 36200);
  assert.equal(park.getArea(), 600);
  assert.ok(island.contains(point([90,40])));
  assert.ok(!river.covers(point([90,40])));
  assert.ok(river.contains(point([90,70])));
  assert.ok(banks.covers(park));
  assert.equal(greens[0].landId, land[0].id);
});

test('reflect the landmark and clockwise yaw into Z-up space and back', () => {
  const reflect = ([x,y,z]) => [x,-y,z];
  const yaw = angle => -angle;
  const landmark = [...city.diagnostics.landmark, groundZ];
  const scene = reflect(landmark);
  assert.deepEqual(scene, [17,-63,0]);
  assert.deepEqual(reflect(scene), landmark);
  assert.equal(yaw(Math.PI/2), -Math.PI/2);
  assert.equal(yaw(yaw(Math.PI/2)), Math.PI/2);
});

test('all-land frame round trips with empty water', () => {
  const dry = structuredClone(city);
  dry.terrain.land = [{id:'land:banks',geometry:{type:'Polygon',
    coordinates:[[[0,0],[200,0],[200,200],[0,200],[0,0]]]}}];
  dry.terrain.water = [];
  assert.deepEqual(parseCity(serializeCity(dry)), dry);
});
