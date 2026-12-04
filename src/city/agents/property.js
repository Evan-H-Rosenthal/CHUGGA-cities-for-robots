import { INDUSTRIAL, PARK, RESIDENTIAL, clamp, properties } from './config.js';
import { circle, pick, randomInt } from './world.js';

const available = (w, i) => i >= 0 && !w.water[i] && !w.road[i] && !w.owner[i] && !w.reserved[i];

function eligible(w, i, type) {
  if (i < 0 || w.water[i] || w.road[i]) return false;
  const parcel = w.parcels.get(w.owner[i]);
  if (!parcel) return !w.reserved[i] && w.neighbors[i].some(n => w.road[n]);
  if (parcel.type === PARK || type === PARK) return false;
  return !((type === RESIDENTIAL && parcel.type === INDUSTRIAL) || (type === INDUSTRIAL && parcel.type === RESIDENTIAL));
}

function meanValue(market, type, cells, original, proposal) {
  return cells.reduce((sum, i) => sum + market.value(type, i, original, proposal), 0) / cells.length;
}

function roadFrontage(w, site, target) {
  const roads = w.neighbors[site].filter(i => w.road[i]).sort((a, b) => w.road[a] - w.road[b]);
  if (!roads.length) return [];
  const road = roads[0];
  const dx = w.x(site) - w.x(road);
  const dy = w.y(site) - w.y(road);
  const strip = [];
  const frontageDepth = Math.min(target, Math.round(w.profile.block / 2));
  for (let step = 0; step < frontageDepth; step++) {
    const i = w.index(w.x(site) + dx * step, w.y(site) + dy * step);
    if (!available(w, i)) break;
    strip.push(i);
  }

  const cells = [...strip];
  const queued = new Set(cells);
  const sides = w.random() < 0.5 ? [-1, 1] : [1, -1];
  const blocked = new Set();
  for (let lateral = 1; lateral <= target && cells.length < target && blocked.size < 2; lateral++) {
    for (const side of sides) {
      if (blocked.has(side)) continue;
      const offset = lateral * side;
      const row = strip.map(patch => w.index(w.x(patch) - dy * offset, w.y(patch) + dx * offset));
      let added = false;
      for (const i of row) {
        if (cells.length === target || !available(w, i) || !w.neighbors[i].some(n => queued.has(n))) continue;
        cells.push(i);
        queued.add(i);
        added = true;
      }
      if (!added) blocked.add(side);
    }
  }
  return cells;
}

function parkFill(w, market, site, target) {
  const cells = [site];
  const frontier = new Set();
  const selected = new Set(cells);
  const edge = from => {
    for (const n of w.neighbors[from]) if (!selected.has(n) && available(w, n)) frontier.add(n);
  };
  edge(site);
  while (frontier.size && cells.length < target) {
    const ranked = [...frontier].sort((a, b) => market.value(PARK, b) - market.value(PARK, a));
    const next = ranked[randomInt(w.random, 0, Math.floor((ranked.length - 1) / 2))];
    frontier.delete(next);
    selected.add(next);
    cells.push(next);
    edge(next);
  }
  return cells;
}

function proposalAt(w, market, site, type) {
  const existing = w.parcels.get(w.owner[site]);
  if (existing) {
    if (type === existing.type) {
      const maxDensity = properties[type].initial * w.config.density / 100 * 3.1;
      if (existing.population + 1 > existing.cells.length * maxDensity) return null;
      return { ...existing, population: existing.population + 1, action: 'Improved' };
    }
    const [min, max] = properties[type].size;
    if (existing.cells.length < min || existing.cells.length > max || w.tick - existing.changed < 12) return null;
    return { ...existing, type, population: initialPopulation(w, type, existing.cells.length), action: 'Converted' };
  }

  const [min, max] = properties[type].size;
  let target = randomInt(w.random, min, max);
  if (type === PARK) {
    target = clamp(Math.round(target * (0.7 + market.value(PARK, site) * 0.6) *
      Math.sqrt(w.dry / 10000)), min, max * 2);
  }
  const cells = type === PARK ? parkFill(w, market, site, target) : roadFrontage(w, site, target);
  if (cells.length >= min) {
    return { cells, type, population: initialPopulation(w, type, cells.length), action: 'Built' };
  }
  if (type === PARK || !cells.length) return null;

  for (const cell of cells) {
    for (const next of w.neighbors[cell]) {
      const adjacent = w.parcels.get(w.owner[next]);
      if (adjacent?.type !== type || cells.length + adjacent.cells.length > max) continue;
      return {
        ...adjacent, cells: [...adjacent.cells, ...cells],
        population: adjacent.population + initialPopulation(w, type, cells.length), action: 'Expanded',
      };
    }
  }
  return null;
}

function initialPopulation(w, type, count) {
  return Math.round(properties[type].initial * w.config.density / 100 * count);
}

