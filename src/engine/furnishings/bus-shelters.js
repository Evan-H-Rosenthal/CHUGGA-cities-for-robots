import { seededRandom } from '../geometry/street-vectors.js';
import { cleanPoints, line, write } from '../geometry/geometry.js';

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const major = profile => ['main', 'major'].includes(profile.kind);

// Split the actual lane profiles at graph junctions; endpoint nodes also join
// continuous roads whose shared corner is not classified as an intersection.
function roadGraph(profiles, bounds) {
  const nodes = new Map();
  const nodeAt = at => {
    const key = at.map(value => Math.round(value * 100)).join(',');
    if (!nodes.has(key)) nodes.set(key, { at, edges: [] });
    return nodes.get(key);
  };
  for (const profile of profiles) {
    const stations = [
      { station: 0, node: nodeAt(profile.frame(0).at) },
      { station: profile.length, node: nodeAt(profile.frame(profile.length).at) },
      ...profile.junctions.map(({ junction, station }) => ({ station, node: nodeAt(junction.at) })),
    ].sort((a, b) => a.station - b.station);
    const cuts = [];
    for (const cut of stations) {
      if (cuts.length && cut.station - cuts.at(-1).station < 0.05) {
        if (cut.node.edges.length || profile.junctions.some(j => j.junction.at === cut.node.at)) cuts[cuts.length - 1] = cut;
      } else cuts.push(cut);
    }
    for (let index = 1; index < cuts.length; index++) {
      const a = cuts[index - 1], b = cuts[index];
      const length = b.station - a.station;
      if (length < 0.5 || a.node === b.node) continue;
      const shape = profile.slice(a.station, b.station);
      if (!bounds.covers(shape)) continue;
      const id = profile.id + ':' + index;
      for (const direction of [1, -1]) {
        if (!profile.lanes.some(lane => lane.type === 'travel' && lane.direction === direction)) continue;
        const [from, to] = direction === 1 ? [a, b] : [b, a];
        from.node.edges.push({ id, profile, from: from.node, to: to.node, start: from.station, end: to.station, length, direction });
      }
    }
  }
  return [...nodes.values()].filter(node => node.edges.length);
}

function shortestPath(start, end, excludedEdges = new Set(), excludedNodes = new Set()) {
  const costs = new Map([[start, 0]]), previous = new Map();
  const pending = [{ node: start, cost: 0 }];
  while (pending.length) {
    pending.sort((a, b) => b.cost - a.cost);
    const { node, cost } = pending.pop();
    if (cost !== costs.get(node)) continue;
    if (node === end) {
      const path = [];
      for (let cursor = end; cursor !== start;) {
        const edge = previous.get(cursor);
        path.unshift(edge);
        cursor = edge.from;
      }
      return path;
    }
    for (const edge of node.edges) {
      if (excludedEdges.has(edge.id) || excludedNodes.has(edge.to)) continue;
      const next = cost + edge.length * (major(edge.profile) ? 1 : 1.35);
      if (next >= (costs.get(edge.to) ?? Infinity)) continue;
      costs.set(edge.to, next);
      previous.set(edge.to, edge);
      pending.push({ node: edge.to, cost: next });
    }
  }
  return [];
}

export function busLoopCandidates(profiles, bounds, seed) {
  const nodes = roadGraph(profiles, bounds);
  const random = seededRandom(seed + ':bus-line');
  const size = Math.min(bounds.getEnvelopeInternal().getWidth(), bounds.getEnvelopeInternal().getHeight());
  const reach = Math.min(450, Math.max(90, size * 0.55));
  const starts = nodes.filter(node => node.edges.some(edge => major(edge.profile)));
  const ordered = (starts.length ? starts : nodes).map(node => ({ node, order: random() })).sort((a, b) => a.order - b.order);
  const candidates = [];
  for (const { node: start } of ordered.slice(0, 48)) {
    const destinations = nodes.filter(node => {
      const gap = distance(start.at, node.at);
      return gap >= reach * 0.6 && gap <= reach * 1.25;
    });
    if (!destinations.length) continue;
    const end = destinations[Math.floor(random() * destinations.length)];
    const out = shortestPath(start, end);
    if (!out.length) continue;
    const back = shortestPath(end, start, new Set(out.map(edge => edge.id)),
      new Set(out.slice(0, -1).map(edge => edge.to)));
    if (!back.length) continue;
    const edges = [...out, ...back];
    const length = edges.reduce((total, edge) => total + edge.length, 0);
    if (length < 180 || length > reach * 5) continue;
    const primary = edges.reduce((total, edge) => total + (major(edge.profile) ? edge.length : 0), 0) / length;
    candidates.push({ edges, length, score: primary - Math.abs(length - reach * 3) / (reach * 6) });
  }
  return candidates.sort((a, b) => b.score - a.score);
}

export function routePosition(route, station) {
  let remaining = ((station % route.length) + route.length) % route.length;
  for (const edge of route.edges) {
    if (remaining <= edge.length) return { edge, station: edge.start + remaining * edge.direction, alongEdge: remaining };
    remaining -= edge.length;
  }
}

export function writeBusRoute(route, stops) {
  const coordinates = [route.edges[0].from.at];
  for (const edge of route.edges) {
    const points = cleanPoints(edge.profile.slice(Math.min(edge.start, edge.end), Math.max(edge.start, edge.end)).getCoordinates());
    if (edge.direction < 0) points.reverse();
    coordinates.push(...points.slice(1, -1), edge.to.at);
  }
  return { id: 1, length: route.length, geometry: write(line(coordinates)),
    legs: route.edges.map(edge => ({ roadId: edge.profile.id, direction: edge.direction, start: edge.start, end: edge.end })),
    stops };
}
