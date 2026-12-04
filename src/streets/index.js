import { seededRandom } from './geometry.js';
import { roadGrowth } from './growth.js';
import { mixed } from './mixed.js';
import { subdivision } from './subdivision.js';
import { tensorFields } from './tensor.js';
import { voronoi } from './voronoi.js';

// Generators take a seeded random function and return street centerline polylines in meters.
export const algorithms = [
  { id: 'tensor', label: 'Tensor Fields', generate: tensorFields },
  { id: 'growth', label: 'Constrained Road Growth', generate: roadGrowth },
  { id: 'subdivision', label: 'Recursive Subdivision', generate: subdivision },
  { id: 'voronoi', label: 'Voronoi', generate: voronoi },
  { id: 'mixed', label: 'Mixed', generate: mixed },
];

export function generateStreets(algorithm, seed) {
  return algorithm.generate(seededRandom(seed));
}