function profitable(w, market, site, proposal) {
  if (proposal.type === PARK) return true; // Public investment uses the park service gates.
  const prior = w.parcels.get(proposal.id ?? w.owner[site]);
  const before = meanValue(market, proposal.type, prior?.cells ?? [site], prior);
  const servicedParcel = proposal.action === 'Built' || proposal.action === 'Expanded';
  const improved = proposal.action === 'Improved';
  const yieldMultiplier = servicedParcel ? 1.14 : improved && w.config.density >= 100 ? 1.045 : 1;
  const after = meanValue(market, proposal.type, proposal.cells, prior, proposal) * yieldMultiplier;
  if (after < Math.max(0.025, before) * (1 + properties[proposal.type].profit)) return false;
  if (!prior || prior.type === proposal.type) return true;
  const loss = meanValue(market, prior.type, prior.cells, prior) -
    meanValue(market, prior.type, proposal.cells, prior, proposal);
  return after - before >= Math.max(0, loss);
}

function commit(w, market, proposal) {
  const prior = w.parcels.get(proposal.id);
  const parcel = {
    ...proposal, id: prior?.id ?? w.nextId++,
    born: prior && prior.type === proposal.type ? prior.born : w.tick, changed: w.tick,
  };
  if (prior) {
    market.stats.land[prior.type] -= prior.cells.length;
    market.stats.population[prior.type] -= prior.population;
  }
  market.stats.land[parcel.type] += parcel.cells.length;
  market.stats.population[parcel.type] += parcel.population;
  w.parcels.set(parcel.id, parcel);
  for (const i of parcel.cells) w.owner[i] = parcel.id;
  return parcel;
}

function prospect(w, agent, market) {
  const type = agent.type;
  const rank = (a, b) => market.value(type, b) - market.value(type, a);
  let local = agent.at < 0 ? [] : [...circle(w, agent.at, 5)].filter(i => eligible(w, i, type));
  if (!local.length || w.tick - agent.lastCommit > 5 && w.tick - agent.relocated > 3) {
    // Sample the world with a rotating deterministic stride, then pick in the top fifth.
    const candidates = [];
    const stride = Math.max(1, Math.floor(w.count / 2600));
    const offset = randomInt(w.random, 0, stride - 1);
    for (let i = offset; i < w.count; i += stride) if (eligible(w, i, type)) candidates.push(i);
    candidates.sort(rank);
    if (!candidates.length) return [];
    agent.at = pick(w.random, candidates.slice(0, Math.ceil(candidates.length / 5)));
    agent.relocated = w.tick;
    agent.memory.clear();
  } else {
    local.sort(rank);
    agent.at = local[0];
  }

  local = [...circle(w, agent.at, 5)].filter(i => eligible(w, i, type));
  for (const i of local) if (!w.owner[i]) agent.memory.add(i);
  const undeveloped = [...agent.memory].filter(i => eligible(w, i, type) && !w.owner[i]).sort(rank);
  agent.memory = new Set(undeveloped.slice(0, Math.min(120, Math.ceil(undeveloped.length * 0.9))));
  const parcels = new Map();
  for (const i of local) if (w.owner[i]) parcels.set(w.owner[i], i);
  return [...agent.memory, ...parcels.values()].sort(rank);
}

export function propertyTurn(w, agent, market) {
  const type = agent.type;
  agent.status = 'Prospecting';
  if (!w.config.preferences[type - 1]) {
    agent.status = 'Inactive';
    return;
  }

  if (type === PARK) {
    const population = market.stats.population.reduce((sum, p) => sum + p, 0);
    const developed = market.stats.land.slice(1, 4).reduce((sum, area) => sum + area, 0);
    const cap = Math.min(population * 0.36, developed * w.config.preferences[3] / (100 - w.config.preferences[3] * 0.65));
    if (population < Math.max(95, w.dry * 0.016) || market.stats.land[PARK] + properties[PARK].size[0] > cap) {
      agent.status = 'Waiting for park demand';
      return;
    }
  }

  for (const site of prospect(w, agent, market).slice(0, 20)) {
    if (!eligible(w, site, type)) continue;
    const proposal = proposalAt(w, market, site, type);
    if (!proposal || !profitable(w, market, site, proposal)) continue;
    if (type === PARK) {
      const population = market.stats.population.reduce((sum, p) => sum + p, 0);
      const developed = market.stats.land.slice(1, 4).reduce((sum, area) => sum + area, 0);
      const cap = Math.min(population * 0.36, developed * w.config.preferences[3] / (100 - w.config.preferences[3] * 0.65));
      if (market.stats.land[PARK] + proposal.cells.length > cap) continue;
    }
    commit(w, market, proposal);
    agent.at = site;
    agent.lastCommit = w.tick;
    agent.status = proposal.action;
    agent.changed = w.tick;
    w.events.push({ agent: agent.id, action: proposal.action, type, at: site, cells: proposal.cells.length });
    return;
  }
}
