import { distance, seededRandom } from '../../src/engine/geometry/street-vectors.js';
import { adaptiveStreets } from './adaptive.js';
import { clamp } from '../../src/engine/geometry/urban-geometry.js';
import { roadGraph } from './graph.js';
import { urbanTensor } from './tensorGrowth.js';
import { createTerrain } from './terrain.js';
import { trafficGrowth } from './traffic.js';

export const worldLimits = [350, 1600];
const parameter = (key, label, min, max, initial) => ({ key, label, min, max, initial });
export const urbanExperiments = [
  { id: 'urban-tensor', label: 'Urban Tensor-Guided Road Growth', parameters: [
    parameter('spacing', 'Street spacing (m)', 42, 100, 62),
    parameter('regions', 'Grid orientations', 1, 3, 2),
    parameter('radial', 'Radial influence (%)', 0, 100, 24),
    { key: 'diagonal', label: 'Diagonal avenue', initial: true },
  ] },
  { id: 'urban-adaptive', label: 'Adaptive Hierarchical Street Generation', parameters: [
    parameter('primarySpacing', 'Primary spacing (m)', 100, 300, 190),
    parameter('localSpacing', 'Local spacing (m)', 38, 95, 55),
    parameter('terrainWeight', 'Grade penalty', 0, 180, 85),
    parameter('snap', 'Junction snap (m)', 3, 15, 8),
  ] },
  { id: 'urban-traffic', label: 'Traffic-Driven Urban Road Growth', iterative: true, parameters: [
    parameter('centers', 'Development centers', 3, 7, 5),
    parameter('demand', 'Demand multiplier (%)', 30, 220, 100),
    parameter('capacity', 'Corridor capacity', 1, 8, 2),
    parameter('localSpacing', 'Local spacing (m)', 40, 95, 56),
  ] },
];

const generators = {
  'urban-tensor': urbanTensor,
  'urban-adaptive': adaptiveStreets,
  'urban-traffic': trafficGrowth,
};

export function urbanDefaults(experiment) {
  return { width: 500, height: 500, terrain: 'coast',
    ...Object.fromEntries(experiment.parameters.map(({ key, initial }) => [key, initial])) };
}

export function createUrbanSimulation(id, seed, settings = {}) {
  const experiment = urbanExperiments.find(entry => entry.id === id);
  if (!experiment) throw new Error('Unknown urban experiment');
  const defaults = urbanDefaults(experiment);
  const bound = (value, min, max, fallback) => Number.isFinite(value) ? clamp(Math.round(value), min, max) : fallback;
  const width = bound(settings.width, ...worldLimits, defaults.width);
  const height = bound(settings.height, ...worldLimits, defaults.height);
  const geography = ['plain', 'park', 'coast'].includes(settings.terrain) ? settings.terrain : defaults.terrain;
  const options = Object.fromEntries(experiment.parameters.map(({ key, min, max, initial }) =>
    [key, typeof initial === 'boolean' ? (typeof settings[key] === 'boolean' ? settings[key] : initial)
      : bound(settings[key], min, max, initial)]));
  const terrain = createTerrain(width, height, seededRandom(seed + ':urban-terrain'), geography);
  const graph = roadGraph(terrain);
  const result = generators[id](graph, terrain, seededRandom(seed + ':' + id), options);

  function snapshot() {
    const faces = graph.faces();
    const blocks = faces.filter(face => !face.reserved && face.area >= 260 && face.width >= 12);
    const lengths = { arterial: 0, collector: 0, local: 0 };
    const nodes = [];
    const remap = new Map();
    function activeNode(id) {
      if (!remap.has(id)) {
        remap.set(id, nodes.length);
        nodes.push(graph.nodes[id]);
      }
      return remap.get(id);
    }
    const roads = [...graph.edges.values()].map(({ a, b, type }) => {
      lengths[type] += distance(graph.nodes[a], graph.nodes[b]);
      return { a: activeNode(a), b: activeNode(b), type };
    });
    return {
      width, height, seed, nodes, roads, blocks, lengths,
      masks: terrain.masks.map(({ kind, ring }) => ({ kind, ring })),
      components: graph.components().length, residual: faces.length - blocks.length,
      status: result.status?.() ?? result,
    };
  }
  return { step: result.step, snapshot, graph, terrain };
}
