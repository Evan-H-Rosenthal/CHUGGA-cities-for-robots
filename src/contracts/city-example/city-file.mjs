import { readFileSync, writeFileSync } from 'node:fs';

function check(ok, path, reason) {
  if (!ok) throw new Error(path + ': ' + reason);
}

function text(value, path) {
  check(typeof value === 'string' && value.trim(), path, 'expected a nonempty string');
}

function array(value, path, min, max = Infinity) {
  check(Array.isArray(value) && value.length >= min && value.length <= max, path, 'invalid array length');
}

function position(value, path) {
  array(value, path, 2, 2);
  check(value.every(Number.isFinite), path, 'expected two finite coordinates');
}

function pathOf(points, path, minimum = 2) {
  array(points, path, minimum);
  points.forEach((p, i) => position(p, path + '[' + i + ']'));
}

function geometry(shape, type, path) {
  check(shape?.type === type, path + '.type', 'expected ' + type);
  if (type === 'LineString') return pathOf(shape.coordinates, path + '.coordinates');
  array(shape.coordinates, path + '.coordinates', 1);
  shape.coordinates.forEach((ring, i) => {
    const field = path + '.coordinates[' + i + ']';
    pathOf(ring, field, 4);
    check(ring[0].every((v, axis) => v === ring.at(-1)[axis]), field, 'unclosed ring');
  });
}

function positive(n, path) {
  check(Number.isFinite(n) && n > 0, path, 'expected a positive distance');
}

function header({ format, version, source, frame, traffic, clearance }) {
  check(format === 'city-example', 'format', 'expected city-example');
  check(version === 1, 'version', 'unsupported city-example version ' + version);
  text(source?.seed, 'source.seed');
  text(source.checkpoint, 'source.checkpoint');
  check(/^[a-f0-9]{40}$/.test(source.revision), 'source.revision', 'expected a full commit');
  array(source.settings, 'source.settings', 6, 6);
  source.settings.forEach((input, i) => check(input && typeof input === 'object' && !Array.isArray(input),
    'source.settings[' + i + ']', 'expected stage arguments'));
  for (const name of ['roads', 'clearance']) {
    check(/^[a-f0-9]{64}$/.test(source.hashes?.[name]), 'source.hashes.' + name, 'expected SHA-256');
  }
  check(frame?.units === 'meters' && frame.x === 'right' && frame.y === 'down' && frame.elevation === null,
    'frame', 'expected meters, x right, y down and unknown elevation');
  position(frame.origin, 'frame.origin');
  check(frame.origin.every(v => v === 0), 'frame.origin', 'expected city origin [0,0]');
  positive(frame.width, 'frame.width');
  positive(frame.height, 'frame.height');
  array(frame.window, 'frame.window', 4, 4);
  const [x, y, right, bottom] = frame.window;
  check(frame.window.every(Number.isFinite) && x >= 0 && y >= 0 && x < right && y < bottom &&
    right <= frame.width && bottom <= frame.height, 'frame.window', 'outside city or empty');
  check(traffic?.stage === 2 && traffic.provisional === true, 'traffic.provisional', 'requires provisional stage 2');
  check(clearance?.stage === 6, 'clearance.stage', 'requires final clearance');
  const robot = clearance.robot;
  positive(robot?.width, 'clearance.robot.width');
  positive(robot.length, 'clearance.robot.length');
  check(Number.isFinite(robot.margin) && robot.margin >= 0, 'clearance.robot.margin', 'invalid margin');
  const diameter = Math.hypot(robot.width, robot.length) + 2 * robot.margin;
  check(Number.isFinite(robot.requiredClearanceMeters) && Math.abs(diameter - robot.requiredClearanceMeters) < 1e-9,
    'clearance.robot.requiredClearanceMeters', 'inconsistent dimensions');
  for (const key of ['width', 'length', 'margin']) {
    check(source.settings[5].robot?.[key] === robot[key], 'source.settings[5].robot.' + key, 'differs from clearance');
  }
}

const kinds = new Set(['street', 'pavement', 'lane', 'movement', 'building', 'entrance',
  'crossing', 'sidewalk', 'obstacle', 'robotCenter']);

