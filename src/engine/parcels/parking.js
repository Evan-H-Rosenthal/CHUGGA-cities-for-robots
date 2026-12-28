import { laneWidth } from '../../city/mapgenerator-profiles.js';
import { cleanArea, edges, intersection, line, lines, nearPoint, point, polygon, polygons, streetBuffer, subtract, union, write, xy } from '../geometry/geometry.js';

const entranceWidth = laneWidth * 2;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const offset = (at, vector, amount) => [at[0] + vector[0] * amount, at[1] + vector[1] * amount];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function orientedExtent(interior) {
  const longest = edges(interior.getExteriorRing()).sort((a, b) => b.getLength() - a.getLength())[0];
  const [a, b] = longest.getCoordinates().map(xy);
  const length = longest.getLength();
  const axis = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const normal = [-axis[1], axis[0]];
  const corners = interior.getExteriorRing().getCoordinates().map(xy);
  const extent = vector => {
    const values = corners.map(at => dot(at, vector));
    return [Math.min(...values), Math.max(...values)];
  };
  const [left, right] = extent(axis), [top, bottom] = extent(normal);
  const width = right - left, depth = bottom - top;
  return { axis, normal, left, right, top, bottom, width, depth };
}

export const minimumMiniParkDimension = 18;

export function narrowMiniPark(interior) {
  return polygons(interior).some(shape => {
    const { width, depth } = orientedExtent(shape);
    return Math.min(width, depth) < minimumMiniParkDimension;
  });
}

export function planParking(lots, findRoad) {
  return lots.flatMap(lot => {
    if (lot.category !== 'vacant' || polygons(lot.interior).length !== 1 || lot.interior.getArea() < 150) return [];
    const interior = polygons(lot.interior)[0];
    if (interior.getNumInteriorRing()) return [];
    const { axis, normal, left, right, top, bottom, width, depth } = orientedExtent(interior);
    if (Math.min(width, depth) < 11.5 || interior.getArea() / (width * depth) < 0.92) return [];
    const project = (u, v) => offset(offset([0, 0], axis, u), normal, v);
    const sides = [
      { at: project((left + right) / 2, top), out: offset([0, 0], normal, -1), side: axis, span: width, depth },
      { at: project((left + right) / 2, bottom), out: normal, side: axis, span: width, depth },
      { at: project(left, (top + bottom) / 2), out: offset([0, 0], axis, -1), side: normal, span: depth, depth: width },
      { at: project(right, (top + bottom) / 2), out: axis, side: normal, span: depth, depth: width },
    ];
    const entrances = sides.flatMap(({ at, out, ...side }) => {
      const ray = line([at, offset(at, out, 5)]);
      return findRoad(ray).flatMap(road => lines(intersection(road, ray)).map(section => {
        const [, curb] = nearPoint(point(at), section);
        return { ...side, at, out, curb, gap: distance(at, curb) };
      }));
    }).filter(entry => entry.gap >= 1.75 && entry.gap <= 4.5).sort((a, b) => a.gap - b.gap);
    for (const entry of entrances) {
      const { at, out, curb, side, span, depth } = entry;
      const strip = streetBuffer(line([offset(curb, out, 0.02), offset(at, out, -0.1)]), entranceWidth / 2);
      if (subtract(strip, lot.land.buffer(0.05)).getArea() > 0.2) continue;
      const crossing = cleanArea(subtract(intersection(strip, lot.land), interior));
      if (crossing.getArea() < entranceWidth) continue;
      const center = [(curb[0] + at[0]) / 2, (curb[1] + at[1]) / 2];
      const probes = [-1, 1].map(sign => offset(center, side, sign * (entranceWidth / 2 + 0.7)));
      const stalls = [];
      const count = Math.floor((span - 0.8) / 2.6);
      for (let i = 0; i < count; i++) {
        const back = offset(at, out, -depth + 0.45);
        const start = offset(back, side, (i - count / 2) * 2.6);
        const end = offset(start, side, 2.6);
        const stall = polygon([start, end, offset(end, out, 5), offset(start, out, 5)]);
        if (interior.covers(stall)) stalls.push(stall);
      }
      if (stalls.length < 2) continue;
      return [{ lotId: lot.id, interior, strip, crossing, probes, stalls, centerline: [curb, offset(at, out, -2)] }];
    }
    return [];
  });
}

export function parkingFeatures(parking) {
  return parking.map(({ lotId, interior, strip, crossing, probes, stalls, centerline, convertedMiniPark }) => ({
    id: lotId, geometry: write(interior), stalls: stalls.map(write),
    ...(convertedMiniPark && { convertedMiniPark }),
    driveway: { geometry: write(strip), crossing: write(crossing), probes, centerline,
      lanesPerDirection: 1, width: entranceWidth, requiresVehicleCheck: true },
  }));
}
