import { COMMERCIAL, PATCH, RESIDENTIAL, USES, USE_NAME, profiles } from './config.js';
import { propertyTurn } from './property.js';
import { roadTurn } from './roads.js';
import { createMarket } from './valuation.js';
import { createWorld, randomInt } from './world.js';
import { inspectParcel, snapshot, summary } from './snapshot.js';
import { initializeTracts, tractTurn } from './tracts.js';

export const agentExperiment = { id: 'agent-land-use', label: 'Agent-Based Urban Land Use' };

export function createSimulation(seed, options, experiment) {
  const isTract = experiment === 'agent-tract';
  const w = createWorld(seed, isTract
    ? { profile: 'suburban', preferences: [74, 10, 0, 11], ...options }
    : options);
  w.profile = profiles[w.config.profile];
  if (isTract) initializeTracts(w, options, seed);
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
    status: 'Ready', changed: -1, memory: new Set(), seen: new Set(), retry: new Map(),
  }));
  w.events = [];
  w.diagnostics = {
    developments: 0, roadCommits: 0, noSite: 0,
    rejected: { parcelConstraints: 0, profitability: 0, roadDensity: 0, roadRoute: 0 },
  };
  const market = w.tracts ? null : createMarket(w);
  market?.refresh(true);

  function step() {
    w.tick++;
    w.events = [];
    const vacantFrontage = [...w.frontage].reduce((count, i) => count + Number(!w.reserved[i]), 0);
    // Vacant frontage slows expansion rather than freezing it when local lots are unbuildable.
    const extensionCadence = vacantFrontage > 100 * scale ? 3 : 1;
    for (const agent of w.agents.filter(agent => !agent.type)) {
      agent.status = 'Waiting';
      const frequency = { extender: extensionCadence, connector: 2, primary: 6 }[agent.role];
      if ((w.tick + agent.id) % frequency !== 0) continue;
      if (agent.role === 'extender' && w.roads.size >= w.dry * 0.25) continue;
      roadTurn(w, agent);
    }

    if (w.lastReservation !== w.roads.size) {
      reserveRoadFronts(w);
      w.lastReservation = w.roads.size;
    }
    if (w.tracts) {
      w.tractRoadSites = [...w.roads].filter(i => w.neighbors[i].some(n => !w.water[n] && !w.road[n] && !w.tractOwner[n]));
    }
    market?.refresh();
    const privateAgents = w.agents.filter(agent => agent.type);
    for (let i = privateAgents.length - 1; i > 0; i--) {
      const j = randomInt(w.random, 0, i);
      [privateAgents[i], privateAgents[j]] = [privateAgents[j], privateAgents[i]];
    }
    for (const agent of privateAgents) {
      if (w.tracts) {
        if ((w.tick + agent.id) % 3 === 0) tractTurn(w, agent);
      } else propertyTurn(w, agent, market);
    }
    return w.tick;
  }

  return {
    step,
    snapshot: (format = 'raster') => snapshot(w, seed, format),
    summary: () => summary(w, seed),
    inspect: (x, y) => inspectParcel(w, x, y),
    evaluate: (fromUse, toUse, radius) => conditionalProportion(w, fromUse, toUse, radius),
  };
}

function reserveRoadFronts(w) {
  w.reserved.fill(0);
  for (const i of w.roads) {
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
