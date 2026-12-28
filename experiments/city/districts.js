import { dot, point, sub } from '../../src/engine/geometry/street-vectors.js';
import { bounds, CITY_SIZE, clip, horizontalSpan, rectangle } from '../../src/engine/geometry/lot-geometry.js';

export function majorRoads(random) {
  const x = 430 + 140 * random();
  const y = 430 + 140 * random();
  const roads = [
    { type: 'arterial', points: [point(0, y), point(x, y), point(CITY_SIZE, y)] },
    { type: 'arterial', points: [point(x, 0), point(x, y), point(x, CITY_SIZE)] },
  ];
  const quadrants = [];
  for (const [left, right] of [[13, x - 13], [x + 13, CITY_SIZE - 13]]) {
    for (const side of [-1, 1]) {
      const depth = (side === -1 ? y : CITY_SIZE - y) - 10;
      quadrants.push({
        polygon: rectangle(left, 0, right - left, depth),
        frontage: y, side, intersection: x, heading: (random() - 0.5) * 0.14,
      });
    }
  }
  return { roads, quadrants };
}

// Power cells use squared distances minus weights (in square meters).
function powerCells(block, random, count) {
  const { left, right, back } = bounds(block.polygon);
  const step = (right - left) / count;
  const sites = Array.from({ length: count }, (_, i) => ({
    p: point(left + (i + 0.5 + (random() - 0.5) * 0.17) * step, back * 0.5 + (random() - 0.5) * 12),
    weight: (random() - 0.5) * step ** 2 * 0.3,
  }));

  return sites.map(site => {
    let polygon = block.polygon;
    for (const other of sites) {
      if (other === site) continue;
      const normal = sub(other.p, site.p);
      const offset = (dot(other.p, other.p) - other.weight - dot(site.p, site.p) + site.weight) / 2;
      polygon = clip(polygon, normal, offset);
    }
    return { ...block, polygon };
  });
}

function splitResidential(block, random) {
  const [left, right] = horizontalSpan(block.polygon, 0);
  if (right - left < 270) return [block];
  const cut = left + (right - left) * (0.45 + 0.1 * random());
  return [clip(block.polygon, point(1, 0), cut), clip(block.polygon, point(-1, 0), -cut)]
    .flatMap(polygon => splitResidential({ ...block, polygon }, random));
}

export function planDistricts(quadrants, random, approach) {
  if (approach === 'commercial') {
    const programs = ['strip-mall', 'big-box', 'standalone', 'urban-corridor'];
    const offset = Math.floor(random() * programs.length);
    return quadrants.map((block, i) => ({
      ...block, use: 'commercial', program: programs[(i + offset) % programs.length],
    }));
  }

  const landUse = approach === 'land-use';
  return quadrants.flatMap((block, quadrant) => {
    const commercialQuadrant = landUse || quadrant % 2 === 0;
    const cells = powerCells(block, random, landUse && quadrant % 2 === 0 ? 2 : 3);
    const nearest = quadrant < 2 ? cells.length - 1 : 0;
    return cells.flatMap((cell, i) => {
      if (i === nearest && commercialQuadrant) {
        const programs = landUse
          ? ['strip-mall', 'big-box', 'standalone', 'urban-corridor']
          : ['strip-mall', 'urban-corridor'];
        const program = programs[landUse ? quadrant : quadrant / 2];
        return [{ ...cell, use: 'commercial', program }];
      }
      if (i === cells.length - 1 - nearest && quadrant % 2 === 1) return [{ ...cell, use: 'park' }];
      return splitResidential({ ...cell, use: 'residential' }, random);
    });
  });
}
