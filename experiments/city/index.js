import { point, seededRandom } from '../../src/engine/geometry/street-vectors.js';
import { commercialSite } from './commercial.js';
import { majorRoads, planDistricts } from './districts.js';
import { CITY_SIZE, coordinates, fitRectangle, horizontalSpan, rectangle } from '../../src/engine/geometry/lot-geometry.js';
import { neighborhoodDefaults, residential } from './residential.js';

export const cityExperiments = [
  { id: 'refined-growth', label: 'Refined Hierarchical Constrained Growth' },
  { id: 'neighborhood-tensor', label: 'Neighborhood-Based Tensor-Guided Growth' },
  { id: 'land-use', label: 'Land-Use-Driven Hierarchical Generation' },
  { id: 'commercial', label: 'Procedural Commercial Sites' },
];

function prepareBlock(block, index, random, approach) {
  if (approach === 'commercial' && index % 2 === 1) {
    const east = block.polygon[0].x > block.intersection;
    return {
      ...block,
      polygon: block.polygon.map(p => point(block.frontage + block.side * p.y, Math.abs(p.x - block.intersection))),
      frame: coordinates(point(block.intersection, 0), Math.PI / 2, east ? -1 : 1),
    };
  }

  const [left, right] = horizontalSpan(block.polygon, 0);
  const patterns = ['grid', 'loops', 'courts'];
  return {
    ...block,
    frame: coordinates(point(0, block.frontage), 0, block.side),
    center: (left + right) / 2,
    orientation: random() * 2 - 1,
    pattern: patterns[Math.floor(random() * patterns.length)],
  };
}

function parkPaths(block) {
  const fit = fitRectangle(block.polygon, 23, 205);
  if (!fit || fit.width < 26 || fit.depth < 25) return [];
  const x = fit.x + fit.width / 2;
  const y = fit.y + fit.depth * 0.28;
  const loop = rectangle(x - fit.width * 0.32, y, fit.width * 0.64, fit.depth * 0.56);
  return [
    [point(x, 9.75), point(x, y)],
    [...loop, loop[0]],
    [point(x, y), point(x, y + fit.depth * 0.56)],
  ].map(points => ({ kind: 'walk', width: 2, points: points.map(block.frame.toWorld) }));
}

export function generateCity(approach, seed, settings = {}) {
  const random = seededRandom(seed);
  const options = { ...neighborhoodDefaults, ...settings };
  const { roads, quadrants } = majorRoads(random);
  const blocks = planDistricts(quadrants, random, approach)
    .map((block, i) => prepareBlock(block, i, random, approach));
  const districts = [];
  const features = [];
  const neighborhoods = blocks.filter(block => block.use === 'residential');

  for (const [i, block] of blocks.entries()) {
    const district = {
      id: i, use: block.use, program: block.program,
      polygon: block.polygon.map(block.frame.toWorld),
    };
    districts.push(district);

    if (block.use === 'commercial') {
      features.push(...commercialSite(block, random));
    } else if (block.use === 'park') {
      features.push(...parkPaths(block));
    } else {
      const layout = residential(block, neighborhoods, random, approach, options);
      roads.push(...layout.roads);
      features.push(...layout.features);
    }
  }
  return { size: CITY_SIZE, roads, districts, features };
}
