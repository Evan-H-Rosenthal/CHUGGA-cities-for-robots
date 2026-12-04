import { closestPoint, cross, distance, dot, mix, point, sub } from '../../streets/geometry.js';

export const EPS = 1e-5;
export const angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
export const headingDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const onSegment = (p, a, b) => distance(p, closestPoint(p, a, b)) < EPS;

export const sides = ring => ring.map((p, i) => [p, ring[(i + 1) % ring.length]]);

export function cut(a, b, c, d) {
  const u = sub(b, a);
  const v = sub(d, c);
  const det = cross(u, v);
  if (Math.abs(det) < EPS) return null;
  const delta = sub(c, a);
  const t = cross(delta, v) / det;
  const s = cross(delta, u) / det;
  const et = EPS / Math.max(EPS, distance(a, b));
  const es = EPS / Math.max(EPS, distance(c, d));
  return t >= -et && t <= 1 + et && s >= -es && s <= 1 + es
    ? { t: clamp(t, 0, 1), s: clamp(s, 0, 1), p: mix(a, b, clamp(t, 0, 1)) } : null;
}

export function contains(ring, p, boundary = true) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    if (onSegment(p, a, b)) return boundary;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function area(ring) {
  return sides(ring).reduce((sum, [a, b]) => sum + cross(a, b), 0) / 2;
}

export function clipLine(ring, origin, bearing) {
  const tangent = point(Math.cos(bearing), Math.sin(bearing));
  const hits = [];
  for (const [a, b] of sides(ring)) {
    const u = sub(a, origin), v = sub(b, origin);
    const left = cross(tangent, u), right = cross(tangent, v);
    if ((left <= 0 && right > 0) || (right <= 0 && left > 0)) hits.push(mix(a, b, left / (left - right)));
  }
  hits.sort((a, b) => dot(sub(a, origin), tangent) - dot(sub(b, origin), tangent));
  const result = [];
  for (let i = 1; i < hits.length; i++) {
    if (distance(hits[i - 1], hits[i]) > EPS && contains(ring, mix(hits[i - 1], hits[i], 0.5), false)) {
      result.push([hits[i - 1], hits[i]]);
    }
  }
  return result;
}

export function thickness(ring) {
  let minimum = Infinity;
  for (const [a, b] of sides(ring)) {
    const length = distance(a, b);
    if (length < EPS) continue;
    const offsets = ring.map(p => cross(sub(b, a), sub(p, a)) / length);
    minimum = Math.min(minimum, Math.max(...offsets) - Math.min(...offsets));
  }
  return minimum;
}
