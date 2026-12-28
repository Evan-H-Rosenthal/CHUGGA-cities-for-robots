import { add, direction, distance, dot, mix, point, scale, sub } from '../../src/engine/geometry/street-vectors.js';
import { angle, clipLine, cut } from '../../src/engine/geometry/urban-geometry.js';
import { clip, rectangle } from '../../src/engine/geometry/lot-geometry.js';
import { pairKey, routeLattice } from './routing.js';

export const TRAFFIC_TICKS = 32;

export function trafficGrowth(graph, terrain, random, settings) {
  const lattice = routeLattice(terrain, 22, 65);
  const centers = [];
  const water = terrain.masks.find(mask => mask.kind === 'water');
  for (let k = 0; k < 320 && centers.length < settings.centers; k++) {
    const target = k === 0 && water
      ? mix(water.ring[Math.floor(water.ring.length * 0.48)], point(terrain.width / 2, terrain.height / 2), 0.33)
      : point((0.13 + random() * 0.74) * terrain.width, (0.13 + random() * 0.74) * terrain.height);
    const id = lattice.nearest(target);
    if (id < 0 || centers.some(center => distance(center.p, lattice.points[id]) < terrain.span * 0.20)) continue;
    centers.push({ id, p: lattice.points[id], size: 0.63 + random() * 0.70,
      heading: (random() - 0.5) * 0.64, fronts: [] });
  }

  const pairs = centers.flatMap((a, i) => centers.slice(i + 1).map(b => {
    const length = distance(a.p, b.p);
    return { a, b, length, demand: a.size * b.size / (0.30 + length / terrain.span) };
  }));
  const corridors = new Set();
  let investments = 0;
  let unsatisfied = 0;
  let moved = 0;
  let ticks = 0;

  function build(route) {
    if (!route || route.ids.length < 2) return false;
    let expanded = false;
    for (let i = 1; i < route.ids.length; i++) {
      const key = pairKey(route.ids[i - 1], route.ids[i]);
      if (!corridors.has(key)) expanded = true;
      corridors.add(key);
    }
    if (!expanded) return false;
    graph.path(route.ids.map(i => lattice.points[i]), 'arterial');
    investments++;
    return true;
  }

  // Establish an initial least-cost connected inter-center network. Later
  // construction depends on assigned trips and capacity rather than this tree.
  const connected = new Set(centers.slice(0, 1));
  while (connected.size < centers.length) {
    const possible = pairs.filter(({ a, b }) => connected.has(a) !== connected.has(b))
      .sort((x, y) => x.length / x.demand ** 0.35 - y.length / y.demand ** 0.35);
    let joined = false;
    for (const { a, b } of possible) {
      const route = lattice.find(a.id, b.id, edge => edge.cost * (corridors.has(edge.key) ? 0.67 : 1));
      if (!route) continue;
      build(route);
      connected.add(a);
      connected.add(b);
      joined = true;
      break;
    }
    if (!joined) break;
  }

  for (const center of centers) {
    let region = rectangle(0, 0, terrain.width, terrain.height);
    for (const other of centers) {
      if (other === center) continue;
      const normal = sub(other.p, center.p);
      const divider = dot(mix(center.p, other.p, 0.5), normal);
      region = clip(region, normal, divider);
    }
    center.region = region;
    const s = settings.localSpacing;
    const n = Math.max(2, Math.floor(terrain.span / (s * 3.1)));
    for (let k = -n; k <= n; k++) for (let i = 0; i < 2; i++) {
      if (!k && i === 0) continue;
      center.fronts.push({ k, bearing: center.heading + i * Math.PI / 2, done: false });
    }
    center.fronts.sort((a, b) => Math.abs(a.k) - Math.abs(b.k));
  }

  function allocate() {
    const flows = new Map();
    const pressure = [];
    const capacity = settings.capacity;
    moved = 0;
    unsatisfied = 0;
    for (const pair of [...pairs].sort((a, b) => b.demand - a.demand)) {
      let demand = pair.demand * settings.demand / 100 * (0.48 + ticks / 19);
      for (let attempt = 0; attempt < 4 && demand > 0.001; attempt++) {
        const path = lattice.find(pair.a.id, pair.b.id, edge =>
          corridors.has(edge.key) && (flows.get(edge.key) ?? 0) < capacity - 0.001 ? edge.cost : Infinity);
        if (!path) break;
        const keys = path.ids.slice(1).map((b, i) => pairKey(path.ids[i], b));
        const volume = Math.min(demand, ...keys.map(key => capacity - (flows.get(key) ?? 0)));
        for (const key of keys) flows.set(key, (flows.get(key) ?? 0) + volume);
        moved += volume;
        demand -= volume;
      }
      unsatisfied += demand;
      if (demand > 0.05) pressure.push({ ...pair, unmet: demand });
    }

    // Evaluate residual routes against new building costs. Only one funded
    // addition can be made per tick, keeping local growth and trunk growth distinct.
    if (investments >= centers.length * 2 + 1) return;
    pressure.sort((a, b) => b.unmet - a.unmet);
    for (const pair of pressure.slice(0, 4)) {
      const route = lattice.find(pair.a.id, pair.b.id, edge =>
        corridors.has(edge.key)
          ? ((flows.get(edge.key) ?? 0) < capacity - 0.04 ? edge.cost * 0.72 : Infinity)
          : edge.cost * 1.52);
      if (!route || route.cost > pair.length * (1.65 + 0.45 * pair.unmet)) continue;
      const newLength = route.ids.slice(1).reduce((sum, b, i) => corridors.has(pairKey(route.ids[i], b))
        ? sum : sum + distance(lattice.points[route.ids[i]], lattice.points[b]), 0);
      if (newLength < Math.max(60, settings.localSpacing * 1.6)) continue;
      if (build(route)) break;
    }
  }

  function develop(center) {
    const spacing = settings.localSpacing;
    const reach = Math.min(terrain.span * 0.35, spacing * (1.9 + ticks * 0.115) * center.size);
    for (const front of center.fronts) {
      if (front.done || Math.abs(front.k) * spacing >= reach) continue;
      const origin = add(center.p, scale(direction(front.bearing + Math.PI / 2), front.k * spacing));
      const axis = direction(front.bearing);
      const bounds = clipLine(center.region, origin, front.bearing)[0];
      if (!bounds) continue;
      const [from, to] = bounds.map(p => dot(sub(p, origin), axis));
      const start = add(origin, scale(axis, Math.max(from, -reach)));
      const end = add(origin, scale(axis, Math.min(to, reach)));
      if (dot(sub(end, start), axis) < spacing) continue;
      const hits = graph.nearby(start, end).flatMap(edge => {
        const [a, b] = graph.pointsOf(edge);
        if (Math.abs(Math.sin(front.bearing - angle(a, b))) < 0.47) return [];
        const hit = cut(start, end, a, b);
        return hit ? [hit] : [];
      }).sort((a, b) => Math.abs(a.t - 0.5) - Math.abs(b.t - 0.5));
      if (!hits.length || !terrain.land(hits[0].p)) continue;
      const entry = hits[0].p;
      let success = false;
      for (const target of [start, end]) {
        let lo = 0, hi = 1;
        for (let i = 0; i < 14; i++) {
          const trial = (lo + hi) / 2;
          if (terrain.clear(entry, mix(entry, target, trial))) lo = trial;
          else hi = trial;
        }
        const finish = mix(entry, target, Math.max(0, lo - 0.16 / distance(entry, target)));
        if (distance(entry, finish) > spacing * 0.65) {
          const crossings = graph.nearby(entry, finish).flatMap(edge => {
            const [a, b] = graph.pointsOf(edge);
            const hit = cut(entry, finish, a, b);
            return hit && hit.t > 0.01 ? [{ ...hit, sine: Math.abs(Math.sin(front.bearing - angle(a, b))) }] : [];
          }).sort((a, b) => a.t - b.t);
          let limit = finish;
          let last = entry;
          for (const hit of crossings) {
            if (distance(hit.p, last) < 0.01) continue;
            if (hit.sine < 0.41 || distance(hit.p, last) < spacing * 0.24) { limit = last; break; }
            last = hit.p;
          }
          if (distance(entry, limit) > spacing * 0.6) {
            success = graph.insert(entry, limit, Math.abs(front.k) === 1 ? 'collector' : 'local') || success;
          }
        }
      }
      if (success) { front.done = true; return; }
    }
  }

  function step() {
    if (ticks >= TRAFFIC_TICKS) return false;
    ticks++;
    if (ticks % 2 === 1) allocate();
    for (const center of [...centers].sort((a, b) => b.size - a.size)) if (connected.has(center)) develop(center);
    return true;
  }

  return { step, status: () => ({ tick: ticks, limit: TRAFFIC_TICKS, centers: centers.map(c => c.p),
    investments, moved, unsatisfied }) };
}
