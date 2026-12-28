import { add, closestPoint, direction, distance, mix, point, scale } from '../../src/engine/geometry/street-vectors.js';
import { angle, clamp, cut, headingDelta, sides } from '../../src/engine/geometry/urban-geometry.js';

function tensorDirection(terrain, sites, center, settings, p, previous) {
  let xx = 0, xy = 0;
  function basis(theta, weight) {
    xx += weight * Math.cos(2 * theta);
    xy += weight * Math.sin(2 * theta);
  }
  for (const site of sites) {
    basis(site.theta, Math.exp(-((distance(p, site.p) / (terrain.span * 0.38)) ** 2)));
  }
  const r = distance(center, p) / terrain.span;
  if (settings.radial && r > 0.012) {
    basis(angle(center, p), settings.radial * 0.014 * Math.exp(-((r / 0.30) ** 2)) * Math.min(1, r / 0.10));
  }
  if (settings.regions > 1 || settings.radial) for (const mask of terrain.masks) {
    let nearest;
    let gap = terrain.span * 0.19;
    for (const [a, b] of sides(mask.ring)) {
      const d = distance(p, closestPoint(p, a, b));
      if (d < gap) { gap = d; nearest = angle(a, b); }
    }
    if (nearest !== undefined) basis(nearest, 0.6 * Math.exp(-gap / (terrain.span * 0.075)));
  }
  if (Math.hypot(xx, xy) < 0.02) return previous;
  const axis = Math.atan2(xy, xx) / 2;
  const options = Array.from({ length: 4 }, (_, i) => headingDelta(previous, axis + i * Math.PI / 2));
  const turn = options.sort((a, b) => Math.abs(a) - Math.abs(b))[0];
  return previous + clamp(turn * 0.55, -0.20, 0.20);
}

export function urbanTensor(graph, terrain, random, settings) {
  const spacing = settings.spacing;
  const central = Array.from({ length: 40 }, () =>
    point((0.34 + random() * 0.32) * terrain.width, (0.34 + random() * 0.32) * terrain.height)).find(terrain.land);
  if (!central) return {};
  const bearing = (random() - 0.5) * 0.48;
  const sites = [{ p: central, theta: bearing }];
  for (let i = 1; i < settings.regions; i++) {
    sites.push({
      p: point((i % 2 ? 0.77 : 0.24) * terrain.width, (0.23 + random() * 0.54) * terrain.height),
      theta: bearing + (i % 2 ? 1 : -1) * (0.29 + 0.20 * random()),
    });
  }
  const queues = [];
  const planted = [];
  const step = Math.min(12, spacing / 4);

  function trace(origin, heading, type, guide) {
    const road = [origin];
    const max = Math.ceil(Math.hypot(terrain.width, terrain.height) / step);
    let lastJunction = -100;
    for (let i = 0; i < max; i++) {
      const a = road.at(-1);
      if (guide) heading = tensorDirection(terrain, sites, central, settings, a, heading);
      let b = add(a, scale(direction(heading), step));
      if (!terrain.clear(a, b)) {
        let lo = 0, hi = 1;
        for (let n = 0; n < 12; n++) {
          const mid = (lo + hi) / 2;
          if (terrain.clear(a, mix(a, b, mid))) lo = mid;
          else hi = mid;
        }
        b = mix(a, b, Math.max(0, lo - 0.16 / step));
        if (distance(a, b) >= 3) road.push(b);
        break;
      }
      let stop = false;
      const close = graph.nearby(a, b, spacing * 0.55);
      for (const edge of close) {
        const [c, d] = graph.pointsOf(edge);
        const gap = distance(b, closestPoint(b, c, d));
        const separation = Math.abs(Math.sin(heading - angle(c, d)));
        const hit = cut(a, b, c, d);
        if (hit && hit.t > 1e-5 && separation > 0.42) {
          if (i - lastJunction < 2 && hit.t > 0.13 && hit.t < 0.87) stop = true;
          else lastJunction = i;
        } else if (guide && gap < spacing * 0.55 && separation < 0.39) {
          stop = true;
        }
      }
      if (stop) break;
      road.push(b);
    }
    if (road.length < 2 || (guide && distance(origin, road.at(-1)) < spacing * 0.52)) return;
    if (!graph.path(road, type)) return;
    let offset = spacing;
    for (let i = 1; i < road.length; i++) {
      const a = road[i - 1], b = road[i];
      const length = distance(a, b);
      while (offset <= length) {
        const p = mix(a, b, offset / length);
        const theta = angle(a, b) + Math.PI / 2;
        queues.push({ p, theta });
        offset += spacing;
      }
      offset -= length;
    }
  }

  for (let i = 0; i < 4; i++) trace(central, bearing + i * Math.PI / 2, 'arterial', false);
  if (settings.diagonal) {
    const theta = bearing + (0.55 + random() * 0.37) * (random() < 0.5 ? -1 : 1);
    trace(central, theta, 'arterial', false);
    trace(central, theta + Math.PI, 'arterial', false);
  }
  if (settings.radial >= 65) {
    trace(central, bearing + 2.16, 'collector', false);
    trace(central, bearing + 5.33, 'collector', false);
  }
  const limit = Math.ceil(terrain.width * terrain.height / spacing ** 2 * 6);
  for (let i = 0; i < queues.length && i < limit; i++) {
    const { p, theta } = queues[i];
    if (planted.some(entry => distance(entry.p, p) < spacing * 0.62 &&
      Math.abs(Math.sin(entry.theta - theta)) < 0.62)) continue;
    planted.push({ p, theta });
    const type = i % 7 === 0 ? 'collector' : 'local';
    trace(p, theta, type, true);
    trace(p, theta + Math.PI, type, true);
  }
  return { fieldRegions: sites.length };
}
