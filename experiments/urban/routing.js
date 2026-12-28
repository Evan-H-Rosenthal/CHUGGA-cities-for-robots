import { distance, mix, point } from '../../src/engine/geometry/street-vectors.js';

class Queue {
  data = [];
  push(entry) {
    const data = this.data;
    let i = data.length;
    data.push(entry);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (data[parent][1] <= entry[1]) break;
      data[i] = data[parent];
      i = parent;
    }
    data[i] = entry;
  }
  pop() {
    const data = this.data;
    const first = data[0];
    const last = data.pop();
    if (!data.length) return first;
    let i = 0;
    while (2 * i + 1 < data.length) {
      let child = 2 * i + 1;
      if (child + 1 < data.length && data[child + 1][1] < data[child][1]) child++;
      if (last[1] <= data[child][1]) break;
      data[i] = data[child];
      i = child;
    }
    data[i] = last;
    return first;
  }
}

export function hillCost(terrain, a, b, slopeWeight) {
  if (!terrain.clear(a, b)) return Infinity;
  const length = distance(a, b);
  if (length === 0) return 0;
  const steps = Math.max(2, Math.ceil(length / 16));
  let previous = terrain.elevation(a);
  let cost = 0;
  for (let i = 1; i <= steps; i++) {
    const z = terrain.elevation(mix(a, b, i / steps));
    const grade = (z - previous) / (length / steps);
    cost += (length / steps) * (1 + slopeWeight * grade * grade);
    previous = z;
  }
  return cost;
}

export const pairKey = (a, b) => Math.min(a, b) + ':' + Math.max(a, b);

export function routeLattice(terrain, step, slopeWeight) {
  const cols = Math.ceil(terrain.width / step);
  const rows = Math.ceil(terrain.height / step);
  const points = Array.from({ length: (cols + 1) * (rows + 1) }, (_, i) =>
    point(i % (cols + 1) * terrain.width / cols, Math.floor(i / (cols + 1)) * terrain.height / rows));
  const offsets = [];
  for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
    if ((dx || dy) && (Math.abs(dx) === 1 || Math.abs(dy) === 1)) offsets.push([dx, dy]);
  }
  const index = (x, y) => y * (cols + 1) + x;
  const dry = points.map(terrain.land);
  const neighbors = [];
  function adjacent(i) {
    if (!neighbors[i]) {
      const x = i % (cols + 1), y = Math.floor(i / (cols + 1));
      neighbors[i] = [];
      for (const [dx, dy] of offsets) {
        const a = x + dx, b = y + dy;
        if (a < 0 || a > cols || b < 0 || b > rows) continue;
        const j = index(a, b);
        if (!dry[j]) continue;
        const cost = hillCost(terrain, points[i], points[j], slopeWeight);
        if (Number.isFinite(cost)) neighbors[i].push({ j, cost, key: pairKey(i, j) });
      }
    }
    return neighbors[i];
  }

  function nearest(p) {
    let best = -1;
    let minimum = Infinity;
    for (let i = 0; i < points.length; i++) {
      const d = distance(p, points[i]);
      if (dry[i] && d < minimum && terrain.clear(p, points[i])) {
        minimum = d;
        best = i;
      }
    }
    return best;
  }

  function find(start, goal, price = edge => edge.cost) {
    if (start < 0 || goal < 0) return null;
    const best = new Float64Array(points.length).fill(Infinity);
    const parent = new Int32Array(points.length).fill(-1);
    const queue = new Queue();
    best[start] = 0;
    queue.push([start, 0]);
    while (queue.data.length) {
      const [i, cost] = queue.pop();
      if (cost !== best[i]) continue;
      if (i === goal) {
        const ids = [i];
        while (parent[ids.at(-1)] >= 0) ids.push(parent[ids.at(-1)]);
        return { ids: ids.reverse(), cost };
      }
      for (const edge of adjacent(i)) {
        const candidate = cost + price(edge, i);
        if (candidate >= best[edge.j]) continue;
        best[edge.j] = candidate;
        parent[edge.j] = i;
        queue.push([edge.j, candidate]);
      }
    }
    return null;
  }

  function primary(a, b) {
    const direct = hillCost(terrain, a, b, slopeWeight);
    if (direct <= distance(a, b) * 1.04) return [a, b];
    const route = find(nearest(a), nearest(b));
    if (!route || route.ids.length < 2) return Number.isFinite(direct) ? [a, b] : null;
    const path = [a, ...route.ids.map(i => points[i]), b];
    const simplified = [a];
    for (let i = 0; i < path.length - 1;) {
      let j = path.length - 1;
      for (; j > i + 1; j--) {
        const cost = hillCost(terrain, path[i], path[j], slopeWeight);
        let original = 0;
        for (let k = i + 1; k <= j; k++) original += hillCost(terrain, path[k - 1], path[k], slopeWeight);
        if (cost <= original * 1.015) break;
      }
      simplified.push(path[j]);
      i = j;
    }
    return simplified;
  }

  return { points, nearest, find, primary };
}
