import { seededRandom } from '../../src/engine/geometry/street-vectors.js';
import { PATCH, PRIMARY, clamp, resolveSettings } from './config.js';

export const CARDINALS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const randomInt = (random, low, high) => low + Math.floor(random() * (high - low + 1));
export const pick = (random, list) => list[Math.floor(random() * list.length)];

export function createWorld(seed, options) {
  const config = resolveSettings(options);
  const random = seededRandom(seed);
  const cols = Math.ceil(config.width / PATCH);
  const rows = Math.ceil(config.height / PATCH);
  const count = cols * rows;
  const index = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows ? y * cols + x : -1;
  const x = i => i % cols;
  const y = i => Math.floor(i / cols);
  const neighbors = Array.from({ length: count }, (_, i) => CARDINALS
    .map(([dx, dy]) => index(x(i) + dx, y(i) + dy)).filter(j => j >= 0));
  const world = {
    config, random, cols, rows, count, index, x, y, neighbors,
    elevation: new Float32Array(count), water: new Uint8Array(count),
    road: new Uint8Array(count), roadAge: new Uint32Array(count), reserved: new Uint8Array(count), owner: new Int32Array(count),
    pull: new Float32Array(count), districts: new Uint8Array(count),
    parcels: new Map(), nextId: 1, tick: 0,
    roads: new Set(), frontage: new Set(), roadNeighbors: new Uint8Array(count),
    roadDensity: new Uint8Array(count), primaryRevision: 0, parkRevision: 0, commercialRevision: 0,
  };
  initializeTerrain(world);
  return world;
}

function initializeTerrain(w) {
  const { random, cols, rows } = w;
  const kind = pick(random, ['inland', 'inland', 'lake', 'coast']);
  const shore = randomInt(random, 0, 3);
  const lakeX = 0.24 + random() * 0.52;
  const lakeY = 0.24 + random() * 0.52;
  const phase = random() * Math.PI * 2;
  const hills = Array.from({ length: 3 }, () => [random(), random(), 7 + 21 * random(), 0.06 + 0.12 * random()]);
  const count = randomInt(random, 1, w.config.profile === 'urban' ? 3 : 4);
  w.centers = Array.from({ length: count }, () => ({
    x: (0.14 + random() * 0.72) * cols, y: (0.14 + random() * 0.72) * rows,
    strength: 0.45 + 0.55 * random(), angle: (random() - 0.5) * Math.PI / 2,
    gridded: random(), radius: (0.12 + random() * 0.16) * Math.min(cols, rows),
  }));
  w.terrain = kind;
  let elevationSum = 0;
  let dry = 0;
  for (let i = 0; i < w.count; i++) {
    const u = w.x(i) / (cols - 1);
    const v = w.y(i) / (rows - 1);
    const edge = [u, v, 1 - u, 1 - v][shore];
    const along = shore % 2 === 0 ? v : u;
    const shoreline = 0.13 + 0.062 * Math.sin(along * 7 + phase) + 0.034 * Math.sin(along * 13 + phase);
    const basin = Math.hypot((u - lakeX) / 1.25, v - lakeY);
    const wet = (kind === 'coast' && edge < shoreline) || (kind === 'lake' && basin < 0.13);
    w.water[i] = wet;
    if (wet) continue;

    const lift = kind === 'coast' ? clamp((edge - shoreline) * 45, 0, 12)
      : kind === 'lake' ? clamp((basin - 0.13) * 42, 0, 12) : 12;
    w.elevation[i] = 1 + lift + hills.reduce((sum, [hx, hy, height, scale]) =>
      sum + height * Math.exp(-((u - hx) ** 2 + (v - hy) ** 2) / (2 * scale ** 2)), 0);
    elevationSum += w.elevation[i];
    dry++;
    let closest = Infinity;
    for (const [n, center] of w.centers.entries()) {
      const d = Math.hypot(w.x(i) - center.x, w.y(i) - center.y) / center.radius;
      w.pull[i] = Math.max(w.pull[i], center.strength * Math.exp(-d * d / 2));
      if (d < closest) {
        closest = d;
        w.districts[i] = n;
      }
    }
  }
  w.meanElevation = elevationSum / dry;
  w.dry = dry;
  w.waterDistance = distanceField(w, (_, i) => w.water[i]).distance;
  seedAccess(w, count, kind === 'coast' ? shore : -1);
}

