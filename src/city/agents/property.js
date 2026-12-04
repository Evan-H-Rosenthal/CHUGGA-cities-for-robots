import { INDUSTRIAL, PARK, RESIDENTIAL, clamp, properties } from './config.js';
import { circle, pick, randomInt } from './world.js';

const available = (w, i) => i >= 0 && !w.water[i] && !w.road[i] && !w.owner[i] && !w.reserved[i];

function eligible(w, i, type) {
  if (i < 0 || w.water[i] || w.road[i]) return false;
  const parcel = w.parcels.get(w.owner[i]);
  if (!parcel) return !w.reserved[i] && w.roadNeighbors[i] > 0;
  if (parcel.type === PARK || type === PARK) return false;
  return !((type === RESIDENTIAL && parcel.type === INDUSTRIAL) || (type === INDUSTRIAL && parcel.type === RESIDENTIAL));
}

function meanValue(market, type, cells, original, proposal) {
  const composition = market.factors(type, original, proposal);
  return cells.reduce((sum, i) => sum + market.value(type, i, original, proposal, composition), 0) / cells.length;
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

function proposalAt(w, market, site, type, capacity) {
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
  const cells = type === PARK ? parkFill(w, market, site, Math.min(target, capacity)) : roadFrontage(w, site, target);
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
  const before = meanValue(market, proposal.type, prior?.cells ?? proposal.cells, prior);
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
  market.commit(prior, parcel);
  w.parcels.set(parcel.id, parcel);
  for (const i of parcel.cells) {
    w.owner[i] = parcel.id;
    w.frontage.delete(i);
  }
  return parcel;
}

function prospect(w, agent, market) {
  const type = agent.type;
  const composition = market.factors(type);
  const scores = new Map();
  function score(i) {
    const parcel = w.parcels.get(w.owner[i]);
    const key = parcel ? -parcel.id : i;
    if (!scores.has(key)) {
      const candidates = parcel?.cells ?? [i];
      scores.set(key, candidates.reduce((sum, cell) =>
        sum + market.value(type, cell, parcel, undefined, composition), 0) / candidates.length);
    }
    return scores.get(key);
  }
  const rank = (a, b) => score(b) - score(a) || a - b;
  const valid = i => eligible(w, i, type) && (agent.retry.get(i) ?? 0) <= w.tick;
  let local = agent.at < 0 ? [] : [...circle(w, agent.at, 5)].filter(valid);
  if (!local.length || w.tick - agent.lastCommit > 3 && w.tick - agent.relocated > 2) {
    const candidates = [...w.frontage].filter(valid);
    // Distinct developed properties enter once, instead of once per patch.
    const surveys = type === PARK ? [] : [...w.parcels.values()].map(parcel => parcel.cells[0]).filter(valid);
    const sites = candidates.length && w.random() < 0.82 ? candidates : [...candidates, ...surveys];
    if (!sites.length) return [];
    const top = sites.sort(rank).slice(0, Math.ceil(sites.length / 5));
    agent.at = pick(w.random, top);
    agent.relocated = w.tick;
    agent.memory.clear();
  } else {
    local.sort(rank);
    agent.at = local[0];
  }

  local = [...circle(w, agent.at, 5)].filter(valid);
  for (const i of local) if (!w.owner[i]) agent.memory.add(i);
  const undeveloped = [...agent.memory].filter(i => valid(i) && !w.owner[i]).sort(rank);
  agent.memory = new Set(undeveloped.slice(0, Math.min(120, Math.ceil(undeveloped.length * 0.9))));
  const parcels = new Map();
  for (const i of local) if (w.owner[i]) parcels.set(w.owner[i], i);
  const current = [...parcels.values()].sort(rank);
  // Give both vacant land and existing parcels a chance within a bounded turn.
  return w.tick % 3
    ? [...[...agent.memory].slice(0, 10), ...current.slice(0, 5)]
    : [...current.slice(0, 5), ...[...agent.memory].slice(0, 10)];
}

function parkCapacity(w, { stats }) {
  const population = stats.population[1] + stats.population[2] + stats.population[3];
  if (population < Math.max(95, w.dry * 0.016)) return 0;
  const developed = stats.land[1] + stats.land[2] + stats.land[3];
  const preferred = w.config.preferences[PARK - 1];
  return Math.min(population * 0.36, developed * preferred / (100 - preferred * 0.65));
}

export function propertyTurn(w, agent, market) {
  const type = agent.type;
  agent.status = 'Prospecting';
  if (!w.config.preferences[type - 1]) {
    agent.status = 'Inactive';
    return;
  }

  const capacity = type === PARK ? Math.floor(parkCapacity(w, market) - market.stats.land[PARK]) : Infinity;
  if (capacity < properties[PARK].size[0]) {
    agent.status = 'Waiting for park demand';
    return;
  }

  const sites = prospect(w, agent, market);
  if (!sites.length) w.diagnostics.noSite++;
  for (const site of sites) {
    if (!eligible(w, site, type)) continue;
    const proposal = proposalAt(w, market, site, type, capacity);
    const reason = !proposal ? 'parcelConstraints' : !profitable(w, market, site, proposal) ? 'profitability' : null;
    if (reason) {
      w.diagnostics.rejected[reason]++;
      // Retry after a short survey interval, allowing roads and neighbors to change.
      agent.retry.set(site, w.tick + (reason === 'profitability' ? 5 : 13));
      continue;
    }
    commit(w, market, proposal);
    agent.at = site;
    agent.lastCommit = w.tick;
    agent.status = proposal.action;
    agent.changed = w.tick;
    w.diagnostics.developments++;
    w.events.push({ agent: agent.id, action: proposal.action, type, at: site, cells: proposal.cells.length });
    break;
  }
  for (const [site, until] of agent.retry) if (until <= w.tick) agent.retry.delete(site);
}
