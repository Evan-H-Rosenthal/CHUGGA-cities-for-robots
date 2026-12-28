import assert from 'node:assert/strict';
import { createUrbanSimulation, urbanExperiments } from '../../experiments/urban/index.js';
import { angle, cut, EPS, headingDelta, onSegment } from '../../src/engine/geometry/urban-geometry.js';
import { distance } from '../../src/engine/geometry/street-vectors.js';

function metrics(sim, city) {
  const { graph, terrain } = sim;
  for (const edge of graph.edges.values()) {
    const [a, b] = graph.pointsOf(edge);
    assert(distance(a, b) > EPS && terrain.clear(a, b), 'invalid road segment');
    for (const other of graph.nearby(a, b)) {
      if (other.id <= edge.id) continue;
      const [c, d] = graph.pointsOf(other);
      const endpoints = [edge.a, edge.b].filter(id => id === other.a || id === other.b);
      const hit = cut(a, b, c, d);
      if (hit) assert(endpoints.length, 'unnoded intersection near ' + JSON.stringify(hit.p));
      else {
        for (const p of [a, b]) assert(!onSegment(p, c, d) || distance(p, c) < EPS || distance(p, d) < EPS);
        for (const p of [c, d]) assert(!onSegment(p, a, b) || distance(p, a) < EPS || distance(p, b) < EPS);
      }
    }
  }
  assert(city.components === 1 && city.blocks.length >= 8);
  const widths = city.blocks.map(block => block.width).sort((a, b) => a - b);
  const areas = city.blocks.map(block => block.area).sort((a, b) => a - b);
  assert(widths[0] >= 12 && areas[0] >= 260);
  let acute = 0, junctions = 0;
  for (const [i, peers] of graph.adjacency()) {
    if (peers.length < 3) continue;
    junctions++;
    const headings = peers.map(j => angle(graph.nodes[i], graph.nodes[j])).sort((a, b) => a - b);
    if (headings.some((a, i) => Math.abs(headingDelta(a, headings[(i + 1) % headings.length])) < Math.PI / 9)) acute++;
  }
  return { junctions, acute, medianWidth: Math.round(widths[widths.length >> 1]), medianArea: Math.round(areas[areas.length >> 1]) };
}

for (const [width, height] of [[500, 500], [1000, 850]]) {
  for (const { id } of urbanExperiments) {
    const layouts = [];
    for (const seed of ['42', '99', '300']) {
      const start = performance.now();
      const sim = createUrbanSimulation(id, seed, { width, height });
      while (sim.step?.()) {}
      const city = sim.snapshot();
      const elapsed = Math.round(performance.now() - start);
      assert.equal(city.width, width);
      assert.equal(city.height, height);
      const footprint = new Set();
      for (const edge of city.roads) {
        const a = city.nodes[edge.a], b = city.nodes[edge.b];
        const count = Math.ceil(distance(a, b) / 9);
        for (let i = 0; i <= count; i++) {
          footprint.add(Math.floor((a.x + (b.x - a.x) * i / count) / 20) + ',' +
            Math.floor((a.y + (b.y - a.y) * i / count) / 20));
        }
      }
      const overlap = layouts.length ? [...footprint].filter(key => layouts[0].has(key)).length /
        new Set([...footprint, ...layouts[0]]).size : null;
      if (overlap !== null) assert(overlap < 0.85);
      layouts.push(footprint);
      console.log(JSON.stringify({ id, width, height, seed, ms: elapsed, blocks: city.blocks.length,
        reservedOrSmallFaces: city.residual, components: city.components, ...metrics(sim, city),
        overlap: overlap?.toFixed(2), routes: city.status.investments }));
    }
  }
}
