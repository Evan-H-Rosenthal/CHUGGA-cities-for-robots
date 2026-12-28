import {
  add, boundaryPoint, closestPoint, cross, direction, distance, dot, inside,
  intersection, mix, point, scale, sub,
} from '../../src/engine/geometry/street-vectors.js';
import { highway, roadTypes } from '../../src/engine/roads/street-hierarchy.js';
import { createTensorField } from './tensor.js';

const tiers = {
  arterial: { step: 22, min: 75, max: 410, snap: 24 },
  collector: { step: 15, min: 40, max: 175, snap: 21 },
  local: { step: 10, min: 21, max: 125, snap: 23 },
};

function magnitude(vector) {
  return Math.hypot(vector.x, vector.y);
}

function unit(vector) {
  return scale(vector, 1 / magnitude(vector));
}

function segments(road) {
  return road.points.slice(1).map((b, i) => {
    const a = road.points[i];
    return { a, b, heading: unit(sub(b, a)), road };
  });
}

function* branchSites(road, spacing, random) {
  let remaining = spacing * (0.5 + random() * 0.4);
  for (const { a, b, heading } of segments(road)) {
    const length = distance(a, b);
    while (remaining < length) {
      yield { origin: mix(a, b, remaining / length), heading: point(-heading.y, heading.x) };
      remaining += spacing * (0.86 + random() * 0.28);
    }
    remaining -= length;
  }
}

export function hierarchicalGrowth(random, guided = false) {
  const trunk = highway(random);
  const field = guided ? createTensorField(random) : null;
  const roads = [trunk];
  const network = segments(trunk);

  function grow(origin, initialHeading, type, parent) {
    const { step, min, max, snap } = tiers[type];
    const deadEnd = type === 'local' && random() < 0.26;
    const limit = deadEnd ? 29 + random() * 28 : max * (0.78 + 0.22 * random());
    const style = roadTypes[type];
    const points = [origin];
    const provisional = [];
    let heading = initialHeading;
    let length = 0;
    let connected = false;
    let boundary = false;

    while (length < limit) {
      const start = points.at(-1);
      if (field) {
        const primary = field(start, 0, heading);
        const secondary = field(start, 1, heading);
        if (primary && secondary) {
          const preferred = dot(heading, primary) > dot(heading, secondary) ? primary : secondary;
          heading = unit(mix(heading, preferred, 0.67));
        }
      } else {
        const angle = Math.atan2(heading.y, heading.x);
        heading = direction(angle + (random() - 0.5) * (type === 'arterial' ? 0.16 : 0.38));
      }

      const proposal = add(start, scale(heading, Math.min(step, limit - length)));
      let end = boundaryPoint(start, proposal);
      let junction = null;
      let nearest = snap;
      const candidates = [...network, ...provisional.slice(0, -2)];
      const mayJoin = target => target.road?.type !== 'highway' || type === 'arterial';

      for (const target of candidates) {
        const hit = intersection(start, end, target.a, target.b);
        if (hit) {
          end = hit;
          junction = target;
        }
      }

      if (!junction && !deadEnd && length + step >= min / 2 && inside(proposal)) {
        for (const target of candidates) {
          if (!mayJoin(target)) continue;
          const close = closestPoint(proposal, target.a, target.b);
          const toward = sub(close, start);
          const gap = distance(proposal, close);
          if (gap >= nearest || dot(toward, heading) < step * 0.55 ||
              Math.abs(cross(unit(toward), target.heading)) < 0.38) continue;
          nearest = gap;
          end = close;
          junction = target;
        }
        if (junction) {
          for (const target of candidates) {
            const hit = intersection(start, end, target.a, target.b);
            if (hit && distance(start, hit) < distance(start, end) - 1e-6) {
              end = hit;
              junction = target;
            }
          }
        }
      }

      if (junction && (!mayJoin(junction) || Math.abs(cross(heading, junction.heading)) < 0.28)) break;
      const advance = distance(start, end);
      if (advance < 0.1) break;

      const crowded = candidates.some(target => {
        if (target === junction) return false;
        const other = roadTypes[target.road?.type ?? type];
        const clearance = (style.width + other.width) / 2 + style.sidewalk + other.sidewalk + 2;
        const endGap = distance(end, closestPoint(end, target.a, target.b));
        if (length < clearance && target.road === parent) return false;
        // Opposite branches can share a launch point. Only exempt the departing segment.
        if (length < clearance && distance(origin, target.road?.points[0] ?? target.a) < 1e-6 &&
            dot(sub(target.b, origin), initialHeading) <= 0 && endGap > length) return false;
        // Adjacent segments of the road we are joining form the same junction.
        if (junction?.road && target.road === junction.road && endGap < clearance) return false;
        const middle = mix(start, end, 0.5);
        return Math.min(endGap, distance(middle, closestPoint(middle, target.a, target.b))) < clearance;
      });
      if (crowded) break;

      points.push(end);
      provisional.push({ a: start, b: end, heading: unit(sub(end, start)) });
      length += advance;
      connected = junction !== null;
      boundary = !inside(proposal) && !connected;
      if (connected || boundary) break;
    }

    if (length < min) return;
    const road = { type, points };
    if (type === 'local' && !connected && !boundary) road.culDeSac = true;
    roads.push(road);
    network.push(...segments(road));
  }

  const [west, east] = trunk.points;
  const bearing = unit(sub(east, west));
  const normal = point(-bearing.y, bearing.x);
  for (const fraction of [0.19 + random() * 0.19, 0.62 + random() * 0.19]) {
    const origin = mix(west, east, fraction);
    grow(origin, normal, 'arterial', trunk);
    grow(origin, scale(normal, -1), 'arterial', trunk);
  }

  for (const [parentType, type, spacing] of [
    ['arterial', 'collector', 45],
    ['collector', 'local', 29],
  ]) {
    for (const parent of roads.filter(road => road.type === parentType)) {
      for (const { origin, heading } of branchSites(parent, spacing, random)) {
        grow(origin, heading, type, parent);
        grow(origin, scale(heading, -1), type, parent);
      }
    }
  }
  return roads;
}

export const tensorGuidedGrowth = random => hierarchicalGrowth(random, true);
