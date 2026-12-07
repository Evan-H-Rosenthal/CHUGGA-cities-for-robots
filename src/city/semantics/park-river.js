
import { seededRandom } from '../../streets/geometry.js';
import { measureRoute } from './bridges.js';
import { cleanArea, containsPoint, intersection, line, lines, point, polygon, polygons, seam, subtract, union, xy } from './geometry.js';
import { parkPathWidth } from './links.js';

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function largeParksAcrossRiver(parks, water, river) {
  if (river.isEmpty()) return [];
  const shore = river.buffer(seam * 2);
  const result = [];
  for (const { shape, index } of parks) {
    if (intersection(shape, river).getArea() < 12 || result.some(park => park.shape.equalsTopo(shape))) continue;
    const banks = polygons(subtract(shape, water)).filter(bank => bank.getArea() >= 45)
      .map(shape => intersection(shape.getBoundary(), shore)).filter(bank => bank.getLength() >= 2);
    if (banks.length >= 2) result.push({ shape, parkIndex: index, banks });
  }
  return result;
}

function tensorPlan(park, river, random) {
  const shore = lines(park.banks.slice().sort((a, b) => b.getLength() - a.getLength())[0])
    .sort((a, b) => b.getLength() - a.getLength())[0];
  if (!shore) return;
  const start = xy(shore.getStartPoint().getCoordinate()), end = xy(shore.getEndPoint().getCoordinate());
  const axisLength = distance(start, end);
  if (axisLength < 12) return;
  const [u, v] = end.map((n, i) => (n - start[i]) / axisLength);
  const origin = xy(intersection(park.shape, river).getCentroid().getCoordinate());
  const frame = ([x, y]) => [(x - origin[0]) * u + (y - origin[1]) * v, (y - origin[1]) * u - (x - origin[0]) * v];
  const position = (s, t) => [origin[0] + s * u - t * v, origin[1] + s * v + t * u];
  const local = park.shape.getCoordinates().map(p => frame(xy(p))[0]);
  const low = Math.min(...local), high = Math.max(...local);
  const reach = Math.hypot(park.shape.getEnvelopeInternal().getWidth(), park.shape.getEnvelopeInternal().getHeight());
  const sections = [];
  const steps = Math.ceil((high - low) / 2);
  for (let i = 0; i <= steps; i++) {
    const s = low + (high - low) * i / steps;
    const ray = line([position(s, -reach), position(s, reach)]);
    const spans = lines(intersection(ray, river)).map(span =>
      span.getCoordinates().map(p => frame(xy(p))[1])).map(ts => [Math.min(...ts), Math.max(...ts)])
      .sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
    if (spans.length) sections.push({ s, bounds: spans[0] });
  }
  if (sections.length < 6) return;

  const first = sections[0].s, last = sections.at(-1).s;
  const phase = random() * Math.PI * 2;
  for (const section of sections) {
    const [a, b] = section.bounds;
    const t = (section.s - first) / (last - first);
    const blend = Math.sin(Math.PI * t) ** 2;
    const width = (b - a) / 2;
    section.center = (a + b) / 2 + Math.min(3.5, width * 0.2) * blend * Math.sin(Math.PI * 3 * t + phase);
    section.half = width * (1 - 0.32 * blend);
  }
  function sample(s) {
    let i = sections.findIndex(section => section.s > s);
    if (i < 0) i = sections.length - 1;
    i = Math.max(1, i);
    const a = sections[i - 1], b = sections[i];
    const t = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s)));
    return a.center + (b.center - a.center) * t;
  }

  // Trace both families of the local orthogonal tensor over the entire park.
  const inside = containsPoint(park.shape.buffer(1.5));
  function trace(seed, across) {
    function step(p, sign) {
      const [s] = frame(p);
      const slope = Math.max(-0.45, Math.min(0.45, (sample(s + 5) - sample(s - 5)) / 10));
      const length = Math.hypot(1, slope);
      const [a, b] = across ? [-slope, 1] : [1, slope];
      return p.map((value, i) => value + sign * 1.4 * (i === 0 ? a * u - b * v : a * v + b * u) / length);
    }
    const rays = [-1, 1].map(sign => {
      const result = [];
      let cursor = seed;
      for (let i = 0; i < Math.ceil(reach * 2); i++) {
        cursor = step(cursor, sign);
        result.push(cursor);
        if (!inside(point(cursor))) break;
      }
      return result;
    });
    return lines(intersection(line([...rays[0].reverse(), seed, ...rays[1]]), park.shape))
      .find(part => part.distance(point(seed)) <= seam && part.getLength() > 8);
  }
  const middle = (first + last) / 2;
  const across = [0.15, 0.325, 0.5, 0.675, 0.85].flatMap(t => {
    const s = first + (last - first) * t;
    const path = trace(position(s, sample(s)), true);
    return path ? [path] : [];
  });
  const width = sections[Math.floor(sections.length / 2)].half;
  const along = [-1, 1].flatMap(side => [14, 33].flatMap(offset => {
    const path = trace(position(middle, sample(middle) + side * (width + offset)), false);
    return path ? [path] : [];
  }));

  // The water cuts the already traced paths. Blend back to the original banks at the ends.
  const ribbon = polygon([
    ...sections.map(({ s, center, half }) => position(s, center - half)),
    ...sections.slice().reverse().map(({ s, center, half }) => position(s, center + half)),
  ]);
  const zone = intersection(park.shape, polygon([position(first, -reach), position(last, -reach),
    position(last, reach), position(first, reach)]));
  const released = subtract(intersection(zone, river), ribbon);
  return { ...park, across, routes: [...across, ...along], released };
}

