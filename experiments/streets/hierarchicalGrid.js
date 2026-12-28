import { dot, mix, point, direction, SIZE, sub } from '../../src/engine/geometry/street-vectors.js';
import { highway } from '../../src/engine/roads/street-hierarchy.js';

function split(polygon, normal, offset) {
  const below = [];
  const above = [];
  const crossings = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const da = dot(a, normal) - offset;
    const db = dot(b, normal) - offset;
    if (da <= 0) below.push(a);
    if (da >= 0) above.push(a);
    if (da === 0) crossings.push(a);
    if (da * db < 0) {
      const hit = mix(a, b, da / (da - db));
      crossings.push(hit);
      below.push(hit);
      above.push(hit);
    }
  }
  return { blocks: [below, above], points: crossings };
}

function extent(polygon, normal) {
  const projections = polygon.map(vertex => dot(vertex, normal));
  const start = Math.min(...projections);
  return { start, span: Math.max(...projections) - start };
}

export function hierarchicalGrid(random) {
  const trunk = highway(random);
  const roads = [trunk];
  const square = [point(0, 0), point(SIZE, 0), point(SIZE, SIZE), point(0, SIZE)];
  const slope = sub(trunk.points[1], trunk.points[0]);
  const normal = point(-slope.y, slope.x);
  let districts = split(square, normal, dot(trunk.points[0], normal)).blocks;

  const arterialAxis = direction((random() - 0.5) * 0.36);
  for (const position of [0.29, 0.71]) {
    const offset = dot(point(SIZE * position, SIZE / 2), arterialAxis);
    districts = districts.flatMap(district => {
      const { points, blocks } = split(district, arterialAxis, offset);
      if (points.length !== 2) return [district];
      roads.push({ type: 'arterial', points });
      return blocks;
    });
  }

  function subdivide(polygon, axis, depth) {
    if (depth === 4) return;
    const orientations = [direction(axis), direction(axis + Math.PI / 2)];
    const [first, second] = orientations.map(normal => ({ normal, ...extent(polygon, normal) }));
    const candidate = first.span * (0.8 + 0.4 * random()) >= second.span ? first : second;
    const minBlock = depth === 0 ? 52 : 34 + 11 * random();
    if (candidate.span < 2 * minBlock) return;
    const position = Math.max(minBlock, Math.min(candidate.span - minBlock,
      candidate.span * (0.35 + 0.3 * random())));
    const { points, blocks } = split(polygon, candidate.normal, candidate.start + position);
    roads.push({ type: depth === 0 ? 'collector' : 'local', points });
    for (const block of blocks) subdivide(block, axis + (random() - 0.5) * 0.14, depth + 1);
  }

  for (const district of districts) subdivide(district, (random() - 0.5) * 0.95, 0);
  return roads;
}
