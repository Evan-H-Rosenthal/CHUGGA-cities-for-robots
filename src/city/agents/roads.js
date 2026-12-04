import { PRIMARY, TERTIARY } from './config.js';
import { circle, distanceField, gap, pick, randomInt, recordRoad } from './world.js';

const free = (w, i) => !w.road[i] && !w.owner[i] && !w.water[i] && !w.tractOwner?.[i];
const edge = (w, i) => w.x(i) === 0 || w.y(i) === 0 || w.x(i) === w.cols - 1 || w.y(i) === w.rows - 1;

function gridError(w, i) {
  const style = w.centers[w.districts[i]];
  const angle = style.gridded < 0.5 ? style.angle : 0;
  const x = w.x(i) - style.x;
  const y = w.y(i) - style.y;
  const u = x * Math.cos(angle) + y * Math.sin(angle);
  const v = -x * Math.sin(angle) + y * Math.cos(angle);
  const distanceToGrid = value => Math.abs(value / w.profile.block - Math.round(value / w.profile.block));
  return Math.min(distanceToGrid(u), distanceToGrid(v)) * w.profile.grid * (0.45 + style.gridded);
}

function belowDensity(w, path) {
  const added = new Map();
  for (const cell of path) {
    if (w.road[cell]) continue;
    for (const i of circle(w, cell, 5)) {
      const count = (added.get(i) ?? 0) + 1;
      if (w.roadDensity[i] + count > w.profile.roadLimit) return false;
      added.set(i, count);
    }
  }
  return true;
}

function followsBoundary(w, i) {
  return w.neighbors[i].some(n => w.owner[n]);
}

