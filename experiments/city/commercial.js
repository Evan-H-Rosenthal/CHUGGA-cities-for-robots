import { point } from '../../src/engine/geometry/street-vectors.js';
import { fitRectangle, rectangle } from '../../src/engine/geometry/lot-geometry.js';

const programs = {
  'strip-mall': { frontage: 110, depth: 28, parking: 52, access: 7, label: 'Strip mall' },
  'big-box': { frontage: 125, depth: 64, parking: 82, access: 8, label: 'Big-box store' },
  standalone: { frontage: 30, depth: 25, parking: 38, access: 6, label: 'Standalone business' },
  'urban-corridor': { frontage: 148, depth: 24, parking: 35, access: 6, label: 'Urban commercial corridor' },
};

export function commercialSite(block, random) {
  const program = programs[block.program];
  const urban = block.program === 'urban-corridor';
  const multi = urban || block.program === 'strip-mall';
  const { toWorld } = block.frame;
  const lot = fitRectangle(block.polygon, 15, program.depth + program.parking + 28);
  const features = [];
  if (!lot || lot.width < 32 || lot.depth < 44) return features;

  // Allocate space for a side aisle and a continuous pedestrian route.
  const width = Math.min(lot.width, program.frontage + 20);
  const x = lot.x + (lot.width - width) * (0.35 + 0.3 * random());
  const frontage = lot.y + 4;
  const depth = Math.min(program.depth, lot.depth * (urban ? 0.38 : 0.47));
  const parkingDepth = Math.min(program.parking, lot.depth - depth - 19);
  const parkingY = urban ? frontage + depth + 7 : frontage;
  const buildingY = urban ? frontage : parkingY + parkingDepth + 7;
  const buildingWidth = Math.min(program.frontage, width - program.access - 9);
  const buildingX = x + (width - program.access - 9 - buildingWidth) / 2;
  const driveX = x + width - program.access / 2;
  const walkX = x + width - program.access - 4;
  const parkingWidth = width - program.access - 7;
  const aisleY = parkingY + parkingDepth / 2;

  function area(kind, x, y, width, depth) {
    features.push({ kind, polygon: rectangle(x, y, width, depth).map(toWorld) });
  }

  function line(kind, width, points) {
    features.push({ kind, width, points: points.map(toWorld) });
  }

  area('parking', x, parkingY, parkingWidth, parkingDepth);
  const modules = Math.max(1, multi ? Math.round(buildingWidth / (urban ? 14 : 18)) : 1);
  const unit = buildingWidth / modules;
  for (let i = 0; i < modules; i++) {
    const bx = buildingX + i * unit;
    area('commercial-building', bx, buildingY, unit - (modules > 1 ? 0.6 : 0), depth);
    const entrance = buildingY;
    const storefront = buildingY - 2.2;
    line('walk', 1.8, [point(bx + unit / 2, entrance), point(bx + unit / 2, storefront)]);
  }

  line('access', program.access, [
    point(driveX, 0), point(driveX, aisleY), point(x + 3.5, aisleY),
  ]);
  const storefront = buildingY - 2.2;
  line('walk', 2.2, [point(walkX, 9.75), point(walkX, Math.max(storefront, aisleY))]);
  line('walk', 2.2, [point(walkX, storefront), point(buildingX, storefront)]);
  line('crosswalk', 2, [point(walkX, aisleY), point(x + parkingWidth - 4, aisleY)]);
  for (const edge of [parkingY + 1, parkingY + parkingDepth - 1]) {
    const side = edge < aisleY ? 1 : -1;
    for (let stall = x + 4; stall <= x + parkingWidth - 7; stall += 2.65) {
      line('stall', 0.18, [point(stall, edge), point(stall, edge + side * Math.min(5, parkingDepth * 0.24))]);
    }
  }
  return features;
}

export const commercialLabel = program => programs[program]?.label;
