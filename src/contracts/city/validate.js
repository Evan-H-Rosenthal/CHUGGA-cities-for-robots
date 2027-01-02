import clipping from 'polygon-clipping';
import {readGeometry} from '../../engine/geometry/geometry.js';
import {cityProfile, areaIdPattern, areaTolerance, areaKinds} from './profile.js';

const fail = (path, reason) => { throw new Error(path + ': ' + reason); };
const plain = value => value !== null && typeof value === 'object' &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
function object(value, path, keys) {
  if (!plain(value)) fail(path, 'expected plain object');
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(path + '.' + key, 'unknown field');
  for (const key of keys) if (!Object.hasOwn(value, key)) fail(path + '.' + key, 'missing field');
}
function json(value, path, ancestors = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') { if (!Number.isFinite(value)) fail(path, 'expected finite JSON number'); return; }
  if (!Array.isArray(value) && !plain(value)) fail(path, 'expected JSON value');
  if (ancestors.has(value)) fail(path, 'cyclic JSON value');
  ancestors.add(value);
  if (Reflect.ownKeys(value).some(key => typeof key !== 'string' ||
      (Array.isArray(value) && key !== 'length' && !/^(0|[1-9][0-9]*)$/.test(key))))
    fail(path, 'unsupported JSON property');
  if (Array.isArray(value)) {
    for (const key of Reflect.ownKeys(value)) {
      if (key === 'length') continue;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (Number(key) >= value.length || !descriptor.enumerable || !('value' in descriptor))
        fail(path + '[' + key + ']', 'unsupported JSON property');
    }
    for (let i = 0; i < value.length; i++) {
      if (!Object.hasOwn(value, i)) fail(path + '[' + i + ']', 'missing array element');
      json(value[i], path + '[' + i + ']', ancestors);
    }
  } else for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor.enumerable || !('value' in descriptor)) fail(path + '.' + key, 'unsupported JSON property');
    json(descriptor.value, path + '.' + key, ancestors);
  }
  ancestors.delete(value);
}
const text = (v, p) => { if (typeof v !== 'string' || !v.trim()) fail(p, 'expected nonempty string'); };
const finite = (v, p) => { if (typeof v !== 'number' || !Number.isFinite(v)) fail(p, 'expected finite number'); };
const arr = (v, p) => { if (!Array.isArray(v)) fail(p, 'expected array'); };
function area(polygons) {
  return polygons.reduce((total, rings) => total + rings.reduce((n, ring, i) => {
    const sum = ring.slice(1).reduce((s, p, j) => s + ring[j][0] * p[1] - p[0] * ring[j][1], 0);
    return n + (i ? -1 : 1) * Math.abs(sum) / 2;
  }, 0), 0);
}
function geometry(value, path, frame) {
  object(value, path, ['type', 'coordinates']);
  if (!['Polygon', 'MultiPolygon'].includes(value.type)) fail(path + '.type', 'unsupported geometry');
  arr(value.coordinates, path + '.coordinates');
  const polygons = value.type === 'Polygon' ? [value.coordinates] : value.coordinates;
  if (!polygons.length) fail(path + '.coordinates', 'empty geometry');
  for (const [i, rings] of polygons.entries()) {
    const prefix = path + '.coordinates' + (value.type === 'MultiPolygon' ? '[' + i + ']' : '');
    arr(rings, prefix);
    if (!rings.length) fail(prefix, 'missing shell');
    for (const [j, ring] of rings.entries()) {
      const rp = prefix + '[' + j + ']';
      arr(ring, rp);
      if (ring.length < 4) fail(rp, 'ring needs at least four positions');
      for (const [k, point] of ring.entries()) {
        const pp = rp + '[' + k + ']';
        arr(point, pp);
        if (point.length !== 2) fail(pp, 'expected two coordinates');
        point.forEach((n, axis) => {
          finite(n, pp + '[' + axis + ']');
          if (n < 0 || n > (axis ? frame.height : frame.width)) fail(pp, 'outside frame');
        });
      }
      if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) fail(rp, 'unclosed ring');
      if (new Set(ring.slice(0, -1).map(p => JSON.stringify(p))).size < 3) fail(rp, 'fewer than three distinct vertices');
    }
  }
  try {
    const shape = readGeometry(value);
    if (!shape.isValid() || shape.isEmpty() || shape.getArea() <= 0) fail(path, 'invalid polygon geometry');
  } catch (error) {
    if (error.message.startsWith(path + ':')) throw error;
    fail(path, 'geometry error: ' + error.message);
  }
  return polygons;
}
function overlay(path, fn) {
  try { return fn(); } catch (error) { fail(path, 'geometry operation failed: ' + error.message); }
}
export function validateCity(value) {
  if (!plain(value)) fail('city', 'expected plain object');
  for (const [key, expected] of Object.entries(cityProfile))
    if (value[key] !== expected) fail(key, 'unsupported ' + key);
  const rootKeys = ['format', 'version', 'profile', 'source', 'frame', 'terrain'];
  object(value, 'city', [...rootKeys, ...['extensions', 'diagnostics'].filter(k => Object.hasOwn(value, k))]);
  json(value, 'city');
  const s = value.source;
  object(s, 'source', ['kind', 'seed', 'checkpoint', 'revision', 'inputs']);
  if (!['authored', 'generated'].includes(s.kind)) fail('source.kind', 'unsupported kind');
  text(s.seed, 'source.seed'); text(s.checkpoint, 'source.checkpoint');
  arr(s.inputs, 'source.inputs');
  s.inputs.forEach((input, i) => { if (!plain(input)) fail('source.inputs[' + i + ']', 'expected plain object'); });
  if (s.kind === 'authored') {
    if (s.checkpoint !== 'fixture') fail('source.checkpoint', 'authored checkpoint must be fixture');
    if (s.revision !== null) fail('source.revision', 'authored revision must be null');
    if (s.inputs.length) fail('source.inputs', 'authored inputs must be empty');
  } else {
    if (typeof s.revision !== 'string' || !/^[a-f0-9]{40}$/.test(s.revision)) fail('source.revision', 'expected full lowercase Git revision');
    if (!s.inputs.length) fail('source.inputs', 'generated inputs required');
  }
  for (const name of ['extensions', 'diagnostics']) if (Object.hasOwn(value, name) && !plain(value[name])) fail(name, 'expected plain object');
  if (value.extensions) for (const key of Object.keys(value.extensions)) if (!key.trim()) fail('extensions', 'empty producer name');
  const f = value.frame;
  object(f, 'frame', ['units', 'origin', 'x', 'y', 'z', 'width', 'height']);
  for (const [key, expected] of Object.entries({units:'meters', x:'right', y:'down', z:'up'}))
    if (f[key] !== expected) fail('frame.' + key, 'unsupported frame value');
  if (!Array.isArray(f.origin) || f.origin.length !== 2 || f.origin.some(n => n !== 0)) fail('frame.origin', 'expected [0,0]');
  for (const k of ['width','height']) { finite(f[k], 'frame.' + k); if (f[k] <= 0) fail('frame.' + k, 'expected positive number'); }
  const t = value.terrain;
  object(t, 'terrain', ['groundZ', 'waterZ', 'land', 'water', 'greens']);
  finite(t.groundZ, 'terrain.groundZ'); finite(t.waterZ, 'terrain.waterZ');
  if (t.waterZ >= t.groundZ) fail('terrain.waterZ', 'must be below groundZ');
  const ids = new Map(), layers = {land:[], water:[], greens:[]};
  for (const [layer, prefix] of [['land','land'],['water','water'],['greens','green']]) {
    arr(t[layer], 'terrain.' + layer);
    for (const [i, record] of t[layer].entries()) {
      const path = 'terrain.' + layer + '[' + i + ']';
      object(record, path, ['id','geometry', ...(layer === 'land' ? [] : ['kind']), ...(layer === 'greens' ? ['landId'] : [])]);
      if (typeof record.id !== 'string' || !areaIdPattern.test(record.id) || !record.id.startsWith(prefix + ':')) fail(path + '.id', 'invalid ' + prefix + ' ID');
      if (ids.has(record.id)) fail(path + '.id', 'duplicate ID ' + record.id);
      if (layer !== 'land' && !areaKinds[prefix].includes(record.kind)) fail(path + '.kind', 'unsupported kind for ' + record.id);
      const entry = {record, path: path + '(' + record.id + ')', polygons: geometry(record.geometry, path + '.geometry(' + record.id + ')', f)};
      ids.set(record.id, entry); layers[layer].push(entry);
    }
  }
  for (const entry of layers.greens) {
    const target = ids.get(entry.record.landId);
    if (!target || !entry.record.landId.startsWith('land:')) fail(entry.path + '.landId', 'expected land reference ' + entry.record.landId);
    const outside = overlay(entry.path, () => clipping.difference(entry.polygons, target.polygons));
    if (area(outside) > areaTolerance) fail(entry.path + '.geometry', 'outside referenced land');
  }
  const foundation = [...layers.land, ...layers.water];
  for (let i = 0; i < foundation.length; i++) for (let j = 0; j < i; j++) {
    const overlap = overlay(foundation[i].path, () => clipping.intersection(foundation[i].polygons, foundation[j].polygons));
    if (area(overlap) > areaTolerance) fail(foundation[i].path + '.geometry', 'overlap with ' + foundation[j].record.id);
  }
  const frame = [[[[0,0],[f.width,0],[f.width,f.height],[0,f.height],[0,0]]]];
  const combined = foundation.length ? overlay('terrain', () => clipping.union(...foundation.map(e => e.polygons))) : [];
  const missing = overlay('terrain', () => clipping.difference(frame, combined));
  if (area(missing) > areaTolerance) fail('terrain', 'foundation does not cover frame');
  return value;
}
