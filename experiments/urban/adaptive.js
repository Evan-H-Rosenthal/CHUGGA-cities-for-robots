import { add, distance, dot, direction, mix, point, scale } from '../../src/engine/geometry/street-vectors.js';
import { angle, clipLine, contains, cut, onSegment, sides } from '../../src/engine/geometry/urban-geometry.js';
import { routeLattice } from './routing.js';

function orientedCuts(graph, terrain, face, bearing, spacing, snap) {
  const axis = direction(bearing + Math.PI / 2);
  const offsets = face.ring.map(p => dot(p, axis));
  const min = Math.min(...offsets);
  const max = Math.max(...offsets);
  const count = Math.round((max - min) / spacing);
  if (count < 2) return;
  for (let i = 1; i < count; i++) {
    const anchor = scale(axis, min + (max - min) * i / count);
    for (const [a, b] of clipLine(face.ring, anchor, bearing)) {
      if (distance(a, b) < spacing * 0.6 || !terrain.clear(a, b)) continue;
      // Prefer nearby boundary junctions; otherwise let insertion split the boundary edge.
      const snapPoint = p => {
        const endpoints = new Set(graph.nearby(p, p, snap).flatMap(edge => [edge.a, edge.b]));
        const best = [...endpoints].map(id => graph.nodes[id]).filter(candidate =>
          distance(p, candidate) < snap && sides(face.ring).some(([c, d]) => onSegment(candidate, c, d)))
          .sort((a, b) => distance(p, a) - distance(p, b));
        return best[0] ?? p;
      };
      const c = snapPoint(a), d = snapPoint(b);
      const boundary = sides(face.ring);
      if (distance(c, d) < spacing * 0.6 || !terrain.clear(c, d) ||
          !contains(face.ring, mix(c, d, 0.5), false) || boundary.some(([x, y]) => {
            const hit = cut(c, d, x, y);
            return hit && hit.t > 0.00001 && hit.t < 0.99999;
          })) continue;
      graph.insert(c, d, 'local');
    }
  }
}

export function adaptiveStreets(graph, terrain, random, settings) {
  const spacing = settings.primarySpacing;
  const lattice = routeLattice(terrain, 22, settings.terrainWeight);
  const positions = (length, inset) => {
    const n = Math.max(2, Math.round((length - 2 * inset) / spacing));
    return Array.from({ length: n + 1 }, (_, i) => inset + (length - 2 * inset) * i / n);
  };
  const xs = positions(terrain.width, 20 + 22 * random());
  const ys = positions(terrain.height, 20 + 22 * random());
  const anchors = ys.map(y => xs.map(x => {
    const offset = point((random() - 0.5) * spacing * 0.12, (random() - 0.5) * spacing * 0.12);
    const p = add(point(x, y), offset);
    if (terrain.land(p)) return p;
    // Keep land anchors near the nominal alignment rather than forcing roads through barriers.
    for (let delta = 12; delta <= spacing * 0.38; delta += 12) {
      for (const q of [point(p.x + delta, p.y), point(p.x, p.y + delta),
        point(p.x - delta, p.y), point(p.x, p.y - delta)]) if (terrain.land(q)) return q;
    }
    return null;
  }));

  for (const [row, line] of anchors.entries()) for (const [col, from] of line.entries()) {
    if (!from) continue;
    for (const to of [line[col + 1], anchors[row + 1]?.[col]]) {
      if (!to || distance(from, to) < 25) continue;
      const path = lattice.primary(from, to);
      if (path) graph.path(path, 'arterial');
    }
  }
  graph.largest();
  const primaryFaces = graph.faces();
  for (const face of primaryFaces) {
    const [a, b] = sides(face.ring).sort((a, b) => distance(...b) - distance(...a))[0];
    const bearing = angle(a, b);
    orientedCuts(graph, terrain, face, bearing, settings.localSpacing, settings.snap);
    orientedCuts(graph, terrain, face, bearing + Math.PI / 2, settings.localSpacing * 1.28, settings.snap);
  }
  return { regions: primaryFaces.length };
}
