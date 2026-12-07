
import { cleanArea, intersection, line, lines, nearPoint, point, polygons, seam, subtract, union, xy } from './geometry.js';

const pathWidth = 3;
const approachLimit = 80;
const maxLinksPerPark = 3;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function largeParksAcrossRiver(parks, water, river) {
  if (river.isEmpty()) return [];
  const shore = river.buffer(seam * 2);
  const result = [];
  for (const { shape, index } of parks) {
    const wetted = intersection(shape, river);
    if (wetted.getArea() < 12 || result.some(park => park.shape.equalsTopo(shape))) continue;
    const banks = polygons(subtract(shape, water)).filter(bank => bank.getArea() >= 45)
      .map(shape => ({ shape, shore: intersection(shape.getBoundary(), shore) }))
      .filter(bank => bank.shore.getLength() >= 2);
    if (banks.length >= 2) result.push({ shape, parkIndex: index, banks });
  }
  return result;
}

// Find a through-path for a park that has no inherited minor traces.
export function parkChord(park) {
  if (park.isEmpty()) return [];
  const anchor = park.getInteriorPoint();
  const [x, y] = xy(anchor.getCoordinate());
  const envelope = park.getEnvelopeInternal();
  const run = Math.max(envelope.getWidth(), envelope.getHeight()) + 1;
  const chords = [[1, 0], [0, 1], [0.707, 0.707], [0.707, -0.707]].flatMap(([u, v]) =>
    lines(intersection(park, line([[x - u * run, y - v * run], [x + u * run, y + v * run]]))))
    .filter(chord => chord.getLength() >= 4 && chord.distance(anchor) <= seam)
    .sort((a, b) => b.getLength() - a.getLength());
  return chords.slice(0, 1);
}

function samples(geometry) {
  return lines(geometry).flatMap(fragment => {
    const vertices = fragment.getCoordinates().map(xy);
    return vertices.slice(1).flatMap((p, i) => {
      const a = vertices[i];
      const count = Math.ceil(distance(a, p) / 8);
      return Array.from({ length: count }, (_, j) => {
        const t = (j + 0.5) / count;
        return a.map((value, axis) => value + (p[axis] - value) * t);
      });
    });
  });
}

export function parkRiverLinks(parks, paths, river, sea, buildings, road) {
  const protectedGround = union([sea, buildings]);
  const chosen = [];
  for (const park of parks) {
    const allowed = park.shape.buffer(seam);
    const banks = park.banks.map(bank => ({
      ...bank,
      landing: cleanArea(intersection(paths, bank.shape)).buffer(-0.85),
    })).filter(bank => !bank.landing.isEmpty());
    const candidates = [];
    banks.forEach((first, i) => {
      for (const second of banks.slice(i + 1)) {
        for (const [from, to] of [[first, second], [second, first]]) {
          for (const bankPoint of samples(from.shore)) {
            const [, opposite] = nearPoint(point(bankPoint), to.shore);
            const spanMeters = distance(bankPoint, opposite);
            if (spanMeters < 4 || spanMeters > 150) continue;
            const span = line([bankPoint, opposite]);
            if (intersection(span, river).getLength() < 0.92 * spanMeters || !allowed.covers(span)) continue;

            const [, start] = nearPoint(point(bankPoint), from.landing);
            const [, end] = nearPoint(point(opposite), to.landing);
            const approachA = distance(start, bankPoint), approachB = distance(end, opposite);
            if (Math.max(approachA, approachB) > approachLimit) continue;
            candidates.push({
              centerline: [start, bankPoint, opposite, end],
              midpoint: bankPoint.map((v, i) => (v + opposite[i]) / 2),
              spanMeters, length: approachA + spanMeters + approachB,
            });
          }
        }
      }
    });
    const selected = [];
    const spacing = Math.min(36, Math.max(18, Math.sqrt(park.shape.getArea()) * 0.12));
    const separation = candidate => selected.length
      ? Math.min(...selected.map(link => distance(link.midpoint, candidate.midpoint)))
      : 0;
    while (candidates.length && selected.length < maxLinksPerPark) {
      candidates.sort((a, b) => a.length - b.length + 0.85 * (separation(b) - separation(a)));
      const candidate = candidates.shift();
      if (selected.length && separation(candidate) < spacing) continue;
      const { centerline, spanMeters } = candidate;
      const trace = line(centerline);
      if (!allowed.covers(trace) || intersection(trace, protectedGround).getLength() > seam) continue;
      if (intersection(trace, river).getLength() > spanMeters + 1) continue;
      const strip = cleanArea(subtract(intersection(trace.buffer(pathWidth / 2), park.shape), protectedGround));
      if (strip.isEmpty() || !strip.buffer(-0.72).covers(trace)) continue;
      const localRoad = intersection(road, strip);
      if (lines(intersection(trace, localRoad)).some(part => part.getLength() > 8)) continue;
      const deck = intersection(strip, river);
      if (selected.some(link => intersection(link.deck, deck).getArea() > 0.01)) continue;
      chosen.push({ parkIndex: park.parkIndex, centerline, spanMeters, width: pathWidth, shape: strip });
      selected.push({ deck, midpoint: candidate.midpoint });
    }
  }
  return chosen;
}
