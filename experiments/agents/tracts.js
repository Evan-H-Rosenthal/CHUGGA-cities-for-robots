import { point, seededRandom } from '../../src/engine/geometry/street-vectors.js';
import { createTensorField } from '../streets/tensor.js';
import { commercialSite } from '../city/commercial.js';
import { rectangle } from '../../src/engine/geometry/lot-geometry.js';
import { rounded } from '../city/residential.js';
import { PATCH, PRIMARY, clamp } from './config.js';
import { CARDINALS, pick, position, randomInt } from './world.js';

export const tractExperiment = { id: 'agent-tract', label: 'Agent-Based Tract Development' };
export const tractFields = [
  ['minTract', 'Min tract side (m)', 96, 220, 108],
  ['maxTract', 'Max tract side (m)', 144, 420, 257],
  ['arterialSpacing', 'Arterial spacing (m)', 96, 450, 185],
  ['localSpacing', 'Local street spacing (m)', 38, 95, 57],
  ['curvature', 'Neighborhood curvature (m)', 0, 20, 8],
  ['frontage', 'Preferred lot frontage (m)', 11, 26, 17],
];
export const tractDefaults = Object.fromEntries(tractFields.map(([key, , , , value]) => [key, value]));
const localWidth = 7;
const collectorWidth = 12;
const setback = 7;

export function initializeTracts(w, options, seed) {
  w.tractConfig = Object.fromEntries(tractFields.map(([key, , min, max, value]) =>
    [key, clamp(Number.isFinite(options?.[key]) ? options[key] : value, min, max)]));
  w.tractConfig.maxTract = Math.max(Math.ceil(w.tractConfig.minTract / PATCH) * PATCH, w.tractConfig.maxTract);
  w.profile = { ...w.profile, primaryGap: Math.round(w.tractConfig.arterialSpacing / PATCH) };
  w.tractOwner = new Uint32Array(w.count);
  w.tractEntrances = new Set();
  w.tracts = [];
  w.tractArea = { residential: 0, commercial: 0, park: 0 };
  w.tractRandom = seededRandom(seed + ':tract-surveys');
  w.tractPolicy = [w.config.preferences[0], w.config.preferences[1], 0, w.config.preferences[3]];
}

function survey(w, road, dx, dy, type) {
  const r = w.tractRandom;
  const config = w.tractConfig;
  const [min, max] = type === 'residential'
    ? [Math.ceil(config.minTract / PATCH), Math.floor(config.maxTract / PATCH)]
    : type === 'commercial' ? [4, 15] : [3, 9];
  const minDepth = type === 'commercial' ? 6 : min;
  const startWidth = randomInt(r, min, max);
  const startDepth = randomInt(r, minDepth, Math.max(minDepth, max));
  const direction = r() < 0.5 ? 1 : -1;
  const tx = dy * direction;
  const ty = -dx * direction;
  const roadX = w.x(road);
  const roadY = w.y(road);
  if ((roadX + 1) * PATCH > w.config.width || (roadY + 1) * PATCH > w.config.height) return null;
  const locate = (u, v) => w.index(roadX + u * tx + v * dx, roadY + u * ty + v * dy);
  const columns = [];
  for (let u = 0; u < startWidth; u++) {
    // Commercial driveways need a continuous external frontage along the site.
    if (type === 'commercial' && !w.road[locate(u, 0)]) break;
    const column = [];
    for (let v = 1; v <= startDepth; v++) {
      const i = locate(u, v);
      if (i < 0 || w.water[i] || w.road[i] || w.tractOwner[i] || w.owner[i] ||
          (w.x(i) + 1) * PATCH > w.config.width || (w.y(i) + 1) * PATCH > w.config.height) break;
      column.push(i);
    }
    if (column.length < minDepth) break;
    columns.push(column);
  }
  if (type === 'commercial' && !w.road[locate(columns.length, 0)]) columns.pop();
  if (columns.length < min) return null;
  const depthCount = Math.min(...columns.map(column => column.length));
  const cells = columns.flatMap(column => column.slice(0, depthCount));
  const center = position(w, road);
  const toWorld = ({ x, y }) => point(center.x + (x - PATCH / 2) * tx + y * dx,
    center.y + (x - PATCH / 2) * ty + y * dy);
  return {
    type, cells, road, frontage: Array.from({ length: columns.length + Number(type === 'commercial') }, (_, u) => locate(u, 0))
      .filter(i => w.road[i]),
    width: columns.length * PATCH, depth: depthCount * PATCH, toWorld,
    district: w.districts[cells[0]] + 1,
  };
}

