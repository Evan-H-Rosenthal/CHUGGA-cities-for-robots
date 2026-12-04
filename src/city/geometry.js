import { add, direction, dot, mix, point, scale, sub } from '../streets/geometry.js';

export const CITY_SIZE = 1000;
export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
export const rectangle = (x, y, width, depth) => [
  point(x, y), point(x + width, y), point(x + width, y + depth), point(x, y + depth),
];

export function clip(polygon, normal, limit) {
  const result = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const da = dot(a, normal) - limit;
    const db = dot(b, normal) - limit;
    if (da <= 0) result.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) result.push(mix(a, b, da / (da - db)));
  }
  return result;
}

export function coordinates(origin, angle, side = 1) {
  const u = direction(angle);
  const v = point(-u.y * side, u.x * side);
  return {
    toWorld: ({ x, y }) => add(origin, add(scale(u, x), scale(v, y))),
    toLocal: p => {
      const offset = sub(p, origin);
      return point(dot(offset, u), dot(offset, v));
    },
  };
}

export function horizontalSpan(polygon, y) {
  const xs = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (Math.abs(a.y - y) < 1e-7) xs.push(a.x);
    if ((a.y < y && b.y > y) || (b.y < y && a.y > y)) {
      xs.push(mix(a, b, (y - a.y) / (b.y - a.y)).x);
    }
  }
  return xs.length ? [Math.min(...xs), Math.max(...xs)] : null;
}

// Fit a rectangle inside a convex polygon. The common span at its front
// and back keeps the entire rectangle inside, including its side edges.
export function fitRectangle(polygon, front, maxDepth = Infinity) {
  let best = null;
  const first = horizontalSpan(polygon, front);
  if (!first) return null;
  const last = Math.min(front + maxDepth, Math.max(...polygon.map(p => p.y)) - 0.01);
  for (let back = Math.min(front + 24, last); back <= last; back = Math.min(back + 8, last)) {
    const span = horizontalSpan(polygon, back);
    if (!span) break;
    const x = Math.max(first[0], span[0]) + 5;
    const width = Math.min(first[1], span[1]) - 5 - x;
    const depth = back - front;
    if (width > 0 && depth > 0 && (!best || width * depth > best.width * best.depth)) {
      best = { x, y: front, width, depth };
    }
    if (back === last) break;
  }
  return best;
}

export function bounds(polygon) {
  return {
    left: Math.min(...polygon.map(p => p.x)),
    right: Math.max(...polygon.map(p => p.x)),
    front: Math.min(...polygon.map(p => p.y)),
    back: Math.max(...polygon.map(p => p.y)),
  };
}
