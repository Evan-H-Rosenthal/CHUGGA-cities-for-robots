import { COMMERCIAL, INDUSTRIAL, PARK, PRIMARY, RESIDENTIAL, USES, clamp, properties } from './config.js';
import { distanceField } from './world.js';

// Table II, restricted to attributes with nonzero weights.
const weights = {
  [RESIDENTIAL]: { elevation: 0.3, waterfront: 0.3, residential: 0.4 },
  [COMMERCIAL]: { flatness: 0.2, waterfront: 0.15, residential: 0.15, market: 0.4, commercialDistance: 0.1 },
  [INDUSTRIAL]: { flatness: 0.5, waterfront: 0.3, industrial: 0.1, primary: 0.1 },
  [PARK]: { ruggedness: 0.1, floodplain: 0.1, waterfront: 0.1, residential: 0.1, parkDistance: 0.4, antiWorth: 0.2 },
};
const densityAttribute = { [RESIDENTIAL]: 'residential', [COMMERCIAL]: 'commercial', [INDUSTRIAL]: 'industrial' };
const privateUses = USES.slice(0, 3);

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

function circleSum(w, sums, i, radius) {
  const cx = w.x(i);
  const cy = w.y(i);
  let sum = 0;
  let area = 0;
  for (let y = Math.max(0, cy - radius); y <= Math.min(w.rows - 1, cy + radius); y++) {
    const half = Math.floor(Math.sqrt(radius ** 2 - (y - cy) ** 2));
    const left = Math.max(0, cx - half);
    const right = Math.min(w.cols, cx + half + 1);
    const start = y * (w.cols + 1);
    sum += sums[start + right] - sums[start + left];
    area += right - left;
  }
  return [sum, area];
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

// Refresh spatial snapshots once per tick. The proposal adjusts local density
// and city-wide composition before measuring the gain.
export function valuation(w) {
  const attributes = Object.fromEntries([...new Set(['commercial', ...Object.values(weights).flatMap(Object.keys)])]
    .map(name => [name, new Float32Array(w.count)]));
  const raw = type => prefix(w, i => {
    const parcel = w.parcels.get(w.owner[i]);
    return parcel?.type === type ? parcel.population / parcel.cells.length : 0;
  });
  const density = privateUses.map(raw);
  const primary = distanceField(w, (_, i) => w.road[i] === PRIMARY).distance;
  const parkDistance = distanceField(w, (_, i) => w.parcels.get(w.owner[i])?.type === PARK).distance;
  const commercialDistance = distanceField(w, (_, i) => w.parcels.get(w.owner[i])?.type === COMMERCIAL).distance;
  const height = prefix(w, i => w.elevation[i]);
  const squared = prefix(w, i => w.elevation[i] ** 2);
  const maxDistance = w.cols + w.rows;
  const fallbackDistance = distance => distance < 0 ? maxDistance : distance;
  const means = {};
  for (let i = 0; i < w.count; i++) {
    if (w.water[i]) continue;
    const [sum, area] = circleSum(w, height, i, 5);
    const variance = Math.max(0, circleSum(w, squared, i, 5)[0] / area - (sum / area) ** 2);
    attributes.elevation[i] = Math.exp(-((w.elevation[i] - w.meanElevation - 4) ** 2) / 128);
    attributes.flatness[i] = Math.exp(-variance);
    attributes.ruggedness[i] = variance;
    attributes.floodplain[i] = 1 / Math.max(1, w.elevation[i]) ** 2;
    attributes.waterfront[i] = (1 + fallbackDistance(w.waterDistance[i])) ** -2;
    attributes.primary[i] = Math.exp(-fallbackDistance(primary[i]));
    for (const [n, type] of privateUses.entries()) {
      const [localPopulation, area] = circleSum(w, density[n], i, 9);
      attributes[densityAttribute[type]][i] = localPopulation / area;
    }
    const parcel = w.parcels.get(w.owner[i]);
    attributes.market[i] = 0.5 * (1 + attributes.primary[i]) * attributes.commercial[i] /
      (parcel?.type === COMMERCIAL ? Math.sqrt(parcel.cells.length) : 1);
    attributes.parkDistance[i] = fallbackDistance(parkDistance[i]);
    attributes.commercialDistance[i] = fallbackDistance(commercialDistance[i]);
  }

  function updateMean(name) {
    means[name] = attributes[name].reduce((sum, value) => sum + value, 0) / w.dry;
  }
  for (const name of Object.keys(attributes)) updateMean(name);

  function weighted(type, i, changes = {}) {
    return Object.entries(weights[type]).reduce((sum, [name, weight]) => sum +
      weight * normalize(changes[name] ?? attributes[name][i], means[name]), 0);
  }

  for (let i = 0; i < w.count; i++) {
    if (w.water[i]) continue;
    attributes.antiWorth[i] = 1 / privateUses.reduce((sum, type) => sum + 1 / Math.max(0.02, weighted(type, i)), 0);
  }
  updateMean('antiWorth');

  const stats = totals(w);
  const shares = w.config.preferences.slice(0, 3);
  const landTotal = shares.reduce((sum, share) => sum + share, 0);
  const desiredPopulation = shares.map((share, i) => share * properties[i + 1].initial);
  const populationTotal = desiredPopulation.reduce((sum, share) => sum + share, 0);

  function value(type, i, parcel, proposal) {
    const changes = {};
    if (proposal) {
      for (const use of privateUses) {
        const delta = (proposal.type === use ? proposal.population : 0) -
          (parcel?.type === use ? parcel.population : 0);
        const name = densityAttribute[use];
        changes[name] = Math.max(0, attributes[name][i] + delta / 240);
      }
      changes.market = 0.5 * (1 + attributes.primary[i]) * changes.commercial /
        (proposal.type === COMMERCIAL ? Math.sqrt(proposal.cells.length) : 1);
    }
    const honey = w.pull[i] * (type === PARK ? 0.02 : 0.11);
    const localIndustrial = changes.industrial ?? attributes.industrial[i];
    const localCommercial = changes.commercial ?? attributes.commercial[i];
    const proximity = {
      [RESIDENTIAL]: 0.8 + 0.2 * 10 ** -localIndustrial,
      [COMMERCIAL]: 0.8 + 0.2 * 10 ** -attributes.parkDistance[i],
      [INDUSTRIAL]: 0.4 + 0.2 * 10 ** -(changes.residential ?? attributes.residential[i]) +
        0.4 * 10 ** -attributes.parkDistance[i],
      [PARK]: 0.7 * 10 ** -localIndustrial + 0.3 * 10 ** -localCommercial,
    }[type];
    const attraction = weighted(type, i, changes);
    if (type === PARK) return proximity * attraction + honey;

    function constraint(current, desired, previous, next) {
      // Small prior lets the first few parcels form before composition stabilizes.
      const total = privateUses.reduce((sum, t) => sum + current[t], 0) + 35;
      return compositionPenalty(((current[type] + 35 * desired) + (proposal?.type === type ? next : 0) -
        (proposal && parcel?.type === type ? previous : 0)) /
        (total + (proposal ? next - previous : 0)), desired);
    }

    const land = constraint(stats.land, shares[type - 1] / (landTotal || 1),
      parcel?.cells.length ?? 0, proposal?.cells.length ?? 0);
    const population = constraint(stats.population, desiredPopulation[type - 1] / (populationTotal || 1),
      parcel?.population ?? 0, proposal?.population ?? 0);
    const initial = properties[type].initial * w.config.density / 100;
    const local = proposal?.type === type ? proposal : parcel?.type === type ? parcel : null;
    const developedDensity = local ? local.population / local.cells.length : initial;
    let reference = initial;
    for (const n of w.neighbors[i]) {
      const neighbor = w.parcels.get(w.owner[n]);
      if (neighbor?.type === type) reference = Math.min(reference, neighbor.population / neighbor.cells.length);
    }
    const smoothness = clamp(Math.log(Math.max(1, 4.2 - developedDensity / reference)) / Math.log(3), 0, 1);
    return land * population * proximity * smoothness * attraction + honey;
  }

  return { value, stats };
}
