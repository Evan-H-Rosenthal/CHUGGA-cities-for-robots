import { cleanPoints, line, lines, point, xy, intersection, write } from '../geometry/geometry.js';

const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const offset = (a, v, d) => a.map((value, i) => value + v[i] * d);
const unit = (a, b) => b.map((value, i) => (value - a[i]) / distance(a, b));

function frontageRole(at, sidewalk, findBuilding, findCurb) {
  const probe = point(at);
  const facade = findBuilding(probe, 0.24).find(building => building.shape.isWithinDistance(probe, 0.24));
  if (facade) return { role: 'wall', use: facade.use, buildingId: facade.id };
  const street = !sidewalk.isEmpty() && sidewalk.isWithinDistance(probe, 0.35) &&
    findCurb(probe, 3.6).some(curb => curb.isWithinDistance(probe, 3.6));
  return { role: street ? 'street' : 'edge' };
}

function compatible(a, b, circular) {
  return a.role === b.role && a.use === b.use &&
    dot(a.tangent, b.tangent) >= (circular && a.role === 'street' ? 0.92 : 0.988);
}

function makeRun(pieces, index) {
  const stations = [0];
  for (const piece of pieces) stations.push(stations.at(-1) + distance(piece.a, piece.b));
  const length = stations.at(-1);
  const start = pieces[0].a, end = pieces.at(-1).b;
  const curved = distance(start, end) < length * 0.97 || pieces.some(piece => dot(piece.tangent, pieces[0].tangent) < 0.985);
  const tangent = curved || distance(start, end) < 0.1 ? pieces[0].tangent : unit(start, end);
  return { id: index, pieces, stations, length, curved, tangent, role: pieces[0].role, use: pieces[0].use,
    coordinates: [start, ...pieces.map(piece => piece.b)] };
}

// Classify the actual boundary, then join contiguous compatible segments before
// sampling any formal furniture positions. Curved public frontages retain arc length.
export function architecturalFrontages(shape, plaza, findBuilding, findCurb) {
  const runs = [];
  let edgeIndex = 0;
  for (const boundary of lines(shape.getBoundary())) {
    const coordinates = cleanPoints(boundary.getCoordinates());
    const groups = [];
    for (let i = 1; i < coordinates.length; i++, edgeIndex++) {
      const a = coordinates[i - 1], b = coordinates[i], length = distance(a, b);
      if (length < 0.02) continue;
      const tangent = unit(a, b), normal = [-tangent[1], tangent[0]];
      const count = Math.max(1, Math.ceil(length / 3));
      for (let j = 0; j < count; j++) {
        const start = offset(a, tangent, length * j / count);
        const end = offset(a, tangent, length * (j + 1) / count);
        const at = offset(start, tangent, distance(start, end) / 2);
        const inward = [normal, normal.map(v => -v)].find(v => shape.covers(point(offset(at, v, 0.08))));
        if (!inward) continue;
        const piece = { a: start, b: end, tangent, inward, edgeIndex, ...frontageRole(at, plaza.streetSidewalk, findBuilding, findCurb) };
        const group = groups.at(-1);
        if (group && distance(group.at(-1).b, start) < 0.03 && compatible(group.at(-1), piece, plaza.publicReserve)) group.push(piece);
        else groups.push([piece]);
      }
    }
    if (groups.length > 1 && distance(groups.at(-1).at(-1).b, groups[0][0].a) < 0.03 &&
      compatible(groups.at(-1).at(-1), groups[0][0], plaza.publicReserve)) {
      groups[0] = [...groups.pop(), ...groups[0]];
    }
    for (const group of groups) {
      const run = makeRun(group, runs.length + 1);
      if (run.length >= 0.4) runs.push(run);
    }
  }
  const axisRun = [...runs].filter(run => !run.curved).sort((a, b) =>
    b.length * (b.role === 'wall' ? 1.5 : b.role === 'street' ? 1.2 : 1) -
    a.length * (a.role === 'wall' ? 1.5 : a.role === 'street' ? 1.2 : 1))[0];
  const tangent = axisRun?.tangent ?? [1, 0];
  const inward = [-tangent[1], tangent[0]];
  const extent = vector => {
    const values = shape.getCoordinates().map(at => dot(xy(at), vector));
    return Math.max(...values) - Math.min(...values);
  };
  const dimensions = [extent(tangent), extent(inward)].sort((a, b) => a - b);
  const frame = { tangent, inward, aspect: dimensions[1] / Math.max(1, dimensions[0]) };
  const sites = runs.flatMap(run => {
    const count = Math.max(1, Math.ceil(run.length / 2.2));
    return Array.from({ length: count }, (_, i) => poseOnRun(run, run.length * (i + 0.5) / count));
  });
  return { runs, frame, sites };
}

export function poseOnRun(run, distanceAlong) {
  const station = Math.max(0, Math.min(run.length, distanceAlong));
  const i = Math.min(run.pieces.length - 1, Math.max(0, run.stations.findIndex(value => value >= station) - 1));
  const piece = run.pieces[i];
  const at = offset(piece.a, piece.tangent, station - run.stations[i]);
  const tangent = run.curved ? piece.tangent : run.tangent;
  const normal = [-tangent[1], tangent[0]];
  const inward = dot(normal, piece.inward) >= 0 ? normal : normal.map(v => -v);
  return { at, tangent, inward, edgeIndex: piece.edgeIndex, role: piece.role, use: piece.use, runId: run.id };
}

export function architecturalAxes(shape, architecture, design, buildings, plaza) {
  const at = design.circulation.hub ?? xy(shape.getInteriorPoint().getCoordinate());
  const reach = Math.hypot(shape.getEnvelopeInternal().getWidth(), shape.getEnvelopeInternal().getHeight()) + 1;
  const main = [architecture.frame.tangent, architecture.frame.inward].flatMap(axis =>
    lines(intersection(shape, line([offset(at, axis, -reach), offset(at, axis, reach)]))).map(write));
  const entrance = buildings.flatMap(building => building.doors.filter(door =>
    door.plazaId === plaza.id || shape.isWithinDistance(point(door.threshold), 1.85))
    .map(door => write(line([door.threshold, offset(door.threshold, door.outward, 4)]))));
  const frontages = architecture.runs.filter(run => run.role !== 'edge').map(run => ({
    role: run.role, use: run.use, length: run.length, curved: run.curved, geometry: write(line(run.coordinates)),
  }));
  return { main, entrance, frontages };
}