function neighborhood(w, site) {
  const { width, depth, toWorld } = site;
  const { localSpacing, curvature, frontage } = w.tractConfig;
  const r = w.tractRandom;
  const roads = [];
  const blocks = [];
  const lots = [];
  const entry = PATCH / 2;
  const left = 13;
  const right = width - 14;
  const first = 27;
  const court = depth > 115 && r() < 0.65;
  const last = depth + PATCH / 2 - (court ? 26 : 16);
  const bands = Math.max(1, Math.min(Math.floor((last - first) / 32), Math.round((last - first) / localSpacing)));
  const rows = Array.from({ length: bands + 1 }, (_, i) => first + (last - first) * i / bands);
  const field = createTensorField(r);
  const road = (type, points, curve = 0, culDeSac = false) => {
    roads.push({ type, points: rounded(points.map(toWorld), curve), culDeSac });
  };

  // All local links join at fixed junctions. The sampled tensor advises
  // the middle bearing between junctions, within a bounded street corridor.
  const central = width >= 175 && r() < 0.55 ? width * (0.43 + 0.14 * r()) : null;
  const collector = [point(entry, 0), point(left, first)];
  for (const row of rows.slice(1)) collector.push(point(left, row));
  road('collector', collector);
  for (const row of rows) road('local', [point(left, row), point(right, row)]);
  if (central) road('local', rows.map(y => point(central, y)));
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1];
    const b = rows[i];
    const middle = (a + b) / 2;
    const vector = field(point(390, 500 * middle / depth), 1, point(0, 1)) ?? point(0, 1);
    const offset = clamp(vector.x * curvature * 0.7, -6, 5);
    road('local', [point(right, a), point(right + offset, middle), point(right, b)], curvature);
  }
  if (court) {
    const x = width * (0.42 + r() * 0.16);
    road('local', [point(x, last), point(x + Math.min(curvature * 0.45, 4), last + 10),
      point(x + Math.min(curvature * 0.55, 5), last + 17)], curvature, true);
  }

  function lotsAlong(y, edge, x0, x1, block) {
    const lotWidth = x1 - x0;
    const count = Math.max(1, Math.min(Math.floor(lotWidth / 11), Math.round(lotWidth / frontage)));
    if (Math.abs(edge - y) < 12 || lotWidth < 11) return;
    for (let i = 0; i < count; i++) {
      const left = x0 + lotWidth * i / count;
      const right = x0 + lotWidth * (i + 1) / count;
      const bounds = rectangle(left, Math.min(y, edge), right - left, Math.abs(edge - y));
      const center = (left + right) / 2;
      const front = toWorld(point(center, y));
      // The midpoint is on the straight local centerline at this street-facing row.
      const access = toWorld(point(center, y - Math.sign(edge - y) * localWidth / 2));
      lots.push({ block, polygon: bounds.map(toWorld), front, access, area: (right - left) * Math.abs(edge - y) });
    }
  }

  function blockBetween(a, b, bands) {
    const x0 = left + collectorWidth / 2 + 1;
    const x1 = right - setback - Math.min(curvature * 0.45, 6);
    const spans = central && a >= first && b <= last
      ? [[x0, central - 4.25], [central + 4.25, x1]] : [[x0, x1]];
    for (const [lo, hi] of spans) {
      const id = blocks.length + 1;
      blocks.push({ id, polygon: rectangle(lo, a, hi - lo, b - a).map(toWorld) });
      for (const [front, edge] of bands) lotsAlong(front, edge, lo, hi, id);
    }
  }

  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1] + localWidth / 2;
    const b = rows[i] - localWidth / 2;
    const mid = (a + b) / 2;
    blockBetween(a, b, [[a, mid], [b, mid]]);
  }
  const front = PATCH / 2 + 3;
  const back = first - localWidth / 2;
  blockBetween(front, back, [[back, front]]);
  if (!court) {
    const a = last + localWidth / 2;
    const b = depth + PATCH / 2 - 1;
    blockBetween(a, b, [[a, b]]);
  }
  return { roads, lots, blocks, features: [] };
}

