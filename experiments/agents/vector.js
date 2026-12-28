import { closestPoint, distance, mix, point } from '../../src/engine/geometry/street-vectors.js';
import { PATCH, PRIMARY } from './config.js';
import { position } from './world.js';

const fmt = ({ x, y }) => Number(x.toFixed(3)) + ' ' + Number(y.toFixed(3));
const turnPriority = [1, 0, 3, 2];

// Dissolve only internal patch edges. A right turn at a point contact keeps
// rings independent and preserves holes and shared property boundaries.
export function parcelPolygon(w, parcel) {
  const stride = w.cols + 1;
  const edges = [];
  const outgoing = new Map();
  for (const i of parcel.cells) {
    const x = w.x(i);
    const y = w.y(i);
    const corner = y * stride + x;
    const vertices = [corner, corner + 1, corner + stride + 1, corner + stride];
    const neighbors = [w.index(x, y - 1), w.index(x + 1, y), w.index(x, y + 1), w.index(x - 1, y)];
    for (let direction = 0; direction < 4; direction++) {
      if (w.owner[neighbors[direction]] === parcel.id) continue;
      const edge = { to: vertices[(direction + 1) % 4], direction, used: false };
      const from = vertices[direction];
      edges.push({ from, edge });
      if (!outgoing.has(from)) outgoing.set(from, []);
      outgoing.get(from).push(edge);
    }
  }

  const worldPoint = id => point(Math.min(id % stride * PATCH, w.config.width),
    Math.min(Math.floor(id / stride) * PATCH, w.config.height));
  let path = '';
  for (const { from, edge } of edges) {
    if (edge.used) continue;
    let current = edge;
    path += 'M' + fmt(worldPoint(from));
    while (current) {
      current.used = true;
      if (current.to === from) break;
      const next = outgoing.get(current.to)?.filter(candidate => !candidate.used).sort((a, b) =>
        turnPriority.indexOf((a.direction - current.direction + 4) % 4) -
        turnPriority.indexOf((b.direction - current.direction + 4) % 4))[0];
      if (!next || next.direction !== current.direction) path += 'L' + fmt(worldPoint(current.to));
      current = next;
    }
    path += 'Z';
  }
  return path;
}

function chains(w) {
  const peers = new Map([...w.roads].map(i => [i, w.neighbors[i].filter(n => w.road[n])]));
  const isNode = i => w.tractEntrances?.has(i) || peers.get(i).length !== 2 || peers.get(i).some(n => w.road[n] !== w.road[i]);
  const seen = new Set();
  const output = [];
  const edge = (a, b) => Math.min(a, b) * w.count + Math.max(a, b);
  function walk(from, to) {
    if (seen.has(edge(from, to))) return;
    const path = [from, to];
    seen.add(edge(from, to));
    while (!isNode(to)) {
      const next = peers.get(to).find(i => i !== from);
      const key = edge(to, next);
      if (seen.has(key)) break;
      seen.add(key);
      path.push(next);
      from = to;
      to = next;
    }
    output.push(path);
  }
  for (const [i, adjacent] of peers) if (isNode(i)) for (const j of adjacent) walk(i, j);
  for (const [i, adjacent] of peers) for (const j of adjacent) walk(i, j);
  return output;
}

function sampleLine(a, b) {
  const steps = Math.max(1, Math.ceil(distance(a, b) / (PATCH / 8)));
  return Array.from({ length: steps + 1 }, (_, i) => mix(a, b, i / steps));
}

function cellsAt(w, p, tolerance = 0.004) {
  const cells = [];
  for (const x of new Set([Math.floor((p.x - tolerance) / PATCH), Math.floor((p.x + tolerance) / PATCH)])) {
    for (const y of new Set([Math.floor((p.y - tolerance) / PATCH), Math.floor((p.y + tolerance) / PATCH)])) {
      const i = w.index(x, y);
      if (i >= 0) cells.push(i);
    }
  }
  return cells;
}

function simplify(points, allowed, start = 0, end = points.length - 1) {
  if (end - start <= 1) return [points[start], points[end]];
  const a = points[start];
  const b = points[end];
  let split = start + Math.floor((end - start) / 2);
  let deviation = 0;
  for (let j = start + 1; j < end; j++) {
    const value = distance(points[j], closestPoint(points[j], a, b));
    if (value > deviation) {
      deviation = value;
      split = j;
    }
  }
  if (deviation < PATCH * 1.15 && sampleLine(a, b).every(allowed)) return [a, b];
  return [...simplify(points, allowed, start, split).slice(0, -1), ...simplify(points, allowed, split, end)];
}

