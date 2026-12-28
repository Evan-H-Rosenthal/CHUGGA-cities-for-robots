import { seededRandom } from '../../src/engine/geometry/street-vectors.js';
import { roadGrowth } from './growth.js';
import { hierarchicalGrid } from './hierarchicalGrid.js';
import { hierarchicalGrowth, tensorGuidedGrowth } from './hierarchicalGrowth.js';
import { mixed } from './mixed.js';
import { subdivision } from './subdivision.js';
import { tensorFields } from './tensor.js';
import { voronoi } from './voronoi.js';

// Generators return centerlines in meters, optionally with a road type and terminal bulb.
export const algorithms = [
  { id: 'tensor', label: 'Tensor Fields', generate: tensorFields },
  { id: 'growth', label: 'Constrained Road Growth', generate: roadGrowth },
  { id: 'subdivision', label: 'Recursive Subdivision', generate: subdivision },
  { id: 'voronoi', label: 'Voronoi', generate: voronoi },
  { id: 'mixed', label: 'Mixed', generate: mixed },
  { id: 'hierarchical-grid', label: 'Hierarchical Grid', generate: hierarchicalGrid },
  { id: 'hierarchical-growth', label: 'Hierarchical Constrained Growth', generate: hierarchicalGrowth },
  { id: 'tensor-growth', label: 'Tensor-Guided Road Growth', generate: tensorGuidedGrowth },
];

export function generateStreets(algorithm, seed) {
  return algorithm.generate(seededRandom(seed));
}