function validate(city) {
  check(city && typeof city === 'object', 'city', 'expected an object');
  header(city);
  array(city.features, 'features', 1);
  const byId = new Map();
  for (const [i, feature] of city.features.entries()) {
    text(feature?.id, 'features[' + i + '].id');
    check(!byId.has(feature.id), 'features[' + i + '].id', 'duplicate ID ' + feature.id);
    byId.set(feature.id, feature);
  }

  // Resolve links only after indexing. File order never determines identity.
  for (const f of byId.values()) {
    const path = 'features[' + f.id + ']';
    const ref = (field, id, kind) => {
      const target = byId.get(id);
      check(target?.kind === kind, path + '.' + field, 'expected ' + kind + ' reference, got ' + id);
      return target;
    };
    check(kinds.has(f.kind), path + '.kind', 'unsupported kind ' + f.kind);
    const linear = ['street', 'lane', 'movement'].includes(f.kind);
    if (f.kind !== 'entrance') geometry(f.geometry, linear ? 'LineString' : 'Polygon', path + '.geometry');
    switch (f.kind) {
      case 'street':
        check(typeof f.oneWay === 'boolean', path + '.oneWay', 'expected boolean');
        break;
      case 'lane': {
        const street = ref('street', f.street, 'street');
        check(f.direction === 1 || (!street.oneWay && f.direction === -1), path + '.direction', 'invalid travel direction');
        positive(f.width, path + '.width');
        break;
      }
      case 'movement':
        ref('from', f.from, 'lane');
        ref('to', f.to, 'lane');
        check(f.from !== f.to, path + '.to', 'requires distinct lanes');
        check(f.status === 'candidate', path + '.status', 'expected candidate');
        check(['left', 'through', 'right'].includes(f.turn), path + '.turn', 'unknown turn');
        break;
      case 'building':
        if (f.use !== undefined) text(f.use, path + '.use');
        break;
      case 'entrance':
        ref('building', f.building, 'building');
        ref('sidewalk', f.sidewalk, 'sidewalk');
        ref('robotCenter', f.robotCenter, 'robotCenter');
        position(f.threshold, path + '.threshold');
        array(f.door, path + '.door', 2, 2);
        pathOf(f.door, path + '.door');
        position(f.deliveryPoint, path + '.deliveryPoint');
        check(f.robotAccessible === true, path + '.robotAccessible', 'expected a verified delivery point');
        break;
      case 'crossing':
        ref('street', f.street, 'street');
        array(f.ends, path + '.ends', 2, 2);
        f.ends.forEach((end, i) => {
          ref('ends[' + i + '].sidewalk', end?.sidewalk, 'sidewalk');
          position(end.probe, path + '.ends[' + i + '].probe');
        });
        check(f.ends[0].sidewalk !== f.ends[1].sidewalk, path + '.ends', 'expected two different sidewalks');
        check(typeof f.connected === 'boolean', path + '.connected', 'expected boolean');
        check(typeof f.robotAccessible === 'boolean' && (!f.robotAccessible || f.connected),
          path + '.robotAccessible', 'requires walking connectivity for robot access');
        check(Number.isFinite(f.minimumClearanceMeters) && f.minimumClearanceMeters >= 0,
          path + '.minimumClearanceMeters', 'invalid width');
        check(!f.robotAccessible || f.minimumClearanceMeters + 1e-8 >= city.clearance.robot.requiredClearanceMeters,
          path + '.robotAccessible', 'crossing narrower than the robot clearance');
        break;
      case 'obstacle':
        text(f.type, path + '.type');
        position(f.center, path + '.center');
        ref('crossing', f.crossing, 'crossing');
        check([0, 1].includes(f.endIndex), path + '.endIndex', 'unknown crossing end');
        break;
    }
  }
  for (const kind of kinds) {
    check(city.features.some(f => f.kind === kind), 'features', 'missing ' + kind);
  }
  return city;
}

export function readCity(path) {
  return validate(JSON.parse(readFileSync(path, 'utf8')));
}

export function writeCity(path, city) {
  const checked = validate(city);
  // Leave the full-precision geometry arrays compact but keep metadata and
  // feature records easy to locate with a text editor.
  const { features, ...header } = checked;
  const prefix = JSON.stringify(header, null, 2).slice(0, -2);
  const records = features.map(feature => '    ' + JSON.stringify(feature));
  writeFileSync(path, prefix + ',\n  "features": [\n' + records.join(',\n') + '\n  ]\n}\n', { flag: 'wx' });
}
