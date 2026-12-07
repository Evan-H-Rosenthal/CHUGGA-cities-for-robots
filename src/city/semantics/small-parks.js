
import { seededRandom } from '../../streets/geometry.js';
import { intersection, line, lines, point, seam, xy } from './geometry.js';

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

function windingPath(start, end, park, core, random, trimEnd) {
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
    if (park.covers(line(points)) && core.covers(line(points.slice(3, trimEnd ? undefined : -3)))) return points;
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
  const firstAngle = random() * Math.PI;
  const targetCount = random() < 0.5 ? 1 : 2;
  const through = [];
  for (const turn of [0, 0.5, 1, 1.5, 2, 2.5]) {
    const angle = firstAngle + turn;
    if (through.some(path => Math.abs(Math.sin(path.angle - angle)) < 0.6)) continue;
    const ends = edgePoints(park, anchor, angle);
    if (!ends) continue;
    const points = windingPath(...ends, outline, core, random, random() < deadEndChance);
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
      const points = windingPath(origin, end, outline, core, random, random() < deadEndChance);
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
