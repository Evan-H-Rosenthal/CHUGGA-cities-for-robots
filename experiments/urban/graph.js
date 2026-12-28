import { distance } from '../../src/engine/geometry/street-vectors.js';
import { angle, area, contains, cut, EPS, onSegment, thickness } from '../../src/engine/geometry/urban-geometry.js';

const strength = { local: 0, collector: 1, arterial: 2 };
const edgeKey = (a, b) => Math.min(a, b) + ':' + Math.max(a, b);
const TILE = 64;

export function roadGraph(terrain) {
  const nodes = [];
  const locations = new Map();
  const edges = new Map();
  const buckets = new Map();
  const key = (x, y) => x + ':' + y;
  const grid = p => [Math.round(p.x * 1e5), Math.round(p.y * 1e5)];

  function node(p) {
    const [x, y] = grid(p);
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) {
      const id = locations.get(key(i, j));
      if (id !== undefined && distance(nodes[id], p) < EPS) return id;
    }
    const id = nodes.length;
    nodes.push({ x: p.x, y: p.y });
    locations.set(key(x, y), id);
    return id;
  }

  function* tiles(a, b, padding = 0) {
    for (let y = Math.floor((Math.min(a.y, b.y) - padding) / TILE); y <= Math.floor((Math.max(a.y, b.y) + padding) / TILE); y++) {
      for (let x = Math.floor((Math.min(a.x, b.x) - padding) / TILE); x <= Math.floor((Math.max(a.x, b.x) + padding) / TILE); x++) yield key(x, y);
    }
  }

  function nearby(a, b = a, padding = 0) {
    const result = new Set();
    for (const tile of tiles(a, b, padding)) for (const id of buckets.get(tile) ?? []) result.add(id);
    return [...result].map(id => edges.get(id));
  }

  function add(a, b, type) {
    if (a === b) return false;
    const id = edgeKey(a, b);
    const prior = edges.get(id);
    if (prior) {
      if (strength[type] > strength[prior.type]) prior.type = type;
      return false;
    }
    edges.set(id, { id, a, b, type });
    for (const tile of tiles(nodes[a], nodes[b], EPS)) {
      if (!buckets.has(tile)) buckets.set(tile, new Set());
      buckets.get(tile).add(id);
    }
    return true;
  }

  function remove(edge) {
    edges.delete(edge.id);
    for (const tile of tiles(nodes[edge.a], nodes[edge.b], EPS)) buckets.get(tile).delete(edge.id);
  }

  function pointsOf(edge) { return [nodes[edge.a], nodes[edge.b]]; }

  function insert(a, b, type) {
    if (distance(a, b) < EPS || !terrain.clear(a, b)) return false;
    const splits = new Set([node(a), node(b)]);
    const pending = [];
    for (const edge of nearby(a, b, EPS)) {
      const [c, d] = pointsOf(edge);
      const hit = cut(a, b, c, d);
      const shared = hit ? [hit.p] : [a, b, c, d].filter(p => onSegment(p, a, b) && onSegment(p, c, d));
      if (!shared.length) continue;
      const ids = shared.map(node);
      ids.forEach(id => splits.add(id));
      const interior = [...new Set(ids)].filter(id => id !== edge.a && id !== edge.b);
      if (interior.length) pending.push({ edge, interior });
    }
    for (const { edge, interior } of pending) {
      remove(edge);
      const list = [edge.a, ...interior, edge.b].sort((i, j) => distance(nodes[edge.a], nodes[i]) - distance(nodes[edge.a], nodes[j]));
      for (let i = 1; i < list.length; i++) add(list[i - 1], list[i], edge.type);
    }
    const list = [...splits].sort((i, j) => distance(a, nodes[i]) - distance(a, nodes[j]));
    let changed = false;
    for (let i = 1; i < list.length; i++) changed = add(list[i - 1], list[i], type) || changed;
    return changed;
  }

  function path(points, type) {
    let changed = false;
    for (let i = 1; i < points.length; i++) changed = insert(points[i - 1], points[i], type) || changed;
    return changed;
  }

  function adjacency(filter = () => true) {
    const connections = new Map();
    for (const edge of edges.values()) {
      if (!filter(edge)) continue;
      if (!connections.has(edge.a)) connections.set(edge.a, []);
      if (!connections.has(edge.b)) connections.set(edge.b, []);
      connections.get(edge.a).push(edge.b);
      connections.get(edge.b).push(edge.a);
    }
    return connections;
  }

  function components() {
    const links = adjacency();
    const seen = new Set();
    const groups = [];
    for (const root of links.keys()) {
      if (seen.has(root)) continue;
      const group = [root];
      seen.add(root);
      for (const i of group) for (const j of links.get(i)) if (!seen.has(j)) {
        seen.add(j);
        group.push(j);
      }
      groups.push(group);
    }
    return groups.sort((a, b) => b.length - a.length);
  }

  function largest() {
    const keep = new Set(components()[0]);
    for (const edge of edges.values()) if (!keep.has(edge.a)) remove(edge);
  }

  function faces(filter) {
    const links = adjacency(filter);
    const discovered = new Map();
    const bridges = new Set();
    let clock = 0;
    // Bridges are part of street access, but cannot bound a block.
    for (const root of links.keys()) {
      if (discovered.has(root)) continue;
      discovered.set(root, ++clock);
      const stack = [{ i: root, parent: -1, cursor: 0, low: clock }];
      while (stack.length) {
        const head = stack.at(-1);
        const peer = links.get(head.i)[head.cursor++];
        if (peer === head.parent) continue;
        if (peer === undefined) {
          stack.pop();
          if (stack.length) {
            const parent = stack.at(-1);
            if (head.low > discovered.get(parent.i)) bridges.add(edgeKey(head.i, parent.i));
            parent.low = Math.min(parent.low, head.low);
          }
        } else if (discovered.has(peer)) {
          head.low = Math.min(head.low, discovered.get(peer));
        } else {
          discovered.set(peer, ++clock);
          stack.push({ i: peer, parent: head.i, cursor: 0, low: clock });
        }
      }
    }
    for (const [i, peers] of links) links.set(i, peers.filter(j => !bridges.has(edgeKey(i, j)))
      .sort((a, b) => angle(nodes[i], nodes[a]) - angle(nodes[i], nodes[b])));
    const visited = new Set();
    const blocks = [];
    for (const [root, peers] of links) for (const next of peers) {
      let a = root, b = next;
      const ids = [];
      while (!visited.has(a + ':' + b)) {
        visited.add(a + ':' + b);
        ids.push(a);
        const at = links.get(b);
        const after = at[(at.indexOf(a) + at.length - 1) % at.length];
        a = b; b = after;
      }
      if (ids.length < 3 || new Set(ids).size !== ids.length) continue;
      const ring = ids.map(i => nodes[i]);
      const size = area(ring);
      if (size <= 1) continue;
      const reserved = terrain.masks.some(mask => mask.ring.some(p => contains(ring, p, false)) ||
        ring.some(p => contains(mask.ring, p, false)));
      blocks.push({ ring, area: size, width: thickness(ring), reserved });
    }
    return blocks;
  }

  return { nodes, edges, nearby, pointsOf, insert, path, adjacency, components, largest, faces };
}
