import { COMMERCIAL, PARK, PATCH, PRIMARY, RESIDENTIAL, TERTIARY, USES, USE_NAME, profiles } from './config.js';
import { propertyTurn } from './property.js';
import { roadTurn } from './roads.js';
import { totals, valuation } from './valuation.js';
import { createWorld, position, randomInt } from './world.js';

export const agentExperiment = { id: 'agent-land-use', label: 'Agent-Based Urban Land Use' };

export function createSimulation(seed, options) {
  const w = createWorld(seed, options);
  w.profile = profiles[w.config.profile];
  const scale = Math.min(3, Math.max(1, Math.round(Math.sqrt(w.dry / 6500))));
  const roadRoles = [
    ...Array.from({ length: scale }, () => 'extender'),
    ...Array.from({ length: scale }, () => 'connector'),
    'primary',
  ];
  w.agents = [
    ...roadRoles.map(role => ({ role, type: 0 })),
    ...USES.flatMap(type => Array.from({ length: type === RESIDENTIAL ? 3 * scale : type === COMMERCIAL ? 2 * scale : scale },
      () => ({ role: USE_NAME[type], type }))),
  ].map((agent, i) => ({
    ...agent, id: i + 1, at: -1, previous: -1, lastCommit: 0, relocated: 0,
    status: 'Ready', changed: -1, memory: new Set(), seen: new Set(),
  }));
  w.events = [];

  function step() {
    w.tick++;
    w.events = [];
    const roadCount = w.road.reduce((count, value) => count + (value !== 0), 0);
    const parcels = w.owner.reduce((count, owner) => count + (owner !== 0), 0);
    // Defer frontier expansion when current frontage is still largely vacant.
    const canExpand = roadCount < Math.min(w.dry * 0.22, 46 * scale + parcels * 0.43);
    for (const agent of w.agents.filter(agent => !agent.type)) {
      agent.status = 'Waiting';
      const frequency = { extender: 1, connector: 2, primary: 6 }[agent.role];
      if ((w.tick + agent.id) % frequency !== 0 || (agent.role === 'extender' && !canExpand)) continue;
      roadTurn(w, agent);
    }

    reserveRoadFronts(w);
    const market = valuation(w);
    const privateAgents = w.agents.filter(agent => agent.type);
    for (let i = privateAgents.length - 1; i > 0; i--) {
      const j = randomInt(w.random, 0, i);
      [privateAgents[i], privateAgents[j]] = [privateAgents[j], privateAgents[i]];
    }
    for (const agent of privateAgents) propertyTurn(w, agent, market);
    return w.tick;
  }

  return {
    step,
    snapshot: () => snapshot(w, seed),
    evaluate: (fromUse, toUse, radius) => conditionalProportion(w, fromUse, toUse, radius),
  };
}

const densityBand = density => density < 1 ? 0 : density < 2 ? 1 : density < 3.5 ? 2 : density < 5 ? 3 : 4;
const ageBand = age => age < 10 ? 0 : age < 30 ? 1 : age < 75 ? 2 : 3;
const coord = n => Number(n.toFixed(3));

function rowPath(w, x, y, end) {
  const left = coord(x * PATCH);
  const right = coord(Math.min(end * PATCH, w.config.width));
  const top = coord(y * PATCH);
  const bottom = coord(Math.min((y + 1) * PATCH, w.config.height));
  return 'M' + left + ' ' + top + 'H' + right + 'V' + bottom + 'H' + left + 'Z';
}

