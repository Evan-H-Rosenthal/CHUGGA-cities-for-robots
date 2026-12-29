import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { geometryPath } from '../../../src/exporters/parks/large-park-diagrams.js';
import { replayPair } from './focused.mjs';
import { replayNeighborhood } from './neighborhood.mjs';

const name = process.argv[2];
const load = file => JSON.parse(readFileSync(new URL('../../../test/fixtures/local-replay/' + file, import.meta.url)));
const cases = load('focused.json');
if (!Object.hasOwn(cases, name) && name !== 'neighborhood') {
  throw Error('Usage: node scripts/replay/local-cases/replay.mjs road|bench|opening|neighborhood');
}
mkdirSync('Workspace', { recursive: true });
const dir = mkdtempSync('Workspace/TASK-004-' + name + '-');
const save = result => writeFileSync(dir + '/diagnostics.json', JSON.stringify(result, null, 2) + '\n');

if (name === 'neighborhood') {
  const block = load('block.json');
  const result = replayNeighborhood(block);
  const { seed, checkpoint, revision, settings } = block.source;
  save({ seed, checkpoint, revision, core: block.core, halo: block.halo, robot: settings.robot, ...result });
  writeFileSync(dir + '/map.svg', draw(block, result));
  console.log(dir, result.conflicts.length, 'road findings,',
    result.crossings.filter(c => c.robotAccessible).length, '/', result.crossings.length, 'crossings accessible');
  console.table(result.entrances);
  // Save the actual output first so a regression can be inspected.
  assert.deepEqual(result, block.expected, 'Interior differs from the source city. See ' + dir);
} else {
  const result = replayPair(name, cases[name]);
  save(result);
  console.log(dir, result.setting, 'in meters');
  for (const key of ['fail', 'pass']) {
    const { meters, passes, counts, items, clearance, regions } = result[key];
    console.log(meters, passes ? 'PASS' : 'FAIL', counts ?? items?.map(item => item.kind) ?? { clearance, regions });
    assert.equal(passes, key === 'pass', 'Unexpected result. See ' + dir);
  }
}

function draw(block, result) {
  const [x, y, right, bottom] = block.core;
  const pad = block.halo;
  const w = right - x, h = bottom - y;
  const shape = (geometry, color) =>
    '<path fill-rule="evenodd" fill="' + color + '" d="' + geometryPath(geometry) + '"/>';
  const trace = (points, color, width) =>
    '<polyline points="' + points.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="' + width + '"/>';
  const marker = ([a, b], color, title) =>
    '<circle cx="' + a + '" cy="' + b + '" r="0.85" fill="' + color + '"><title>' + title + '</title></circle>';
  const middle = block.entrances.reduce((sum, e) => sum + e.pathProbe[1], 0) / block.entrances.length;
  const entrances = result.entrances.map((e, i) => {
    const [a, b] = block.entrances[i].pathProbe;
    const color = e.robotAccessible ? '#136d45' : '#c51d45';
    const dy = b < middle ? -1.6 : 3.1;
    return marker([a, b], color, 'Park ' + e.id)
      + `<text x="${a}" y="${b + dy}" fill="${color}" stroke="white" stroke-width=".45" paint-order="stroke"
          text-anchor="middle" font-size="2.1" font-weight="bold">${e.id}</text>`;
  });
  const layers = [
    ...block.profiles.map(p => shape(p.pavement, '#bac1c6')),
    shape(block.traversable, '#d2eedc'),
    shape(block.furniture, '#424851'),
    ...block.profiles.map(p => trace(p.centerline.coordinates, '#fff', .14)),
    ...block.pathsThroughFrame.map(p => trace(p.coordinates, '#42886b', .25)),
    ...result.conflicts.map(c => marker(c.at, '#c65b00', c.kind + ' ' + c.roads.join(' / '))),
    ...result.crossings.map((c, i) => trace(block.crossings[i].ends.map(e => e.probe), c.robotAccessible ? '#1265ad' : '#c51d45', .65)),
    ...entrances
  ];
  const width = w + 2 * pad, height = h + 2 * pad;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 8}" height="${(height + 10) * 8}"
    viewBox="${x-pad} ${y-pad} ${width} ${height + 10}">
    <title>Seed ${block.source.seed} Â| orange road findings Â| blue crossings Â| green park access Â| red access flags</title>
    <svg x="${x-pad}" y="${y-pad}" width="${width}" height="${height}" viewBox="${x-pad} ${y-pad} ${width} ${height}" overflow="hidden">
    <rect x="${x-pad}" y="${y-pad}" width="100%" height="100%" fill="#f7f4ec"/>
    ${layers.join('\n')}
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#343046" stroke-width=".3" stroke-dasharray="1 1"/>
    </svg>
    <g font-family="sans-serif" font-size="2" transform="translate(${x-pad} ${bottom+pad})">
      <rect width="${width}" height="10" fill="#fff"/>
      <text x="2" y="3.5" fill="#242634">Seed ${block.source.seed} | Dashed interior ${w} x ${h} m | ${pad} m context</text>
      <text x="2" y="7.5"><tspan fill="#a14400">Road findings</tspan>   <tspan fill="#1265ad">Crossings</tspan>   <tspan fill="#136d45">Accessible gates</tspan>   <tspan fill="#c51d45">Access failures</tspan></text>
    </g>
  </svg>`;
}
