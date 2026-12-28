import { cleanPoints, line } from '../../city/semantics/geometry.js';

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

function isRing(route, records) {
  if (!route.isClosed()) return false;
  const points = cleanPoints(route.getCoordinates());
  return records.some(record => {
    const center = [record.center.x, record.center.y];
    return Math.abs(route.getLength() - Math.PI * 2 * record.radius) < 2 &&
      points.every(at => Math.abs(distance(at, center) - record.radius) < 0.15);
  });
}

function isCircumferential(route, records) {
  const points = cleanPoints(route.getCoordinates());
  if (points.length < 2 || route.getLength() < 5) return false;
  return records.some(record => {
    const center = [record.center.x, record.center.y];
    const outer = Math.max(record.fieldSize ?? record.radius * 2.5, (record.transitionRadius ?? record.radius + 14) + 12);
    let tangentLength = 0, totalLength = 0, sweep = 0, turn = 0, previous;
    let nearTransition = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], length = distance(a, b);
      if (length < 0.01) continue;
      totalLength += length;
      const midpoint = a.map((value, axis) => (value + b[axis]) / 2);
      const radius = distance(midpoint, center);
      const direction = b.map((value, axis) => (value - a[axis]) / length);
      if (previous) turn += Math.acos(Math.max(-1, Math.min(1, dot(previous, direction))));
      previous = direction;
      if (radius < record.radius + 3 || radius > outer) continue;
      const radial = midpoint.map((value, axis) => (value - center[axis]) / radius);
      if (Math.abs(dot(radial, direction)) > 0.45) continue;
      tangentLength += length;
      sweep += length / radius;
      if (Math.abs(radius - (record.transitionRadius ?? record.radius + 14)) <= 2.8) nearTransition += length;
    }
    return totalLength > 0 && tangentLength / totalLength >= 0.62 &&
      (turn >= 0.10 && sweep >= 0.22 || nearTransition / totalLength >= 0.7);
  });
}

// Circumferential routes share one two-way local configuration; the actual civic
// roundabout is circulated in one direction and is never split into neighborhood one-ways.
export function normalizeRadialStreets(streets, centers) {
  const configurations = new Map();
  const normalized = Object.fromEntries(Object.keys(streets).map(kind => [kind, []]));
  const roundabouts = [];
  for (const [kind, routes] of Object.entries(streets)) {
    for (const route of routes) {
      if (kind === 'coastal' || kind === 'riverbank') {
        normalized[kind].push(route);
        continue;
      }
      if (isRing(route, centers)) {
        // Screen coordinates have a downward y-axis. Circulation is counterclockwise.
        const reversed = line(cleanPoints(route.getCoordinates()).reverse());
        roundabouts.push(reversed);
        configurations.set(reversed, 'roundabout');
      } else if ((!centers.some(record => record.smoothApproaches) || kind === 'minor') && isCircumferential(route, centers)) {
        normalized.minor.push(route);
        configurations.set(route, 'circumferential');
      } else {
        normalized[kind].push(route);
      }
    }
  }
  // Keep the closed ring available as a connector during neighborhood route analysis.
  normalized.minor.push(...roundabouts);
  return { normalized, configurations, roundabouts };
}