function seedAccess(w, count, excludedEdge) {
  const edges = Array.from({ length: 4 }, (_, i) => i).filter(i => i !== excludedEdge);
  for (let n = 0; n < Math.min(count, 3); n++) {
    const edge = edges.splice(randomInt(w.random, 0, edges.length - 1), 1)[0];
    const along = edge % 2 === 0 ? w.rows : w.cols;
    const [dx, dy] = CARDINALS[edge];
    const center = w.centers[n];
    // Use nearby external access points, with the dominant attraction varying by seed.
    const target = (edge % 2 === 0 ? center.y : center.x) + (w.random() - 0.5) * along * 0.35;
    const candidates = Array.from({ length: along - 4 }, (_, p) => p + 2).sort((a, b) =>
      Math.abs(a - target) - Math.abs(b - target));
    for (const p of candidates) {
      const x = [0, p, w.cols - 1, p][edge];
      const y = [p, 0, p, w.rows - 1][edge];
      const length = randomInt(w.random, 6, 11);
      const path = Array.from({ length }, (_, step) => w.index(x + dx * step, y + dy * step));
      if (path.some(i => i < 0 || w.water[i])) continue;
      for (const i of path) recordRoad(w, i, PRIMARY);
      break;
    }
  }
}

export function distanceField(w, source, allowed = () => true, limit = Infinity, sources) {
  const distance = new Int16Array(w.count).fill(-1);
  const parent = new Int32Array(w.count).fill(-1);
  const queue = new Int32Array(w.count);
  let head = 0;
  let tail = 0;
  const cells = sources ?? w.neighbors.keys();
  for (const i of cells) {
    if (!source(w, i)) continue;
    distance[i] = 0;
    queue[tail++] = i;
  }
  while (head < tail) {
    const i = queue[head++];
    if (distance[i] >= limit) continue;
    for (const next of w.neighbors[i]) {
      if (distance[next] >= 0 || !allowed(next)) continue;
      distance[next] = distance[i] + 1;
      parent[next] = i;
      queue[tail++] = next;
    }
  }
  return { distance, parent };
}

export const gap = (w, i, j) => Math.hypot(w.x(i) - w.x(j), w.y(i) - w.y(j));

export function* circle(w, i, radius) {
  const cx = w.x(i);
  const cy = w.y(i);
  for (let y = Math.max(0, cy - radius); y <= Math.min(w.rows - 1, cy + radius); y++) {
    const half = Math.floor(Math.sqrt(radius ** 2 - (y - cy) ** 2));
    for (let x = Math.max(0, cx - half); x <= Math.min(w.cols - 1, cx + half); x++) yield w.index(x, y);
  }
}

export function cellArea(w, i) {
  return Math.min(PATCH, w.config.width - w.x(i) * PATCH) *
    Math.min(PATCH, w.config.height - w.y(i) * PATCH);
}

export function position(w, i) {
  const x = w.x(i) * PATCH;
  const y = w.y(i) * PATCH;
  return {
    x: (x + Math.min(x + PATCH, w.config.width)) / 2,
    y: (y + Math.min(y + PATCH, w.config.height)) / 2,
  };
}

export function recordRoad(w, i, type) {
  if (w.road[i] === type) return;
  if (!w.road[i]) {
    w.roads.add(i);
    w.frontage.delete(i);
    for (const n of circle(w, i, 5)) w.roadDensity[n]++;
    for (const n of w.neighbors[i]) {
      w.roadNeighbors[n]++;
      if (!w.water[n] && !w.road[n] && !w.owner[n]) w.frontage.add(n);
    }
  }
  if (type === PRIMARY) w.primaryRevision++;
  w.road[i] = type;
  w.roadAge[i] = w.tick;
}
