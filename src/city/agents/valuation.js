import { COMMERCIAL, INDUSTRIAL, PARK, PRIMARY, RESIDENTIAL, USES, clamp, properties } from './config.js';
import { distanceField } from './world.js';

// Table II, restricted to attributes with nonzero weights.
const weights = {
  [RESIDENTIAL]: [['elevation', 0.3], ['waterfront', 0.3], ['residential', 0.4]],
  [COMMERCIAL]: [['flatness', 0.2], ['waterfront', 0.15], ['residential', 0.15], ['market', 0.4], ['commercialDistance', 0.1]],
  [INDUSTRIAL]: [['flatness', 0.5], ['waterfront', 0.3], ['industrial', 0.1], ['primary', 0.1]],
  [PARK]: [['ruggedness', 0.1], ['floodplain', 0.1], ['waterfront', 0.1], ['residential', 0.1], ['parkDistance', 0.4], ['antiWorth', 0.2]],
};
const densityName = ['', 'residential', 'commercial', 'industrial'];
const privateUses = USES.slice(0, 3);
const terrainNames = ['elevation', 'flatness', 'ruggedness', 'floodplain', 'waterfront'];
const dynamicNames = ['residential', 'commercial', 'industrial', 'primary', 'market', 'commercialDistance', 'parkDistance', 'antiWorth'];
const landNames = [...terrainNames, ...dynamicNames];
const spans = Object.fromEntries([5, 9].map(radius => [radius, Array.from({ length: radius * 2 + 1 },
  (_, row) => Math.floor(Math.sqrt(radius ** 2 - (row - radius) ** 2)))]));
const LOG3 = Math.log(3);

export function normalize(value, mean) {
  if (value === 0) return mean === 0 ? 1 : 0;
  if (mean === 0) return 2;
  return value <= mean ? 2 ** (1 - mean / value) : 2 - 2 ** (1 - value / mean);
}

export function compositionPenalty(actual, desired) {
  if (!desired) return 0;
  return Math.max(0.1, 1 - (0.9 * (actual / desired - 1)) ** 2);
}

function prefix(w, read) {
  const sums = new Float64Array(w.rows * (w.cols + 1));
  for (let y = 0; y < w.rows; y++) {
    const row = y * (w.cols + 1);
    for (let x = 0; x < w.cols; x++) sums[row + x + 1] = sums[row + x] + read(y * w.cols + x);
  }
  return sums;
}

function disk(w, sums, i, radius) {
  const cx = w.x(i);
  const cy = w.y(i);
  let sum = 0;
  for (let y = Math.max(0, cy - radius); y <= Math.min(w.rows - 1, cy + radius); y++) {
    const half = spans[radius][y - cy + radius];
    const start = y * (w.cols + 1);
    const left = Math.max(0, cx - half);
    const right = Math.min(w.cols, cx + half + 1);
    sum += sums ? sums[start + right] - sums[start + left] : right - left;
  }
  return sum;
}

export function totals(w) {
  const land = [0, 0, 0, 0, 0];
  const population = [0, 0, 0, 0, 0];
  for (const parcel of w.parcels.values()) {
    land[parcel.type] += parcel.cells.length;
    population[parcel.type] += parcel.population;
  }
  return { land, population };
}

