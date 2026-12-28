export const SIZE = 500;
export const TAU = 2 * Math.PI;
export const point = (x, y) => ({ x, y });
export const add = (a, b) => point(a.x + b.x, a.y + b.y);
export const sub = (a, b) => point(a.x - b.x, a.y - b.y);
export const scale = (p, k) => point(p.x * k, p.y * k);
export const mix = (a, b, t) => add(a, scale(sub(b, a), t));
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const cross = (a, b) => a.x * b.y - a.y * b.x;
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const direction = angle => point(Math.cos(angle), Math.sin(angle));
export const inside = p => p.x >= 0 && p.x <= SIZE && p.y >= 0 && p.y <= SIZE;

export function seededRandom(seed) {
  let state = 2166136261;
  for (const character of seed) {
    state = Math.imul(state ^ character.codePointAt(0), 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), state | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  };
}

export function boundaryPoint(a, b) {
  const factors = [1];
  if (b.x < 0) factors.push(-a.x / (b.x - a.x));
  if (b.x > SIZE) factors.push((SIZE - a.x) / (b.x - a.x));
  if (b.y < 0) factors.push(-a.y / (b.y - a.y));
  if (b.y > SIZE) factors.push((SIZE - a.y) / (b.y - a.y));
  const hit = mix(a, b, Math.min(...factors));
  return point(Math.max(0, Math.min(SIZE, hit.x)), Math.max(0, Math.min(SIZE, hit.y)));
}

export function intersection(a, b, c, d) {
  const ab = sub(b, a);
  const cd = sub(d, c);
  const denominator = cross(ab, cd);
  if (Math.abs(denominator) < 1e-8) return null;
  const offset = sub(c, a);
  const t = cross(offset, cd) / denominator;
  const u = cross(offset, ab) / denominator;
  if (t <= 1e-7 || t > 1 + 1e-7 || u < -1e-7 || u > 1 + 1e-7) return null;
  return mix(a, b, Math.min(t, 1));
}

export function closestPoint(p, a, b) {
  const delta = sub(b, a);
  const lengthSquared = dot(delta, delta);
  if (!lengthSquared) return a;
  const t = dot(sub(p, a), delta) / lengthSquared;
  return mix(a, b, Math.max(0, Math.min(1, t)));
}
