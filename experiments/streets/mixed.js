import { point, SIZE } from '../../src/engine/geometry/street-vectors.js';
import { subdivide } from './subdivision.js';
import { tensorFields } from './tensor.js';
import { voronoi } from './voronoi.js';

export function mixed(random) {
  const { streets, blocks } = subdivide(random, 2, 110);
  const fillers = [
    seed => voronoi(seed, 4),
    tensorFields,
    seed => subdivide(seed, 4, 78).streets,
  ];
  const first = Math.floor(random() * fillers.length);
  for (const [i, block] of blocks.entries()) {
    const fill = fillers[(i + first) % fillers.length];
    for (const line of fill(random)) {
      streets.push(line.map(p => point(
        block.x + p.x / SIZE * block.width,
        block.y + p.y / SIZE * block.height,
      )));
    }
  }
  return streets;
}
