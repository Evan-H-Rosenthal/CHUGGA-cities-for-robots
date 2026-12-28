import {
  add, boundaryPoint, closestPoint, direction, distance, inside,
  intersection, point, scale, SIZE, TAU,
} from '../../src/engine/geometry/street-vectors.js';

export function roadGrowth(random) {
  const streets = [];
  const origin = point(SIZE * (0.4 + random() * 0.2), SIZE * (0.4 + random() * 0.2));
  const bearing = random() * TAU;
  const queue = Array.from({ length: 4 }, (_, i) => ({
    start: origin, angle: bearing + i * Math.PI / 2, age: 0,
  }));

  for (let i = 0; i < queue.length && streets.length < 155; i++) {
    const { start, angle, age } = queue[i];
    const length = 27 + random() * 20;
    const proposal = add(start, scale(direction(angle), length));
    let end = boundaryPoint(start, proposal);
    let joined = !inside(proposal);
    let snap = end;
    let snapDistance = 12;

    for (const [a, b] of streets) {
      const crossing = intersection(start, end, a, b);
      if (crossing) {
        end = crossing;
        joined = true;
      }
      const nearest = closestPoint(end, a, b);
      const gap = distance(end, nearest);
      if (gap < snapDistance && distance(start, nearest) > 12) {
        snap = nearest;
        snapDistance = gap;
      }
    }

    if (!joined && snapDistance < 12) {
      end = snap;
      joined = true;
      for (const [a, b] of streets) end = intersection(start, end, a, b) ?? end;
    }

    if (distance(start, end) < 10) continue;
    const midpoint = scale(add(start, end), 0.5);
    const overcrowded = streets.some(([a, b]) =>
      distance(midpoint, closestPoint(midpoint, a, b)) < 7);
    if (overcrowded) continue;
    streets.push([start, end]);
    if (joined) continue;

    const turn = (random() - 0.5) * 0.38;
    if (age < 4 || random() < 0.91) queue.push({ start: end, angle: angle + turn, age: age + 1 });
    if (age > 0 && random() < 0.67) {
      const side = random() < 0.5 ? -1 : 1;
      queue.push({ start: end, angle: angle + side * (Math.PI / 2 + turn), age: 0 });
      if (random() < 0.22) queue.push({ start: end, angle: angle - side * Math.PI / 2, age: 0 });
    }
  }
  return streets;
}
