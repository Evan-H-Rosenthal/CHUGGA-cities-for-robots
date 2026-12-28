import assert from 'node:assert/strict';
import { createSimulation } from '../../experiments/agents/index.js';
import { closestPoint, distance } from '../../src/engine/geometry/street-vectors.js';
import { PATCH } from '../../experiments/agents/config.js';

const on = (p, points) => points.slice(1).some((b, i) => distance(p, closestPoint(p, points[i], b)) < 1e-5);
const percent = (n, d) => +(100 * n / d).toFixed(1);

for (const [width, height] of [[780, 632], [1464, 1098]]) {
  const footprints = [];
  for (const seed of ['42', '99', '300']) {
    const sim = createSimulation(seed, { width, height, profile: 'suburban' }, 'agent-tract');
    for (let tick = 0; tick < 200; tick++) sim.step();
    const city = sim.snapshot('vector');
    const { areas, tractStats, tracts, vector } = city;
    const programs = {};
    const owned = new Set();
    const lengths = [];
    let attached = 0;
    for (const tract of tracts) {
      const xs = tract.polygon.map(p => p.x), ys = tract.polygon.map(p => p.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      assert(x0 >= -1e-6 && y0 >= -1e-6 && x1 <= width + 1e-6 && y1 <= height + 1e-6);
      for (let x = Math.round(x0 / PATCH); x < Math.round(x1 / PATCH); x++) {
        for (let y = Math.round(y0 / PATCH); y < Math.round(y1 / PATCH); y++) {
          const key = x + ',' + y;
          assert(!owned.has(key), 'tracts must not overlap');
          owned.add(key);
        }
      }
      if (tract.program) {
        programs[tract.program] = (programs[tract.program] ?? 0) + 1;
        const drive = tract.features.find(feature => feature.kind === 'access');
        assert(drive);
        assert(vector.roads.some(road => !road.d.includes('Q') && on(drive.points[0], [road.start, road.end])),
          'commercial driveway must meet a continuous arterial or collector');
      }
      if (tract.type !== 'residential') continue;
      assert(tract.roads.some(road => road.type === 'collector' && on(tract.entrances[0], road.points)));
      assert(vector.roads.some(road => [road.start, road.end].some(p => distance(p, tract.entrances[0]) < 1e-5)));
      const connected = new Set([0]);
      for (let pass = 0; pass < tract.roads.length; pass++) {
        for (const [i, road] of tract.roads.entries()) {
          if ([...connected].some(j => road.points.some(p => on(p, tract.roads[j].points)) ||
              tract.roads[j].points.some(p => on(p, road.points)))) connected.add(i);
        }
      }
      assert.equal(connected.size, tract.roads.length);
      attached++;
      for (const lot of tract.lots) {
        assert(tract.roads.some(road => road.type === 'local' && on(lot.access, road.points)));
        lengths.push(distance(lot.polygon[0], lot.polygon[1]));
        assert(lot.polygon.every(p => p.x >= x0 - 1e-6 && p.x <= x1 + 1e-6 && p.y >= y0 - 1e-6 && p.y <= y1 + 1e-6));
      }
    }
    const parent = new Map();
    function root(cell) {
      if (!parent.has(cell)) parent.set(cell, cell);
      while (parent.get(cell) !== cell) cell = parent.get(cell);
      return cell;
    }
    for (const road of vector.roads) parent.set(root(road.first), root(road.last));
    const components = new Set([...parent.keys()].map(root)).size;
    const againstFirst = footprints.length
      ? percent([...owned].filter(key => footprints[0].has(key)).length, new Set([...owned, ...footprints[0]]).size) : null;
    footprints.push(owned);
    console.log(JSON.stringify({
      width, height, seed, tick: city.tick, terrain: city.terrain, tracts: tractStats.count,
      developed: percent(areas.road + areas.residential + areas.commercial + areas.park, width * height - areas.water),
      lotUtilization: percent(tractStats.lotArea, areas.residential), lots: tractStats.lots,
      frontageRange: [+Math.min(...lengths).toFixed(1), +Math.max(...lengths).toFixed(1)],
      attached, components, programs, overlapWithSeed42: againstFirst,
    }));
  }
}
