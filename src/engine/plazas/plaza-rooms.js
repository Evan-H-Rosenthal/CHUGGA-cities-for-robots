import { cleanArea, intersection, line, lines, point, polygon, polygons, subtract, write, xy } from '../geometry/geometry.js';

export const add = (a, v, distance) => a.map((value, i) => value + v[i] * distance);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const clamp = value => Math.max(0, Math.min(1, value));

export function extent(shape, axis) {
  const values = shape.getCoordinates().map(p => dot(xy(p), axis));
  return [Math.min(...values), Math.max(...values)];
}
function localBox(frame, u0, v0, u1, v1) {
  const at = (u, v) => add(add([0, 0], frame.tangent, u), frame.inward, v);
  return polygon([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)]);
}
function frameFor(shape, architecture) {
  const expanded = shape.buffer(0.08);
  const runs = architecture.runs.filter(run => !run.curved && run.length >= 2)
    .map(run => ({ run, length: lines(intersection(line(run.coordinates), expanded)).reduce((sum, l) => sum + l.getLength(), 0) }))
    .sort((a, b) => b.length * (b.run.role === 'wall' ? 1.3 : 1) - a.length * (a.run.role === 'wall' ? 1.3 : 1));
  const tangent = runs[0]?.length >= 2 ? runs[0].run.tangent : architecture.frame.tangent;
  const inward = [-tangent[1], tangent[0]];
  const u = extent(shape, tangent), v = extent(shape, inward);
  if (v[1] - v[0] > u[1] - u[0]) return { tangent: inward, inward: tangent.map(n => -n) };
  return { tangent, inward };
}
function describe(shape, architecture) {
  const frame = frameFor(shape, architecture), u = extent(shape, frame.tangent), v = extent(shape, frame.inward);
  const length = u[1] - u[0], span = v[1] - v[0], area = shape.getArea();
  const width = Math.min(span, area / Math.max(0.1, length) * 1.25);
  const parti = area < 14 || width < 3 ? 'passage' : width < 6 ? 'pocket' : width < 14 ? 'court' : 'square';
  return { shape, frame, u, v, area, length, width, parti, compactness: area / Math.max(0.01, shape.convexHull().getArea()) };
}

// Split at meaningful cross-section changes in the real polygon. The clipped
// regions keep angled walls and holes; the cuts are planning boundaries only.
function splitRoom(room, architecture) {
  if (room.area < 55 || room.compactness > 0.91 && room.parti !== 'passage') return null;
  const { shape, frame, u, v } = room;
  const deficit = shape.convexHull().getArea() - room.area;
  const cuts = [];
  for (const [axis, range] of [[frame.tangent, u], [frame.inward, v]]) {
    const values = [...new Set(shape.getCoordinates().map(at => Math.round(dot(xy(at), axis) * 10) / 10))]
      .filter(value => value > range[0] + 2.5 && value < range[1] - 2.5);
    // Prefer actual changes in the boundary; bound the search on detailed curves.
    const reduced = values.filter((value, i) => i === 0 || value - values[i - 1] >= 1);
    const stride = Math.max(1, Math.ceil(reduced.length / 12));
    for (const at of reduced.filter((_, i) => i % stride === 0)) {
      const along = axis === frame.tangent;
      const cutter = along ? localBox(frame, u[0] - 1, v[0] - 1, at, v[1] + 1)
        : localBox(frame, u[0] - 1, v[0] - 1, u[1] + 1, at);
      const parts = [...polygons(intersection(shape, cutter)), ...polygons(subtract(shape, cutter))];
      if (parts.length < 2 || parts.length > 3 || parts.some(part => part.getArea() < 14)) continue;
      const remaining = parts.reduce((sum, part) => sum + part.convexHull().getArea() - part.getArea(), 0);
      const benefit = deficit - remaining;
      if (benefit < Math.max(7, deficit * 0.22)) continue;
      const score = benefit - parts.length * 2;
      cuts.push({ score, parts });
    }
  }
  const best = cuts.sort((a, b) => b.score - a.score)[0];
  return best?.parts.map(part => describe(part, architecture));
}

export function decomposePlaza(shape, architecture) {
  let rooms = polygons(shape).map(part => describe(part, architecture));
  for (let step = 0; step < 5 && rooms.length < 6; step++) {
    const choices = rooms.map((room, index) => ({ index, children: splitRoom(room, architecture) }))
      .filter(choice => choice.children && rooms.length + choice.children.length - 1 <= 6);
    const next = choices.sort((a, b) => rooms[b.index].area * (1 - rooms[b.index].compactness) - rooms[a.index].area * (1 - rooms[a.index].compactness))[0];
    if (!next) break;
    rooms.splice(next.index, 1, ...next.children);
  }
  rooms.sort((a, b) => b.area - a.area);
  rooms = rooms.map((room, i) => ({ ...room, id: i + 1 }));
  const main = rooms[0], area = shape.getArea();
  const holes = polygons(shape).some(part => part.getNumInteriorRing() > 0);
  const morphology = holes ? 'perforated' : rooms.length >= 3 ? 'branching' : rooms.length >= 2 ? 'bent' :
    main?.parti === 'passage' || main?.length / Math.max(0.1, main?.width) > 2.8 ? 'linear' :
      area / Math.max(0.1, (main?.u[1] - main?.u[0]) * (main?.v[1] - main?.v[0])) < 0.8 ? 'tapered' : 'compact';
  return { rooms, morphology };
}

export function roomSpines(room, clear, alternative) {
  const { frame, u, v } = room;
  const candidates = [(v[0] + v[1]) / 2, v[0] + 3, v[1] - 3];
  const order = alternative === 0 ? [1, 2, 0] : alternative === 1 ? [0, 1, 2] : [2, 1, 0];
  for (const index of order) {
    const at = (x, y) => add(add([0, 0], frame.tangent, x), frame.inward, y);
    const sections = lines(intersection(intersection(room.shape, clear), line([at(u[0]-1,candidates[index]), at(u[1]+1,candidates[index])])))
      .sort((a, b) => b.getLength() - a.getLength());
    if (sections[0]?.getLength() >= 2) return sections[0].getCoordinates().map(xy);
  }
  return null;
}

export function gatheringVoid(room, anchor) {
  if (room.parti !== 'square' && room.parti !== 'court') return null;
  let available = cleanArea(room.shape.buffer(-Math.min(3.2, room.width * 0.24)));
  if (anchor) available = cleanArea(subtract(available, anchor));
  const parts = polygons(available).sort((a,b) => b.getArea()-a.getArea());
  const core = parts[0];
  if (!core || core.getArea() < 8) return null;
  const target = room.area * (room.parti === 'square' ? 0.27 : 0.19);
  const center = core.getInteriorPoint();
  const window = center.buffer(Math.sqrt(target / Math.PI) * 1.3);
  const shape = cleanArea(intersection(core, window));
  if (shape.getArea() < Math.min(8, target * 0.4)) return null;
  return { roomId: room.id, reason: 'intentional-gathering', shape, target };
}
export function describeRoom(room) {
  return { id: room.id, geometry: write(room.shape), labelAt: xy(room.shape.getInteriorPoint().getCoordinate()), area: room.area, width: room.width, length: room.length,
    frame: room.frame, parti: room.parti, compactness: room.compactness };
}