function snapshot(w, seed) {
  const stats = totals(w);
  const groups = { terrain: {}, uses: {}, roads: {}, age: {}, density: {}, recent: {} };
  const areas = { water: 0, road: 0, residential: 0, commercial: 0, industrial: 0, park: 0 };
  const borders = [];
  const labels = i => {
    const parcel = w.parcels.get(w.owner[i]);
    return {
      terrain: w.water[i] ? 'water' : '',
      uses: parcel ? USE_NAME[parcel.type] : '',
      roads: w.road[i] === PRIMARY ? 'arterial' : w.road[i] === TERTIARY ? 'local' : '',
      age: parcel || w.road[i] ? ageBand(w.tick - (parcel?.born ?? w.roadAge[i])).toString() : '',
      density: parcel && parcel.type !== PARK ? densityBand(parcel.population / parcel.cells.length).toString() : '',
      recent: w.tick > 0 && (parcel?.changed === w.tick || (w.road[i] && w.roadAge[i] === w.tick)) ? 'new' : '',
    };
  };

  for (let y = 0; y < w.rows; y++) {
    const previous = {};
    const start = {};
    const top = coord(y * PATCH);
    const bottom = coord(Math.min((y + 1) * PATCH, w.config.height));
    for (let x = 0; x <= w.cols; x++) {
      const i = w.index(x, y);
      const label = i >= 0 ? labels(i) : {};
      for (const key of Object.keys(groups)) {
        const name = label[key];
        if (previous[key] === name) continue;
        if (previous[key]) {
          const paths = groups[key][previous[key]] ??= [];
          paths.push(rowPath(w, start[key], y, x));
        }
        previous[key] = name;
        start[key] = x;
      }
      if (i < 0) continue;
      const left = coord(x * PATCH);
      const right = coord(Math.min((x + 1) * PATCH, w.config.width));
      const area = (right - left) * (bottom - top);
      if (label.terrain) areas.water += area;
      if (label.uses) areas[label.uses] += area;
      if (label.roads) areas.road += area;
      if (!w.owner[i]) continue;
      const owner = w.owner[i];
      if (x === 0 || w.owner[i - 1] !== owner) borders.push('M' + left + ' ' + top + 'V' + bottom);
      if (y === 0 || w.owner[i - w.cols] !== owner) borders.push('M' + left + ' ' + top + 'H' + right);
      if (x === w.cols - 1 || !w.owner[i + 1]) borders.push('M' + right + ' ' + top + 'V' + bottom);
      if (y === w.rows - 1 || !w.owner[i + w.cols]) borders.push('M' + left + ' ' + bottom + 'H' + right);
    }
  }

  const agents = w.agents.filter(agent => agent.at >= 0).map(agent => ({
    id: agent.id, role: agent.role, type: agent.type ? USE_NAME[agent.type] : 'road',
    status: agent.status, committed: agent.changed === w.tick, ...position(w, agent.at),
  }));
  const events = w.events.map(event => ({ ...event, use: event.type ? USE_NAME[event.type] : 'road' }));
  const layers = Object.fromEntries(Object.entries(groups).map(([group, paths]) =>
    [group, Object.fromEntries(Object.entries(paths).map(([name, path]) => [name, path.join('')]))]));
  return {
    seed, tick: w.tick, config: w.config, terrain: w.terrain,
    width: w.config.width, height: w.config.height,
    layers, borders: borders.join(''), agents, events, areas,
    parcels: w.parcels.size, population: stats.population.reduce((sum, p) => sum + p, 0),
  };
}

function reserveRoadFronts(w) {
  w.reserved.fill(0);
  for (let i = 0; i < w.count; i++) {
    if (!w.road[i]) continue;
    const connections = w.neighbors[i].filter(next => w.road[next]);
    if (connections.length !== 1) continue;
    const dx = w.x(i) - w.x(connections[0]);
    const dy = w.y(i) - w.y(connections[0]);
    for (let step = 1; step <= w.profile.extension[1]; step++) {
      const next = w.index(w.x(i) + dx * step, w.y(i) + dy * step);
      if (next < 0 || w.water[next] || w.owner[next] || w.road[next]) break;
      w.reserved[next] = 1;
    }
  }
}

// Section 6: fraction of in-map patches of use v in radius-r square windows about use u.
function conditionalProportion(w, from, to, radius) {
  const distance = Math.max(0, Math.min(Math.round(radius / PATCH), Math.max(w.cols, w.rows)));
  const use = i => w.road[i] ? 'road' : w.water[i] ? 'water' : USE_NAME[w.parcels.get(w.owner[i])?.type ?? 0] || 'vacant';
  let matches = 0;
  let total = 0;
  const sum = new Uint32Array((w.rows + 1) * (w.cols + 1));
  const pitch = w.cols + 1;
  for (let y = 1; y <= w.rows; y++) {
    for (let x = 1; x <= w.cols; x++) {
      const i = y * pitch + x;
      sum[i] = Number(use(w.index(x - 1, y - 1)) === to) + sum[i - 1] + sum[i - pitch] - sum[i - pitch - 1];
    }
  }
  for (let i = 0; i < w.count; i++) {
    if (use(i) !== from) continue;
    const left = Math.max(0, w.x(i) - distance);
    const right = Math.min(w.cols, w.x(i) + distance + 1);
    const top = Math.max(0, w.y(i) - distance);
    const bottom = Math.min(w.rows, w.y(i) + distance + 1);
    matches += sum[bottom * pitch + right] - sum[bottom * pitch + left] -
      sum[top * pitch + right] + sum[top * pitch + left];
    total += (right - left) * (bottom - top);
  }
  return total ? matches / total : null;
}
