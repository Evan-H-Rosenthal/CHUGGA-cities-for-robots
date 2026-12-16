import { seededRandom } from '../../streets/geometry.js';
import { angularBuffer, containsPoint, line, nearPoint, point, polygon, polygons, spatialIndex, write, xy } from './geometry.js';

const passageWidth = 1.5;
const styles = {
  bench: { length: 1.8, width: 0.55, spacing: 18 },
  tree: { length: 1, width: 1, spacing: 11 },
  streetlight: { length: 0.24, width: 0.24, spacing: 17, round: true },
  trafficLight: { length: 0.3, width: 0.3, spacing: 3, round: true },
  trashBin: { length: 0.52, width: 0.52, spacing: 16 },
  bikeRack: { length: 1.85, width: 0.75, spacing: 22 },
  hydrant: { length: 0.27, width: 0.27, spacing: 35, round: true },
};

const offset = (p, direction, distance) => p.map((value, axis) => value + direction[axis] * distance);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const direction = (a, b) => b.map((value, axis) => (value - a[axis]) / distance(a, b));

function rectangle(center, tangent, normal, length, width) {
  const start = offset(center, tangent, -length / 2);
  const end = offset(center, tangent, length / 2);
  return polygon([
    offset(start, normal, -width / 2), offset(end, normal, -width / 2),
    offset(end, normal, width / 2), offset(start, normal, width / 2),
  ]);
}