export function createMarket(w) {
  const raw = Object.fromEntries(landNames.map(name => [name, new Float64Array(w.count)]));
  const normalized = Object.fromEntries(landNames.map(name => [name, new Float64Array(w.count)]));
  const means = {};
  const stats = totals(w);
  const weighted = USES.map(() => new Float64Array(w.count));
  const densityDenominator = new Float64Array(w.count);
  const far = w.cols + w.rows;
  const distance = value => value < 0 ? far : value;
  const heights = prefix(w, i => w.elevation[i]);
  const squares = prefix(w, i => w.elevation[i] ** 2);
  const shares = w.config.preferences.slice(0, 3);
  const populationShares = shares.map((share, i) => share * properties[i + 1].initial);
  const proportions = list => list.map(value => value / (list.reduce((a, b) => a + b, 0) || 1));
  const landTargets = proportions(shares);
  const populationTargets = proportions(populationShares);
  let revision = 0;
  let refreshed = -1;
  let lastTick = -1;
  let primaryRevision = -1;
  let parkRevision = -1;
  let commercialRevision = -1;
  let primaryField;
  let parkField;
  let commercialField;

  function normalizeFields(names) {
    for (const name of names) {
      means[name] = raw[name].reduce((sum, value) => sum + value, 0) / w.dry;
      for (let i = 0; i < w.count; i++) normalized[name][i] = normalize(raw[name][i], means[name]);
    }
  }

  for (let i = 0; i < w.count; i++) {
    if (w.water[i]) continue;
    const area = disk(w, null, i, 5);
    const average = disk(w, heights, i, 5) / area;
    const variance = Math.max(0, disk(w, squares, i, 5) / area - average ** 2);
    raw.elevation[i] = Math.exp(-((w.elevation[i] - w.meanElevation - 4) ** 2) / 128);
    raw.flatness[i] = Math.exp(-variance);
    raw.ruggedness[i] = variance;
    raw.floodplain[i] = 1 / Math.max(1, w.elevation[i]) ** 2;
    raw.waterfront[i] = (1 + distance(w.waterDistance[i])) ** -2;
    densityDenominator[i] = disk(w, null, i, 9);
  }
  normalizeFields(terrainNames);

  function refresh(force = false) {
    if (!force && refreshed === revision && primaryRevision === w.primaryRevision) return;
    if (!force && lastTick >= 0 && w.tick - lastTick < 4) return;
    if (primaryRevision !== w.primaryRevision) {
      primaryField = distanceField(w, (_, i) => w.road[i] === PRIMARY).distance;
      primaryRevision = w.primaryRevision;
    }
    if (parkRevision !== w.parkRevision) {
      parkField = distanceField(w, (_, i) => w.parcels.get(w.owner[i])?.type === PARK).distance;
      parkRevision = w.parkRevision;
    }
    if (commercialRevision !== w.commercialRevision) {
      commercialField = distanceField(w, (_, i) => w.parcels.get(w.owner[i])?.type === COMMERCIAL).distance;
      commercialRevision = w.commercialRevision;
    }
    const density = privateUses.map(type => prefix(w, i => {
      const parcel = w.parcels.get(w.owner[i]);
      return parcel?.type === type ? parcel.population / parcel.cells.length : 0;
    }));
    for (let i = 0; i < w.count; i++) {
      if (w.water[i]) continue;
      const parcel = w.parcels.get(w.owner[i]);
      raw.primary[i] = Math.exp(-distance(primaryField[i]));
      for (let n = 0; n < density.length; n++) {
        raw[densityName[n + 1]][i] = disk(w, density[n], i, 9) / densityDenominator[i];
      }
      let commercialSize = parcel?.type === COMMERCIAL ? parcel.cells.length : 1;
      for (const n of w.neighbors[i]) {
        const neighbor = w.parcels.get(w.owner[n]);
        if (neighbor?.type === COMMERCIAL) commercialSize = Math.max(commercialSize, neighbor.cells.length);
      }
      raw.market[i] = 0.5 * (1 + raw.primary[i]) * raw.commercial[i] / commercialSize;
      raw.parkDistance[i] = distance(parkField[i]);
      raw.commercialDistance[i] = distance(commercialField[i]);
    }
    normalizeFields(dynamicNames.slice(0, -1));
    for (let i = 0; i < w.count; i++) {
      if (w.water[i]) continue;
      let inverse = 0;
      for (const type of privateUses) {
        let value = 0;
        for (const [name, weight] of weights[type]) value += weight * normalized[name][i];
        weighted[type - 1][i] = value;
        inverse += 1 / Math.max(0.02, value);
      }
      raw.antiWorth[i] = 1 / inverse;
    }
    normalizeFields(['antiWorth']);
    for (let i = 0; i < w.count; i++) {
      if (w.water[i]) continue;
      let value = 0;
      for (const [name, weight] of weights[PARK]) value += weight * normalized[name][i];
      weighted[PARK - 1][i] = value;
    }
    lastTick = w.tick;
    refreshed = revision;
  }

  function commit(prior, parcel) {
    revision++;
    if (prior) {
      stats.land[prior.type] -= prior.cells.length;
      stats.population[prior.type] -= prior.population;
    }
    stats.land[parcel.type] += parcel.cells.length;
    stats.population[parcel.type] += parcel.population;
    if (parcel.type === PARK && !prior) w.parkRevision++;
    if ((parcel.type === COMMERCIAL || prior?.type === COMMERCIAL) && parcel.action !== 'Improved') w.commercialRevision++;
  }

  function factors(type, original, proposal) {
    if (type === PARK) return 1;
    const ratio = (field, target, before, after) => {
      const priorUse = original && proposal ? original.type : 0;
      const nextUse = proposal?.type ?? 0;
      const all = field[1] + field[2] + field[3];
      const total = all + 35 + (nextUse ? after : 0) - (priorUse ? before : 0);
      const own = field[type] + 35 * target + (nextUse === type ? after : 0) - (priorUse === type ? before : 0);
      return compositionPenalty(own / total, target);
    };
    return ratio(stats.land, landTargets[type - 1], original?.cells.length ?? 0, proposal?.cells.length ?? 0) *
      ratio(stats.population, populationTargets[type - 1], original?.population ?? 0, proposal?.population ?? 0);
  }

  function value(type, i, original, proposal, composition = factors(type, original, proposal)) {
    const delta = use => proposal
      ? ((proposal.type === use ? proposal.population : 0) - (original?.type === use ? original.population : 0))
        / densityDenominator[i]
      : 0;
    const residential = Math.max(0, raw.residential[i] + delta(RESIDENTIAL));
    const commercial = Math.max(0, raw.commercial[i] + delta(COMMERCIAL));
    const industrial = Math.max(0, raw.industrial[i] + delta(INDUSTRIAL));
    let attraction = weighted[type - 1][i];
    if (proposal) {
      for (const [name, weight] of weights[type]) {
        let next;
        if (name === 'residential') next = residential;
        if (name === 'industrial') next = industrial;
        if (name === 'market') next = 0.5 * (1 + raw.primary[i]) * commercial /
          (proposal.type === COMMERCIAL ? proposal.cells.length : 1);
        if (next !== undefined) attraction += weight * (normalize(next, means[name]) - normalized[name][i]);
      }
    }

    const honey = w.pull[i] * (type === PARK ? 0.02 : 0.11);
    const parkTerm = 10 ** -raw.parkDistance[i];
    if (type === PARK) return (0.7 * 10 ** -industrial + 0.3 * 10 ** -commercial) * attraction + honey;
    const proximity = type === RESIDENTIAL ? 0.8 + 0.2 * 10 ** -industrial
      : type === COMMERCIAL ? 0.8 + 0.2 * parkTerm : 0.4 + 0.2 * 10 ** -residential + 0.4 * parkTerm;
    const initial = properties[type].initial * w.config.density / 100;
    const local = proposal?.type === type ? proposal : original?.type === type ? original : null;
    if (!local) return composition * proximity * attraction + honey;
    let reference = initial;
    for (const n of w.neighbors[i]) {
      const neighbor = w.parcels.get(w.owner[n]);
      // The proposal's own lot is not a neighboring parcel.
      if (neighbor?.type === type && neighbor.id !== local.id) {
        reference = Math.min(reference, neighbor.population / neighbor.cells.length);
      }
    }
    const smoothness = clamp(Math.log(Math.max(1, 4.2 - local.population / local.cells.length / reference)) / LOG3, 0, 1);
    return composition * proximity * smoothness * attraction + honey;
  }

  return { commit, factors, refresh, value, stats };
}