function borderPoint(w, i) {
  const p = position(w, i);
  if (w.roadNeighbors[i] !== 1) return p;
  const neighbor = w.neighbors[i].find(j => w.road[j]);
  if (w.x(i) === 0 && w.x(neighbor) > 0) return point(0, p.y);
  if (w.y(i) === 0 && w.y(neighbor) > 0) return point(p.x, 0);
  if (w.x(i) === w.cols - 1 && w.x(neighbor) < w.x(i)) return point(w.config.width, p.y);
  if (w.y(i) === w.rows - 1 && w.y(neighbor) < w.y(i)) return point(p.x, w.config.height);
  return p;
}

function spline(w, cells) {
  const membership = new Set(cells);
  const allowed = p => cellsAt(w, p).some(i => membership.has(i));
  const points = simplify(cells.map(i => position(w, i)), allowed);
  const start = borderPoint(w, cells[0]);
  const finish = borderPoint(w, cells.at(-1));
  const samples = [start];
  let path = 'M' + fmt(start);
  function line(to) {
    if (distance(samples.at(-1), to) < 1e-7) return;
    path += 'L' + fmt(to);
    samples.push(...sampleLine(samples.at(-1), to).slice(1));
  }
  line(points[0]);
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1];
    const corner = points[i];
    const b = points[i + 1];
    let accepted = false;
    for (const fraction of [0.95, 0.55, 0.28]) {
      const trim = Math.min(PATCH * fraction, distance(a, corner) * 0.42, distance(corner, b) * 0.42);
      if (trim < 0.05) continue;
      const enter = mix(corner, a, trim / distance(corner, a));
      const exit = mix(corner, b, trim / distance(corner, b));
      const curve = Array.from({ length: 13 }, (_, n) => {
        const t = n / 12;
        return mix(mix(enter, corner, t), mix(corner, exit, t), t);
      });
      if (!curve.every(allowed)) continue;
      line(enter);
      path += 'Q' + fmt(corner) + ' ' + fmt(exit);
      samples.push(...curve.slice(1));
      accepted = true;
      break;
    }
    if (!accepted) line(corner);
  }
  line(points.at(-1));
  line(finish);
  return { path, samples, start, finish, cells };
}

export function vectorRoads(w) {
  const result = [];
  const targets = new Map();
  for (const chain of chains(w)) {
    const line = spline(w, chain);
    const primary = w.road[chain[0]] === PRIMARY && w.road[chain[1]] === PRIMARY;
    result.push({ d: line.path, type: primary ? 'arterial' : 'local', start: line.start, end: line.finish,
      first: chain[0], last: chain.at(-1), born: Math.min(...chain.map(i => w.roadAge[i])),
      recent: chain.some(i => w.roadAge[i] === w.tick) });
    for (const sample of line.samples) {
      for (const i of cellsAt(w, sample)) {
        if (!w.road[i]) continue;
        const center = position(w, i);
        if (!targets.has(i) || distance(center, sample) < distance(center, targets.get(i))) targets.set(i, sample);
      }
    }
  }

  const access = [];
  for (const parcel of w.parcels.values()) {
    let best;
    for (const cell of parcel.cells) {
      for (const road of w.neighbors[cell]) {
        if (!w.road[road]) continue;
        const roadCenter = position(w, road);
        const center = position(w, cell);
        const dx = w.x(cell) - w.x(road);
        const dy = w.y(cell) - w.y(road);
        const edge = point(dx ? Math.max(w.x(cell), w.x(road)) * PATCH : center.x,
          dy ? Math.max(w.y(cell), w.y(road)) * PATCH : center.y);
        // If a simplified line skips a corner patch, walk across the original
        // road edge before joining the vector centerline.
        const target = targets.get(road);
        const alternative = target ? road : w.neighbors[road].find(i => targets.has(i));
        if (alternative === undefined) continue;
        const join = targets.get(alternative);
        const via = alternative === road ? [] : [roadCenter, position(w, alternative)];
        const length = distance(edge, join) + via.length * PATCH;
        if (!best || length < best.length) best = { length, points: [edge, ...via, join], road };
      }
    }
    if (best) access.push({ id: parcel.id, road: best.road,
      d: 'M' + best.points.map(fmt).join('L') });
  }
  // A solid 2-by-2 road patch cluster is a single junction surface. Fill
  // its interior to avoid drawing tiny, fictitious islands between the lanes.
  const pads = { arterial: '', local: '' };
  for (const i of w.roads) {
    const x = w.x(i);
    const y = w.y(i);
    const square = [i, w.index(x + 1, y), w.index(x + 1, y + 1), w.index(x, y + 1)];
    if (!square.every(cell => w.road[cell])) continue;
    const type = square.every(cell => w.road[cell] === PRIMARY) ? 'arterial' : 'local';
    pads[type] += 'M' + square.map(cell => fmt(position(w, cell))).join('L') + 'Z';
  }
  return { roads: result, access, pads };
}