export function placeStreetFurniture({ seed, sidewalks, curbs, junctions, majorRoads, crossings, buildings, entrances, bridges }) {
  const sidewalkParts = polygons(sidewalks);
  if (!sidewalkParts.length) return [];
  const findSidewalk = spatialIndex(sidewalkParts.map(shape => ({ shape, has: containsPoint(shape) })), item => item.shape);
  const findCurbs = spatialIndex(curbs);
  const findJunctions = spatialIndex(junctions.map(point));
  const findMajorRoads = spatialIndex(majorRoads);
  const shops = buildings.filter(({ use }) => use === 'mixed-use' || use === 'office')
    .flatMap(({ doors }) => doors.map(({ threshold }) => point(threshold)));
  const findActivity = spatialIndex(shops);
  const keepouts = [
    ...crossings.map(({ strip }) => strip.buffer(1.1)),
    ...buildings.flatMap(({ doors }) => doors.map(({ threshold, outward }) =>
      angularBuffer(line([threshold, offset(threshold, outward, 3.2)]), 0.85))),
    ...entrances.map(({ transition }) => transition.buffer(0.7)),
    ...bridges.map(({ shape }) => shape.buffer(0.6)),
  ];
  const findKeepout = spatialIndex(keepouts);
  const random = seededRandom(seed + ':street-furniture');
  const placed = [];
  const grid = new Map();
  const cellSize = 12;
  const cell = at => at.map(value => Math.floor(value / cellSize));
  const neighboring = (at, reach) => {
    const [x, y] = cell(at);
    const range = Math.ceil(reach / cellSize);
    const neighbors = [];
    for (let i = x - range; i <= x + range; i++) {
      for (let j = y - range; j <= y + range; j++) neighbors.push(...(grid.get(i + ',' + j) ?? []));
    }
    return neighbors;
  };

  function place(kind, curb, at, junction) {
    const { length, width, spacing, round } = styles[kind];
    const tangent = direction(xy(curb.getStartPoint().getCoordinate()), xy(curb.getEndPoint().getCoordinate()));
    const nearby = neighboring(at, Math.max(spacing + 1, 6));
    const setbacks = kind === 'trafficLight' ? [0.23, 0.45] : [width / 2 + 0.18, width / 2 + 0.35];
    for (const sign of [1, -1]) {
      const normal = [-tangent[1] * sign, tangent[0] * sign];
      for (const setback of setbacks) {
        const center = offset(at, normal, setback);
        if (nearby.some(item => distance(center, item.center) < (item.kind === kind ? spacing : 2.4))) continue;
        const centerPoint = point(center);
        const ground = findSidewalk(centerPoint).find(part => part.has(centerPoint));
        if (!ground) continue;
        const shape = round ? centerPoint.buffer(width / 2) : rectangle(center, tangent, normal, length, width);
        if (findKeepout(shape).some(protectedArea => protectedArea.intersects(shape))) continue;
        // Keep a continuous strip behind the object, with space to return to the sidewalk at either end.
        const bypassAt = offset(center, normal, width / 2 + 0.08 + passageWidth / 2);
        const bypass = rectangle(bypassAt, tangent, normal, length + 2, passageWidth);
        if (!ground.has(point(bypassAt)) || !ground.shape.covers(shape) || !ground.shape.covers(bypass)) continue;
        if (nearby.some(item => item.shape.intersects(shape) || item.shape.intersects(bypass) || item.bypass.intersects(shape))) continue;
        const item = {
          id: placed.length + 1, kind, center, bearingRadians: Math.atan2(tangent[1], tangent[0]),
          length, width, shape, bypass,
          ...(junction ? { junction } : {}),
          ...(kind === 'tree' ? { canopyDiameter: 3.4 + random() * 1.2 } : {}),
        };
        placed.push(item);
        const key = cell(center).join(',');
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(item);
        return true;
      }
    }
    return false;
  }

  const crossingsByJunction = new Map();
  for (const crossing of crossings) {
    const key = crossing.junction.join(',');
    if (!crossingsByJunction.has(key)) crossingsByJunction.set(key, []);
    crossingsByJunction.get(key).push(crossing);
  }
  for (const group of crossingsByJunction.values()) {
    const { junction } = group[0];
    const center = point(junction);
    if (group.length < 2 || !findMajorRoads(center, 6).some(road => road.isWithinDistance(center, 6))) continue;
    const corners = group.flatMap(({ ends }) => ends.filter(({ kind }) => kind === 'pedestrian').map(({ curb }) => point(curb)));
    let signals = 0;
    for (const corner of corners) {
      const nearby = findCurbs(corner, 3).filter(edge => edge.getLength() >= 0.5);
      for (const edge of nearby) {
        const [, anchor] = nearPoint(corner, edge);
        if (!edge.isWithinDistance(corner, 3)) continue;
        const tangent = direction(xy(edge.getStartPoint().getCoordinate()), xy(edge.getEndPoint().getCoordinate()));
        const probes = [-2.5, 2.5, -3.1, 3.1, -1.8, 1.8].map(step => offset(anchor, tangent, step));
        if (probes.some(at => distance(at, junction) <= 12 && edge.isWithinDistance(point(at), 0.02) && place('trafficLight', edge, at, junction))) {
          signals++;
          break;
        }
      }
      if (signals === 2) break;
    }
  }

  const frontageSamples = new Set();
  for (const curb of curbs) {
    const length = curb.getLength();
    if (length < 1) continue;
    const a = xy(curb.getStartPoint().getCoordinate());
    const tangent = direction(a, xy(curb.getEndPoint().getCoordinate()));
    const count = Math.max(1, Math.ceil(length / 8));
    for (let i = 0; i < count; i++) {
      const at = offset(a, tangent, (i + 0.25 + random() * 0.5) * length / count);
      const key = at.map(value => Math.floor(value / 5)).join(',');
      if (frontageSamples.has(key)) continue;
      frontageSamples.add(key);
      if (random() < 0.36) continue;
      const probe = point(at);
      const nearCorner = findJunctions(probe, 5).some(junction => junction.isWithinDistance(probe, 5));
      const nearActivity = findActivity(probe, 18).some(entrance => entrance.isWithinDistance(probe, 18));
      const choices = nearCorner ? ['streetlight', 'trashBin', 'hydrant']
        : nearActivity ? ['tree', 'streetlight', 'bench', 'trashBin', 'bikeRack', 'hydrant']
          : ['tree', 'tree', 'streetlight', 'bench', 'trashBin', 'hydrant'];
      const first = Math.floor(random() * choices.length);
      for (let attempt = 0; attempt < choices.length; attempt++) {
        if (place(choices[(first + attempt) % choices.length], curb, at)) break;
      }
    }
  }
  return placed;
}

export function writeFurniture(items) {
  return items.map(({ shape, bypass, ...item }) => ({ ...item, geometry: write(shape) }));
}