function extend(w, agent) {
  const [min, max] = w.profile.extension;
  const { distance } = distanceField(w, (_, i) => Boolean(w.road[i]), i => free(w, i), max, w.roads);
  const eligible = i => free(w, i) && distance[i] >= min && distance[i] <= max && !agent.seen.has(i);
  const candidates = [];
  for (let attempt = 0; attempt < 360; attempt++) {
    const i = randomInt(w.random, 0, w.count - 1);
    if (!eligible(i)) continue;
    const score = w.pull[i] * 0.9 + w.random() * 0.65 +
      (w.waterDistance[i] >= 0 ? 0.4 / (1 + w.waterDistance[i] / 4) : 0) - gridError(w, i);
    candidates.push({ i, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  for (const { i } of candidates.slice(0, 12)) {
    const path = extensionPath(w, agent, min, max, distance, i);
    if (path) return path;
  }
  return null;
}

function extensionPath(w, agent, min, max, distance, selected) {
  const eligible = i => free(w, i) && distance[i] >= min && distance[i] <= max && !agent.seen.has(i);
  let at = selected;
  for (let step = 0; step < max; step++) {
    const farther = w.neighbors[at].filter(i => eligible(i) && distance[i] > distance[at]);
    if (!farther.length) break;
    at = pick(w.random, farther);
  }
  agent.at = at;
  agent.seen.add(at);
  if (agent.seen.size > 44) agent.seen.delete(agent.seen.values().next().value);
  const path = [];
  let previous = -1;
  while (!w.road[at]) {
    path.push(at);
    const next = w.neighbors[at].filter(i => distance[i] === distance[at] - 1 && (w.road[i] || free(w, i)));
    if (!next.length) return null;
    const score = i => gridError(w, i) +
      Number(!followsBoundary(w, i)) * 0.19 +
      Math.abs(w.elevation[at] - w.elevation[i]) * 0.06 +
      (previous >= 0 && at - previous !== i - at ? 0.38 : 0);
    next.sort((a, b) => score(a) - score(b));
    previous = at;
    at = next[0];
  }
    if (belowDensity(w, path)) return path;
  w.diagnostics.rejected.roadDensity++;
  return null;
}

function route(w, start, goal, allowed, cost, limit) {
  const open = [[start, 0, gap(w, start, goal)]];
  const costs = new Map([[start, 0]]);
  const parents = new Map();
  for (let step = 0; step < limit && open.length; step++) {
    let top = 0;
    for (let i = 1; i < open.length; i++) if (open[i][2] < open[top][2]) top = i;
    const [at, total] = open.splice(top, 1)[0];
    if (total !== costs.get(at)) continue;
    if (at === goal) {
      const path = [at];
      while (path.at(-1) !== start) path.push(parents.get(path.at(-1)));
      return path.reverse();
    }
    for (const n of w.neighbors[at]) {
      if (!allowed(n)) continue;
      const nextCost = total + cost(n, at, parents.get(at));
      if (nextCost >= (costs.get(n) ?? Infinity)) continue;
      costs.set(n, nextCost);
      parents.set(n, at);
      open.push([n, nextCost, nextCost + gap(w, n, goal)]);
    }
  }
  return null;
}

function shortRoadPath(w, start, goal, limit) {
  const queue = [[start, 0]];
  const visited = new Set([start]);
  for (let j = 0; j < queue.length; j++) {
    const [at, length] = queue[j];
    if (at === goal) return true;
    if (length >= limit) continue;
    for (const n of w.neighbors[at]) if (w.road[n] && !visited.has(n)) {
      queue.push([n, length + 1]);
      visited.add(n);
    }
  }
  return false;
}

function openCorridor(w, start, goal) {
  const length = Math.ceil(gap(w, start, goal));
  for (let step = 2; step < length - 1; step++) {
    const u = step / length;
    const i = w.index(Math.round(w.x(start) * (1 - u) + w.x(goal) * u),
      Math.round(w.y(start) * (1 - u) + w.y(goal) * u));
    if (w.road[i] || w.water[i]) return false;
  }
  return true;
}

function connect(w, agent) {
  if (agent.at < 0 || w.tick % 11 === 0) {
    const roads = [...w.roads];
    agent.at = pick(w.random, roads) ?? -1;
  }
  if (agent.at < 0) return null;
  for (let step = 0; step < 4; step++) {
    const choices = w.neighbors[agent.at].filter(i => w.road[i] && i !== agent.previous);
    if (!choices.length) break;
    agent.previous = agent.at;
    agent.at = pick(w.random, choices);
  }
  const from = agent.at;
  const destinations = [...circle(w, from, 12)].filter(i => w.road[i] && gap(w, from, i) >= 4);
  for (let attempt = 0; attempt < 8 && destinations.length; attempt++) {
    const [goal] = destinations.splice(randomInt(w.random, 0, destinations.length - 1), 1);
    const direct = gap(w, from, goal);
    const ratio = w.profile.connectorRatio;
    if (!openCorridor(w, from, goal) || shortRoadPath(w, from, goal, direct * ratio)) continue;
    const path = route(w, from, goal, i => i === goal || (free(w, i) && gap(w, from, i) <= 14),
      (i, previous) => 1 + 0.2 * w.roadDensity[i] / w.profile.roadLimit +
        0.1 * gridError(w, i) + 0.04 * Math.abs(w.elevation[i] - w.elevation[previous]), 160);
    if (!path || shortRoadPath(w, from, goal, (path.length - 1) * ratio)) {
      w.diagnostics.rejected.roadRoute++;
      continue;
    }
    if (belowDensity(w, path)) return path.filter(i => !w.road[i]);
    w.diagnostics.rejected.roadDensity++;
  }
  return null;
}

function boundaryDestination(w, start, near) {
  const vx = w.x(start) - w.x(near);
  const vy = w.y(start) - w.y(near);
  let best = -Infinity;
  let destination = start;
  for (let i = 0; i < w.count; i++) {
    if (!edge(w, i) || w.water[i] || w.owner[i] || w.tractOwner?.[i]) continue;
    const distance = gap(w, start, i);
    if (!distance) continue;
    const dx = w.x(i) - w.x(start);
    const dy = w.y(i) - w.y(start);
    const score = (vx * dx + vy * dy) / distance - distance * 0.06;
    if (score > best) {
      destination = i;
      best = score;
    }
  }
  return destination;
}

function upgrade(w, agent) {
  const field = distanceField(w, (_, i) => w.road[i] === PRIMARY, i => Boolean(w.road[i]), Infinity, w.roads);
  let from = -1;
  let best = -Infinity;
  for (let attempt = 0; attempt < 350; attempt++) {
    const i = randomInt(w.random, 0, w.count - 1);
    if (w.road[i] !== TERTIARY || field.distance[i] < w.profile.primaryGap) continue;
    let development = 0;
    for (const n of circle(w, i, 4)) if (w.owner[n] || w.tractOwner?.[n]) development++;
    if (development < 8) continue;
    const score = field.distance[i] + development * 0.46 - (agent.at < 0 ? 0 : Math.max(0, 6 - gap(w, i, agent.at)));
    if (score > best) {
      from = i;
      best = score;
    }
  }
  if (from < 0) return null;
  agent.at = from;
  const path = [from];
  while (field.parent[path.at(-1)] >= 0) path.push(field.parent[path.at(-1)]);
  const near = path.at(-1);
  const center = [...w.centers].sort((a, b) => b.strength - a.strength)[0];
  let goal = boundaryDestination(w, from, near);
  if (w.random() < 0.5) {
    let closest = Infinity;
    for (let i = 0; i < w.count; i++) {
      if (!w.road[i] || gap(w, from, i) < 6 || path.includes(i)) continue;
      const d = Math.hypot(w.x(i) - center.x, w.y(i) - center.y);
      if (d < closest) {
        closest = d;
        goal = i;
      }
    }
  }
  const far = goal === from ? null : route(w, from, goal,
    i => !w.water[i] && !w.tractOwner?.[i] && (!w.owner[i] || w.road[i]),
    (i, previous, before) => 1 + (w.tracts && before !== undefined && previous - before !== i - previous ? 1.35 : 0) +
      Number(!w.road[i]) * 0.72 +
      Number(!followsBoundary(w, i)) * 0.12 + Math.abs(w.elevation[i] - w.elevation[previous]) * 0.07, 4000);
  if (far) path.push(...far);
  return [...new Set(path)].filter(i => w.road[i] !== PRIMARY);
}

const strategies = { extender: extend, connector: connect, primary: upgrade };

export function roadTurn(w, agent) {
  agent.status = 'Prospecting';
  const path = strategies[agent.role](w, agent);
  if (!path?.length) return;
  const isPrimary = agent.role === 'primary';
  for (const i of path) recordRoad(w, i, isPrimary ? PRIMARY : TERTIARY);
  w.diagnostics.roadCommits++;
  agent.changed = w.tick;
  agent.lastCommit = w.tick;
  agent.status = { extender: 'Extended road', connector: 'Connected roads', primary: 'Built primary road' }[agent.role];
  w.events.push({ agent: agent.id, action: agent.status, type: 0, at: agent.at, cells: path.length });
}
