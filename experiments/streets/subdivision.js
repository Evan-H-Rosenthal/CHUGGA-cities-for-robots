import { point, SIZE } from '../../src/engine/geometry/street-vectors.js';

export function subdivide(random, maxDepth = 7, minBlock = 42) {
  const streets = [];
  const blocks = [];

  function split(block, depth) {
    const { x, y, width, height } = block;
    const vertical = width >= 2 * minBlock &&
      (height < 2 * minBlock || width / height > 1.35 ||
        (width / height >= 0.74 && random() < 0.5));
    const length = vertical ? width : height;
    if (depth === maxDepth || length < 2 * minBlock) {
      blocks.push(block);
      return;
    }

    const offset = Math.max(minBlock, Math.min(length - minBlock, length * (0.37 + 0.26 * random())));
    if (vertical) {
      streets.push([point(x + offset, y), point(x + offset, y + height)]);
      split({ x, y, width: offset, height }, depth + 1);
      split({ x: x + offset, y, width: width - offset, height }, depth + 1);
    } else {
      streets.push([point(x, y + offset), point(x + width, y + offset)]);
      split({ x, y, width, height: offset }, depth + 1);
      split({ x, y: y + offset, width, height: height - offset }, depth + 1);
    }
  }

  split({ x: 0, y: 0, width: SIZE, height: SIZE }, 0);
  return { streets, blocks };
}

export const subdivision = random => subdivide(random).streets;
