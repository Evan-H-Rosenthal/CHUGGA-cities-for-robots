import { distance, mix, point } from '../../src/engine/geometry/street-vectors.js';
import { bounds, clamp, coordinates, fitRectangle, horizontalSpan, rectangle } from '../../src/engine/geometry/lot-geometry.js';

export const neighborhoodDefaults = { curvature: 8, variation: 15, spacing: 56, pattern: 'mixed' };

// Evaluate a blend of neighborhood basis tensors at the planning point.
function neighborhoodHeading(block, neighbors, variation) {
  const center = block.frame.toWorld(point(block.center, 65));
  let xx = 0;
  let xy = 0;
  for (const neighbor of neighbors) {
    const heading = neighbor.orientation * variation * Math.PI / 180;
    const weight = neighbor === block ? 1 : 0.3 * Math.exp(-distance(center,
      neighbor.frame.toWorld(point(neighbor.center, 65))) / 110);
    xx += weight * Math.cos(2 * heading);
    xy += weight * Math.sin(2 * heading);
  }
  return Math.atan2(xy, xx) * 0.5;
}

// Replace only corners with tangent quadratic curves. Straight runs stay straight.
export function rounded(points, radius) {
  const result = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [previous, corner, next] = points.slice(i - 1, i + 2);
    const cut = Math.min(radius, distance(previous, corner) / 3, distance(corner, next) / 3);
    if (!cut) {
      result.push(corner);
      continue;
    }
    const entry = mix(corner, previous, cut / distance(previous, corner));
    const exit = mix(corner, next, cut / distance(corner, next));
    for (let step = 0; step <= 8; step++) {
      const t = step / 8;
      result.push(mix(mix(entry, corner, t), mix(corner, exit, t), t));
    }
  }
  return [...result, points.at(-1)];
}

export function residential(block, neighbors, random, approach, options) {
  const tensor = approach === 'neighborhood-tensor';
  const spacing = tensor ? options.spacing : 55;
  const radius = tensor ? options.curvature : 8 + 4 * random();
  const pattern = tensor && options.pattern !== 'mixed' ? options.pattern : block.pattern;
  const angle = tensor ? neighborhoodHeading(block, neighbors, options.variation) : block.heading;
  const frame = coordinates(block.frame.toWorld(point(block.center, 0)), angle, block.side);
  const polygon = block.polygon.map(p => frame.toLocal(block.frame.toWorld(p)));
  const available = bounds(polygon);
  const front = Math.max(29, available.front + 18);
  const layout = fitRectangle(polygon, front + 4, 260);
  const roads = [];
  const features = [];
  if (!layout || layout.width < 35 || layout.depth < 58) return { roads, features };

  const leftMargin = layout.width >= 83 ? 19 : 8;
  const rightMargin = leftMargin;
  const gap = Math.min(spacing, layout.width - leftMargin - rightMargin);
  const left = layout.x + (layout.width - gap) / 2;
  const right = left + gap;
  const y0 = layout.y + 9;
  const terminalSpace = pattern === 'grid' ? 14 : 36;
  const y1 = layout.y + layout.depth - terminalSpace;
  if (y1 - y0 < 28) return { roads, features };

  const [frontLeft, frontRight] = horizontalSpan(block.polygon, 0);
  const portal = block.frame.toLocal(frame.toWorld(point(left, 0)));
  const entrance = block.frame.toWorld(point(clamp(portal.x, frontLeft + 14, frontRight - 14), 0));
  const approachPoint = frame.toWorld(point(left, y0 - 13));
  const collector = rounded([entrance, approachPoint, frame.toWorld(point(left, y1))],
    Math.min(radius, 6));
  roads.push({ type: 'collector', points: collector });

  function local(points, { curve = 0, culDeSac = false } = {}) {
    roads.push({ type: 'local', points: rounded(points.map(frame.toWorld), curve), culDeSac });
  }

  const rungs = [y0];
  const interval = spacing * (pattern === 'grid' ? 0.88 : pattern === 'courts' ? 1.6 : 1.2);
  const blocks = Math.max(1, Math.round((y1 - y0) / interval));
  for (let i = 1; i < blocks; i++) rungs.push(y0 + (y1 - y0) * i / blocks);
  rungs.push(y1);
  local([point(left, y0), point(right, y0), point(right, y1), point(left, y1)], { curve: radius });
  for (const y of rungs.slice(1, -1)) local([point(left, y), point(right, y)]);

  if (pattern !== 'grid') {
    const tail = Math.min(layout.y + layout.depth - 10, y1 + 22 + 4 * random());
    const start = clamp((left + right) / 2, left + 7, right - 7);
    local([point(start, y1), point(start, tail)], { culDeSac: true });
    if (pattern === 'courts' && layout.width > gap + 50) {
      const side = left - layout.x > layout.x + layout.width - right ? -1 : 1;
      const x = side === -1 ? left : right;
      const y = (y0 + rungs[1]) / 2;
      local([point(x, y), point(x + side * 18, y)], { culDeSac: true });
    }
  }

  function houseRow(from, to, roadX, side, sidewalk) {
    if (to - from > 29) {
      const cut = (from + to) / 2 + (random() - 0.5) * 3;
      houseRow(from, cut, roadX, side, sidewalk);
      houseRow(cut, to, roadX, side, sidewalk);
      return;
    }
    if (to - from < 11) return;
    const depth = 8 + random() * 4;
    const length = Math.min(to - from - 4, 9 + 7 * random());
    const edge = roadX + side * (sidewalk + 4 + random() * 2);
    const center = (from + to) / 2;
    const x = side < 0 ? edge - depth : edge;
    features.push({
      kind: 'residential-building',
      polygon: rectangle(x, center - length / 2, depth, length).map(frame.toWorld),
    }, {
      kind: 'walk', width: 1.4,
      points: [point(roadX + side * sidewalk, center), point(edge, center)].map(frame.toWorld),
    });
  }

  for (let i = 1; i < rungs.length; i++) {
    const from = rungs[i - 1] + Math.max(radius, 8) + 3;
    const to = rungs[i] - Math.max(radius, 8) - 3;
    if (gap >= 47) houseRow(from, to, left, 1, 6.5);
    if (gap >= 25) houseRow(from, to, right, -1, 4.25);
  }

  return { roads, features };
}
