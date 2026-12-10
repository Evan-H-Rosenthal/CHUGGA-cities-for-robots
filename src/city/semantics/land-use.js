
import { seededRandom } from '../../streets/geometry.js';
import { cleanArea, intersection, lines, polygons, spatialIndex, streetBuffer, subtract, union, write, xy } from './geometry.js';

export const vacantParkArea = 750;
export const coastalSidewalkWidth = 2.5;
export const shorelineSetback = 0.75;

export function waterfrontParcels(water, shoreBand, pavement, parks) {
  const edge = cleanArea(union([water.buffer(0.03), shoreBand]));
  const findEdge = spatialIndex(polygons(edge));
  const findExclusions = spatialIndex(polygons(union([water, pavement, parks])));
  function dryParts(shape) {
    return polygons(cleanArea(subtract(shape, union(findExclusions(shape)))));
  }
  function touchesWater(shape) {
    return findEdge(shape).some(boundary => intersection(shape, boundary).getArea() > 0.0001);
  }
  return {
    dryParts,
    touches: shape => touchesWater(shape) && dryParts(shape).some(touchesWater),
    ground: blocks => cleanArea(union(blocks.flatMap(({ shape }) => touchesWater(shape)
      ? dryParts(shape).filter(touchesWater)
      : []))),
  };
}

export function insetLot(shape, setback) {
  const inset = cleanArea(shape.buffer(-setback));
  if (!inset.isEmpty() && inset.getArea() >= 1) return inset;
  // Keep a walkway even where a slender lot cannot take the standard inset.
  const halfDepth = shape.getBoundary().distance(shape.getInteriorPoint()) / 2;
  return cleanArea(shape.buffer(-halfDepth));
}

export function classifyVacantLots(blocks, buildings, exclusions, seed, waterfront) {
  const findBuildings = spatialIndex(polygons(buildings));
  const findExclusions = spatialIndex(polygons(exclusions));
  const findWaterfront = spatialIndex(polygons(waterfront));
  const random = seededRandom(seed + ':plazas');
  const lots = [];
  const plazaCandidates = [];
  for (const { shape, index } of blocks) {
    if (findBuildings(shape).some(building =>
      intersection(shape, building).getArea() > 1)) continue;
    const dry = cleanArea(subtract(shape, union(findExclusions(shape))));
    // A road can split a source block into separate dry parcels, each with its own land use.
    for (const land of polygons(dry)) {
      if (findWaterfront(land).some(bank => intersection(land, bank).getArea() > 0.0001)) continue;
      const category = land.getArea() >= vacantParkArea ? 'park' : 'vacant';
      const interior = insetLot(land, 2.25);
      const lot = { id: lots.length + 1, blockIndex: index, category, land, interior };
      lots.push(lot);
      // A plaza needs a useful interior rather than a long, thin remnant.
      if (category === 'vacant' && land.getArea() >= 80 && interior.getArea() >= 35 &&
          interior.getArea() / land.getArea() >= 0.25) {
        plazaCandidates.push({ lot, score: random() });
      }
    }
  }

  const plazaCount = Math.round(lots.filter(lot => lot.category === 'vacant').length * 0.1);
  plazaCandidates.sort((a, b) => a.score - b.score).slice(0, plazaCount)
    .forEach(({ lot }) => { lot.category = 'plaza'; });

  return lots;
}

export function lotFeatures(lots) {
  return lots.map(({ id, blockIndex, category, land, interior }) => ({
    id, blockIndex, use: category, area: land.getArea(), geometry: write(land),
    ...(category === 'vacant' && !interior.isEmpty() ? {
      fencedInterior: write(interior),
      fence: { type: 'MultiLineString', coordinates: lines(interior.getBoundary())
        .map(ring => ring.getCoordinates().map(xy)) },
    } : {}),
    ...(category === 'park' && !interior.isEmpty() ? { park: write(interior) } : {}),
    ...(category === 'plaza' ? { labelPoint: xy(land.getInteriorPoint().getCoordinate()) } : {}),
  }));
}

export function coastalSidewalks(coastRoad, width, bounds, exclusions) {
  if (!coastRoad) return union([]);
  const full = intersection(streetBuffer(coastRoad, width / 2 + coastalSidewalkWidth), bounds);
  return cleanArea(subtract(full, exclusions));
}
