import { PARK, PATCH, PRIMARY, TERTIARY, USE_NAME } from './config.js';
import { parcelPolygon, vectorRoads } from './vector.js';
import { totals } from './valuation.js';
import { cellArea, position } from './world.js';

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

export function summary(w, seed) {
  const areas = { water: 0, road: 0, residential: 0, commercial: 0, industrial: 0, park: 0 };
  for (let i = 0; i < w.count; i++) {
    if (w.road[i]) areas.road += cellArea(w, i);
    else if (w.water[i]) areas.water += cellArea(w, i);
    else if (w.owner[i]) areas[USE_NAME[w.parcels.get(w.owner[i]).type]] += cellArea(w, i);
  }
  const stats = totals(w);
  return {
    seed, tick: w.tick, config: w.config, terrain: w.terrain,
    width: w.config.width, height: w.config.height, columns: w.cols, rows: w.rows, patchMeters: PATCH,
    areas, parcels: w.parcels.size, population: stats.population.reduce((sum, p) => sum + p, 0),
    diagnostics: { ...w.diagnostics, rejected: { ...w.diagnostics.rejected } },
    events: w.events.map(event => ({ ...event, use: event.type ? USE_NAME[event.type] : 'road' })),
  };
}

function add(groups, group, key, path) {
  const paths = groups[group][key] ??= [];
  paths.push(path);
}

function raster(w, groups, terrainOnly) {
  for (let y = 0; y < w.rows; y++) {
    const previous = {};
    const start = {};
    for (let x = 0; x <= w.cols; x++) {
      const i = w.index(x, y);
      const labels = {};
      if (i >= 0) {
        labels.terrain = w.water[i] ? 'water' : '';
        if (!terrainOnly) {
          const parcel = w.parcels.get(w.owner[i]);
          const road = w.road[i];
          labels.uses = parcel ? USE_NAME[parcel.type] : '';
          labels.roads = road === PRIMARY ? 'arterial' : road === TERTIARY ? 'local' : '';
          labels.age = parcel || road ? String(ageBand(w.tick - (parcel?.born ?? w.roadAge[i]))) : '';
          labels.density = parcel && parcel.type !== PARK ? String(densityBand(parcel.population / parcel.cells.length)) : '';
          labels.recent = w.tick && (parcel?.changed === w.tick || (road && w.roadAge[i] === w.tick)) ? 'new' : '';
        }
      }
      for (const key of Object.keys(groups)) {
        const name = labels[key];
        if (previous[key] === name) continue;
        if (previous[key]) add(groups, key, previous[key], rowPath(w, start[key], y, x));
        previous[key] = name;
        start[key] = x;
      }
    }
  }
}

export function snapshot(w, seed, format) {
  const groups = { terrain: {}, uses: {}, roads: {}, age: {}, density: {}, recent: {} };
  const vectorized = format === 'vector';
  raster(w, groups, vectorized);
  const parcels = [];
  for (const parcel of w.parcels.values()) {
    const outline = parcelPolygon(w, parcel);
    parcels.push(outline);
    if (!vectorized) continue;
    add(groups, 'uses', USE_NAME[parcel.type], outline);
    add(groups, 'age', ageBand(w.tick - parcel.born), outline);
    if (parcel.type !== PARK) add(groups, 'density', densityBand(parcel.population / parcel.cells.length), outline);
    if (parcel.changed === w.tick && w.tick) add(groups, 'recent', 'new', outline);
  }

  const layers = Object.fromEntries(Object.entries(groups).map(([group, paths]) =>
    [group, Object.fromEntries(Object.entries(paths).map(([name, path]) => [name, path.join('')]))]));
  const agents = w.agents.filter(agent => agent.at >= 0).map(agent => ({
    id: agent.id, role: agent.role, type: agent.type ? USE_NAME[agent.type] : 'road',
    status: agent.status, committed: agent.changed === w.tick, ...position(w, agent.at),
  }));
  const vector = vectorized ? vectorRoads(w) : null;
  if (vector) for (const road of vector.roads) road.age = ageBand(w.tick - road.born);
  return { ...summary(w, seed), format, layers, borders: parcels.join(''), agents, vector };
}

export function inspectParcel(w, x, y) {
  if (x < 0 || y < 0 || x >= w.config.width || y >= w.config.height) return null;
  const i = w.index(Math.floor(x / PATCH), Math.floor(y / PATCH));
  const parcel = w.parcels.get(w.owner[i]);
  if (!parcel) return null;
  return {
    id: parcel.id,
    use: USE_NAME[parcel.type],
    area: parcel.cells.reduce((sum, cell) => sum + cellArea(w, cell), 0),
    population: parcel.population,
    age: w.tick - parcel.born,
    born: parcel.born,
    patches: parcel.cells.map(cell => ({ column: w.x(cell) + 1, row: w.y(cell) + 1 })),
    outline: parcelPolygon(w, parcel),
  };
}
