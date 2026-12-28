import {
  add, boundaryPoint, closestPoint, direction, distance, dot, inside, point, scale, SIZE, TAU,
} from '../../src/engine/geometry/street-vectors.js';

const STEP = 7;
const SPACING = 32;

export function createTensorField(random) {
  const angle = (random() - 0.5) * 1.1;
  const phase = random() * TAU;
  const center = point(120 + 260 * random(), 120 + 260 * random());
  // Blend grid and radial basis tensors in doubled-angle coordinates.
  // The traceless symmetric matrix is [[xx, xy], [xy, -xx]].
  return function eigenvector(p, family, previous) {
    const radius = distance(p, center);
    const radial = Math.atan2(p.y - center.y, p.x - center.x);
    const grid = angle + 0.37 * Math.sin(p.y / 115 + phase) + 0.24 * Math.sin(p.x / 135);
    const weight = (radius / 95) * Math.exp(1 - radius / 95) * 1.55;
    const xx = Math.cos(2 * grid) + weight * Math.cos(2 * radial);
    const xy = Math.sin(2 * grid) + weight * Math.sin(2 * radial);
    if (Math.hypot(xx, xy) < 0.035) return null;
    const vector = direction(0.5 * Math.atan2(xy, xx) + family * Math.PI / 2);
    return previous && dot(vector, previous) < 0 ? scale(vector, -1) : vector;
  };
}

export function tensorFields(random) {
  const eigenvector = createTensorField(random);
  const families = [[], []];
  const streets = [];

  function nearFamily(p, family, clearance) {
    return families[family].some(line => line.some((end, i) =>
      i > 0 && distance(p, closestPoint(p, line[i - 1], end)) < clearance));
  }

  function trace(seed, family, heading) {
    const path = [seed];
    for (let i = 0; i < 155; i++) {
      const current = path.at(-1);
      const tangent = eigenvector(current, family, heading);
      if (!tangent) break;
      // Midpoint integration with sign continuity through eigenvector flips.
      heading = eigenvector(add(current, scale(tangent, STEP / 2)), family, tangent);
      if (!heading) break;
      const proposed = add(current, scale(heading, STEP));
      const next = boundaryPoint(current, proposed);
      if (distance(current, next) < 0.01 || nearFamily(next, family, 0.56 * SPACING)) break;
      if (i > 8 && distance(seed, next) < STEP) {
        path.push(seed);
        break;
      }
      if (i > 8 && path.slice(1, -6).some(p => distance(p, next) < STEP * 0.8)) break;
      path.push(next);
      if (!inside(proposed)) break;
    }
    return path;
  }

  function plant(seed, family, queue) {
    if (nearFamily(seed, family, SPACING)) return;
    const heading = eigenvector(seed, family);
    if (!heading) return;
    const forward = trace(seed, family, heading);
    const line = forward.length > 3 && forward.at(-1) === seed
      ? forward
      : [...trace(seed, family, scale(heading, -1)).reverse().slice(0, -1), ...forward];
    if (line.length < 5) return;
    families[family].push(line);
    streets.push(line);
    // Seed the other family on this streamline so the two networks intersect.
    for (let i = 3; i < line.length - 2; i += 8) {
      queue.push({ seed: line[i], family: 1 - family });
    }
  }

  const initial = point(SIZE * 0.5, SIZE * 0.5);
  const queue = [{ seed: initial, family: 0 }, { seed: initial, family: 1 }];
  for (let y = 25; y < SIZE; y += 48) {
    for (let x = 25; x < SIZE; x += 48) {
      const seed = point(x + 14 * (random() - 0.5), y + 14 * (random() - 0.5));
      queue.push({ seed, family: 0 }, { seed, family: 1 });
    }
  }
  // Process intersection seeds before moving to the next area of the fallback grid.
  for (const { seed, family } of queue) {
    const crossings = [{ seed, family }];
    for (const next of crossings) plant(next.seed, next.family, crossings);
  }
  return streets;
}