export function planRiverParks(parks, river, seed) {
  const plans = parks.flatMap(park => {
    const plan = tensorPlan(park, river, seededRandom(seed + ':river-park:' + park.parkIndex));
    return plan?.across.length ? [plan] : [];
  });
  return { plans, river: cleanArea(subtract(river, union(plans.map(p => p.released)))) };
}

export function parkRiverLinks(plans, paths, river, obstacles, road) {
  const chosen = [];
  for (const park of plans) {
    const landings = intersection(paths, park.shape).buffer(-0.76);
    if (landings.isEmpty()) continue;
    const usable = containsPoint(landings);
    const candidates = [];
    for (const path of park.across) {
      const route = measureRoute(path.getCoordinates().map(xy));
      for (const wet of lines(intersection(path, river))) {
        if (wet.getLength() < 4) continue;
        const [a, b] = [wet.getStartPoint(), wet.getEndPoint()]
          .map(p => route.project(xy(p.getCoordinate()))).sort((x, y) => x - y);
        function landing(station, sign) {
          for (let offset = 1; offset <= 45; offset++) {
            const next = station + offset * sign;
            if (next < 0 || next > route.length) break;
            if (usable(point(route.at(next)))) return next;
          }
        }
        const start = landing(a, -1), end = landing(b, 1);
        if (start === undefined || end === undefined) continue;
        const centerline = route.slice(start, end);
        const trace = line(centerline);
        if (intersection(trace, river).getLength() > wet.getLength() + 1) continue;
        const shape = cleanArea(subtract(intersection(trace.buffer(parkPathWidth / 2), park.shape), obstacles));
        if (shape.isEmpty() || !shape.buffer(-0.72).covers(trace)) continue;
        if (lines(intersection(trace, intersection(road, shape))).some(part => part.getLength() > 8)) continue;
        candidates.push({ parkIndex: park.parkIndex, centerline, spanMeters: wet.getLength(),
          width: parkPathWidth, shape, midpoint: route.at((a + b) / 2) });
      }
    }
    const selected = [];
    const spacing = Math.min(26, Math.max(12, Math.sqrt(park.shape.getArea()) * 0.08));
    // Keep the field's alignments and favor evenly distributed crossings.
    const order = candidates.length > 3
      ? [candidates[0], candidates[Math.floor(candidates.length / 2)], candidates.at(-1), ...candidates]
      : candidates;
    for (const candidate of order) {
      if (selected.some(link => distance(link, candidate.midpoint) < spacing)) continue;
      const { midpoint, ...link } = candidate;
      chosen.push(link);
      selected.push(midpoint);
      if (selected.length === 3) break;
    }
  }
  return chosen;
}
