import { distance, dot, mix, point, SIZE, sub } from '../../src/engine/geometry/street-vectors.js';

export function voronoi(random, columns = 7) {
  const interval = SIZE / columns;
  const sites = [];
  for (let row = 0; row < columns; row++) {
    for (let col = 0; col < columns; col++) {
      sites.push(point(
        (col + 0.12 + 0.76 * random()) * interval,
        (row + 0.12 + 0.76 * random()) * interval,
      ));
    }
  }

  const streets = [];
  // Find each shared cell edge directly on the bisector of its two sites.
  // Clip its parameter interval against the square and every other site's half-plane.
  for (let i = 0; i < sites.length; i++) {
    for (let j = i + 1; j < sites.length; j++) {
      const a = sites[i];
      const b = sites[j];
      const center = mix(a, b, 0.5);
      const delta = sub(b, a);
      const tangent = point(-delta.y, delta.x);
      let low = -Infinity;
      let high = Infinity;

      function clip(normal, edge) {
        const slope = dot(normal, tangent);
        const remaining = dot(normal, sub(edge, center));
        if (slope > 1e-9) high = Math.min(high, remaining / slope);
        else if (slope < -1e-9) low = Math.max(low, remaining / slope);
        else if (remaining < -1e-9) high = -Infinity;
      }

      clip(point(-1, 0), point(0, 0));
      clip(point(1, 0), point(SIZE, 0));
      clip(point(0, -1), point(0, 0));
      clip(point(0, 1), point(0, SIZE));

      for (let k = 0; k < sites.length && low < high; k++) {
        if (k !== i && k !== j) clip(sub(sites[k], a), mix(a, sites[k], 0.5));
      }
      if (high <= low) continue;

      const at = t => point(
        Math.min(SIZE, Math.max(0, center.x + t * tangent.x)),
        Math.min(SIZE, Math.max(0, center.y + t * tangent.y)),
      );
      const edge = [at(low), at(high)];
      if (distance(...edge) > 1e-6) streets.push(edge);
    }
  }
  return streets;
}