function sitePlan(w, site) {
  const polygon = rectangle(0, PATCH / 2, site.width, site.depth);
  if (site.type === 'residential') return neighborhood(w, site);
  const area = site.width * site.depth;
  const density = w.config.density;
  const program = site.width >= 110 && site.depth >= 132 && area >= 16000 && density >= 75 ? 'big-box'
    : site.width >= 73 && site.depth >= 87 && area >= 6500 && density >= 58 ? 'strip-mall' : 'standalone';
  const features = site.type === 'commercial' ? commercialSite({
    program, polygon, frame: { toWorld: site.toWorld },
  }, w.tractRandom) : [];
  return { roads: [], lots: [], blocks: [], features, program: site.type === 'commercial' ? program : undefined };
}

export function tractTurn(w, agent) {
  const type = { 1: 'residential', 2: 'commercial', 4: 'park' }[agent.type];
  const weight = w.tractPolicy[agent.type - 1];
  agent.status = 'Inactive';
  if (!type || !weight) return;
  agent.status = 'Prospecting for land';
  if (type === 'park' && (w.tractArea.residential < 12000 || w.tractArea.park > w.tractArea.residential * weight / 75)) return;
  if (type === 'commercial' && w.tractArea.commercial > Math.max(8500, w.tractArea.residential * weight / Math.max(1, w.tractPolicy[0]) * 1.45)) return;
  const candidates = w.tractRoadSites;
  if (!candidates.length) return;
  const r = w.tractRandom;
  let best;
  for (let i = 0; i < 34; i++) {
    const road = pick(r, candidates);
    const preferences = type === 'commercial' ? (w.road[road] === PRIMARY ? 1.2 : 0.62) : 0;
    for (const [dx, dy] of CARDINALS) {
      const adjacent = w.index(w.x(road) + dx, w.y(road) + dy);
      if (adjacent < 0 || w.road[adjacent] || w.tractOwner[adjacent] || w.water[adjacent]) continue;
      const plan = survey(w, road, dx, dy, type);
      if (!plan) continue;
      const score = (type === 'commercial' ? Math.min(plan.width * plan.depth / 7500, 3) : plan.cells.length ** 0.5 / 12)
        + w.pull[adjacent] + preferences + r() * 0.65;
      if (!best || score > best.score) best = { site: plan, score };
    }
  }
  if (!best) {
    w.diagnostics.rejected.parcelConstraints++;
    return;
  }
  const site = best.site;
  const layout = sitePlan(w, site);
  if ((type === 'commercial' && !layout.features.length) || (type === 'residential' && !layout.lots.length)) {
    w.diagnostics.rejected.parcelConstraints++;
    return;
  }
  const { toWorld, ...claim } = site;
  const id = w.tracts.length + 1;
  const polygon = rectangle(0, PATCH / 2, site.width, site.depth).map(toWorld);
  for (const i of site.cells) w.tractOwner[i] = id;
  if (type === 'residential') w.tractEntrances.add(site.road);
  if (type === 'commercial') for (const road of site.frontage) w.tractEntrances.add(road);
  w.tracts.push({ ...claim, ...layout, id, polygon, born: w.tick, entrances: [position(w, site.road)] });
  w.tractArea[type] += site.width * site.depth;
  w.diagnostics.developments++;
  agent.changed = w.tick;
  agent.at = site.road;
  agent.status = 'Acquired ' + type + ' tract';
  w.events.push({ agent: agent.id, action: agent.status, type: agent.type, at: agent.at, cells: site.cells.length });
}
