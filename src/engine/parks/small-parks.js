
import { seededRandom } from '../geometry/street-vectors.js';
import { edges, intersection, line, lines, point, seam, xy } from '../geometry/geometry.js';

export const smallParkPathWidth = 2.1;
const deadEndChance = 0.12;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function edgePoints(park, origin, angle) {
  const direction = [Math.cos(angle), Math.sin(angle)];
  const bounds = park.getEnvelopeInternal();
  const reach = Math.hypot(bounds.getWidth(), bounds.getHeight()) + 1;
  const ray = line([-reach, reach].map(scale => origin.map((p, i) => p + direction[i] * scale)));
  const chord = lines(intersection(park, ray)).find(part => part.distance(point(origin)) < seam);
  return chord && [xy(chord.getStartPoint().getCoordinate()), xy(chord.getEndPoint().getCoordinate())];
}

const unit = (from, to) => {
  const length = distance(from, to);
  return [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
};
const offset = (from, direction, length) => from.map((value, i) => value + direction[i] * length);
const blend = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

function alignEntrance(points, parkEdges, park) {
  const start = points[0];
  const at = point(start);
  const nearby = parkEdges.filter(edge => edge.getLength() > 1e-6 && edge.distance(at) <= 2 * seam);
  if (!nearby.length) return points;
  const joinIndex = 3;
  const join = points[joinIndex];
  const intoPark = unit(start, join);
  const incoming = unit(start, points[1]);
  const continuing = unit(points[joinIndex - 1], points[joinIndex + 1]);
  // Let the path remain up to 25 degrees off the inward normal and blend back into the winding path.
  const maxSkew = 25 * Math.PI / 180;
  for (const edge of nearby) {
    const tangent = unit(xy(edge.getStartPoint().getCoordinate()), xy(edge.getEndPoint().getCoordinate()));
    const normal = [-tangent[1], tangent[0]];
    if (normal[0] * intoPark[0] + normal[1] * intoPark[1] < 0) {
      normal[0] *= -1;
      normal[1] *= -1;
    }
    const heading = Math.atan2(normal[1], normal[0]);
    const skew = Math.atan2(normal[0] * incoming[1] - normal[1] * incoming[0],
      normal[0] * incoming[0] + normal[1] * incoming[1]);
    if (Math.abs(skew) <= maxSkew) return points;
    const angle = heading + Math.sign(skew) * maxSkew;
    const direction = [Math.cos(angle), Math.sin(angle)];
    const reach = distance(start, join) / 3;
    // A short tangent lead keeps the discrete centerline aligned at the gate.
    const lead = offset(start, direction, reach / 4);
    const a = offset(start, direction, reach);
    const b = offset(join, continuing, -reach);
    const curve = [start, lead];
    for (let step = 1; step <= 5; step++) {
      const t = step / 5;
      const first = blend(blend(lead, a, t), blend(a, b, t), t);
      const second = blend(blend(a, b, t), blend(b, join, t), t);
      curve.push(blend(first, second, t));
    }
    if (park.covers(line(curve))) return [...curve, ...points.slice(joinIndex + 1)];
  }
}

function windingPath(start, end, park, core, parkEdges, random, trimEnd, alignStart) {
  const length = distance(start, end);
  if (length < 4) return;
  const direction = [(end[0] - start[0]) / length, (end[1] - start[1]) / length];
  const amplitude = Math.min(4, 0.16 * length) * (0.65 + random() * 0.35);
  const phase = random() * Math.PI * 2;
  const endFraction = trimEnd ? 0.7 + random() * 0.12 : 1;
  for (const scale of [1, 0.55, 0.25, 0]) {
    const points = Array.from({ length: 19 }, (_, i) => {
      const t = i / 18 * endFraction;
      const wiggle = Math.sin(t * Math.PI) * Math.sin(t * Math.PI * 2 + phase) * amplitude * scale;
      return [
        start[0] + t * length * direction[0] - wiggle * direction[1],
        start[1] + t * length * direction[1] + wiggle * direction[0],
      ];
    });
    if (!park.covers(line(points)) || !core.covers(line(points.slice(3, trimEnd ? undefined : -3)))) continue;
    let aligned = alignStart ? alignEntrance(points, parkEdges, park) : points;
    if (!aligned) continue;
    if (!trimEnd) aligned = alignEntrance([...aligned].reverse(), parkEdges, park)?.reverse();
    if (aligned) return aligned;
  }
}

export function smallParkPaths(park, key, seed) {
  const random = seededRandom(seed + ':park-paths:' + key);
  // Allow the first and last few samples to reach an entrance at the park boundary.
  const inset = park.buffer(-smallParkPathWidth / 2);
  if (inset.isEmpty()) return [];
  const anchor = xy(inset.getInteriorPoint().getCoordinate());
  const outline = park.buffer(seam);
  const core = inset.buffer(seam);
  const parkEdges = edges(park.getBoundary());
  const firstAngle = random() * Math.PI;
  const targetCount = random() < 0.5 ? 1 : 2;
  const through = [];
  for (const turn of [0, 0.5, 1, 1.5, 2, 2.5]) {
    const angle = firstAngle + turn;
    if (through.some(path => Math.abs(Math.sin(path.angle - angle)) < 0.6)) continue;
    const ends = edgePoints(park, anchor, angle);
    if (!ends) continue;
    const points = windingPath(...ends, outline, core, parkEdges, random, random() < deadEndChance, true);
    if (!points || through.some(path => line(path.points).distance(line(points)) > smallParkPathWidth * 0.7)) continue;
    through.push({ angle, points, kind: 'through' });
    if (through.length === targetCount) break;
  }

  const branches = [];
  const branchCount = Math.floor(random() * 3);
  for (let i = 0; i < branchCount && through.length; i++) {
    const trunk = through[i % through.length];
    const t = i === 0 ? 0.22 + 0.20 * random() : 0.58 + 0.20 * random();
    const origin = trunk.points[Math.round(t * (trunk.points.length - 1))];
    const side = random() < 0.5 ? -1 : 1;
    for (const turn of [0.9, 1.3, -0.9, -1.3]) {
      const angle = trunk.angle + turn * side;
      const ends = edgePoints(park, origin, angle);
      if (!ends) continue;
      const [end] = ends.sort((a, b) => distance(origin, b) - distance(origin, a));
      if (through.some(path => line(path.points).distance(point(end)) < smallParkPathWidth)) continue;
      const points = windingPath(origin, end, outline, core, parkEdges, random, random() < deadEndChance, false);
      if (!points) continue;
      branches.push({ points, kind: 'branch' });
      break;
    }
  }

  const boundary = park.getBoundary();
  return [...through, ...branches].map(({ points, kind }) => ({
    park: key, kind, width: smallParkPathWidth,
    edgeConnections: [points[0], points.at(-1)].filter(p => boundary.distance(point(p)) <= seam).length,
    centerline: line(points),
  }));
}
