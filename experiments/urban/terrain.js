import { distance, mix, point } from '../../src/engine/geometry/street-vectors.js';
import { contains, cut, EPS, sides } from '../../src/engine/geometry/urban-geometry.js';

export function createTerrain(width, height, random, geography) {
  const masks = [];
  const span = Math.min(width, height);
  const phase = random() * 6.28;
  const coastSide = Math.floor(random() * 4);
  const coastTransform = (u, v) => [
    point(u * width, v * height), point(v * width, u * height),
    point((1 - u) * width, v * height), point(v * width, (1 - u) * height),
  ][coastSide];
  if (geography === 'coast') {
    const shore = Array.from({ length: 19 }, (_, i) => {
      const v = i / 18;
      return coastTransform(0.15 + 0.076 * Math.sin(v * 6 + phase) + 0.025 * Math.sin(v * 12 + phase), v);
    });
    masks.push({ kind: 'water', ring: [coastTransform(0, 0), ...shore, coastTransform(0, 1)] });
  }
  if (geography !== 'plain') {
    const hub = point((0.38 + 0.24 * random()) * width, (0.36 + 0.28 * random()) * height);
    const rotation = random() * Math.PI;
    const rx = span * (0.060 + 0.023 * random());
    const ry = span * (0.044 + 0.021 * random());
    masks.push({ kind: 'park', ring: Array.from({ length: 10 }, (_, i) => {
      const theta = i * Math.PI / 5;
      const x = rx * Math.cos(theta), y = ry * Math.sin(theta);
      return point(hub.x + x * Math.cos(rotation) - y * Math.sin(rotation),
        hub.y + x * Math.sin(rotation) + y * Math.cos(rotation));
    }) });
  }
  for (const mask of masks) {
    mask.sides = sides(mask.ring);
    mask.bounds = [Math.min(...mask.ring.map(p => p.x)), Math.min(...mask.ring.map(p => p.y)),
      Math.max(...mask.ring.map(p => p.x)), Math.max(...mask.ring.map(p => p.y))];
  }

  const domain = p => p.x >= -EPS && p.y >= -EPS && p.x <= width + EPS && p.y <= height + EPS;
  const land = p => domain(p) && !masks.some(({ ring }) => contains(ring, p, false));

  function clear(a, b) {
    if (!domain(a) || !domain(b)) return false;
    return !masks.some(({ ring, sides, bounds: [x0, y0, x1, y1] }) => {
      if (Math.max(a.x, b.x) < x0 || Math.min(a.x, b.x) > x1 ||
          Math.max(a.y, b.y) < y0 || Math.min(a.y, b.y) > y1) return false;
      const hits = [0, 1];
      const margin = EPS / Math.max(EPS, distance(a, b));
      for (const [c, d] of sides) {
        const hit = cut(a, b, c, d);
        if (hit && hit.t > margin && hit.t < 1 - margin) hits.push(hit.t);
      }
      hits.sort((a, b) => a - b);
      return hits.some((t, i) => i > 0 && contains(ring, mix(a, b, (t + hits[i - 1]) / 2), false));
    });
  }

  const hills = Array.from({ length: 4 }, () => ({
    p: point(random() * width, random() * height),
    radius: span * (0.10 + random() * 0.18), height: span * (0.018 + random() * 0.065),
  }));
  const elevation = p => hills.reduce((z, h) => z + h.height * Math.exp(-((distance(p, h.p) / h.radius) ** 2)), 0);
  return { width, height, span, masks, land, clear, elevation };
}
