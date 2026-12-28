import { point, SIZE } from '../geometry/street-vectors.js';

// Pavement and sidewalk dimensions in meters. Sidewalk width is per side.
export const roadTypes = {
  local: { width: 7, sidewalk: 1.5 },
  collector: { width: 11, sidewalk: 2 },
  arterial: { width: 17, sidewalk: 2.5 },
  highway: { width: 25, sidewalk: 0 },
};

export function highway(random) {
  const west = 200 + 100 * random();
  const east = 200 + 100 * random();
  return { type: 'highway', points: [point(0, west), point(SIZE, east)] };
}
