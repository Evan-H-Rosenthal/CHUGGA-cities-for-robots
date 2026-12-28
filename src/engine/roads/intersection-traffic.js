import { hasMedian, laneWidth, lanesPerDirection, medianWidth, metricRoadWidths } from '../../city/mapgenerator-profiles.js';
import { cleanPoints, line, localPolygons, spatialIndex, polygons, point, union } from '../../city/semantics/geometry.js';
import { approachLaneSection } from './expanded-streets.js';

const add = (a, b, scale = 1) => [a[0] + b[0] * scale, a[1] + b[1] * scale];
const delta = (a, b) => add(a, b, -1);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const distance = (a, b) => Math.hypot(...delta(a, b));
const right = ([x, y]) => [-y, x];
const bearing = ([x, y]) => Math.atan2(y, x);
const clamp = (v, min, max) => Math.max(min, Math.min(v, max));

function measureRoute(points) {
  const coordinates = cleanPoints(points);
  const stations = [0];
  for (let i = 1; i < coordinates.length; i++) {
    stations.push(stations[i - 1] + distance(coordinates[i], coordinates[i - 1]));
  }
  return { coordinates, stations, junctionStations: [] };
}

function frameAt(leg, offset) {
  const { sign, station, route: { coordinates, stations } } = leg;
  const along = clamp(station + sign * offset, 0, stations.at(-1));
  let i = leg.step;
  while (i < stations.length - 1 && along > stations[i]) i++;
  while (i > 1 && along < stations[i - 1]) i--;
  const length = stations[i] - stations[i - 1];
  const unit = delta(coordinates[i], coordinates[i - 1]).map(value => value / length);
  return { at: add(coordinates[i - 1], unit, along - stations[i - 1]), outward: unit.map(value => value * sign) };
}

function groupByJunction(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.junction.join();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

function planApproach(leg, id, junction, crossings, refined=false) {
  const { kind, limit } = leg;
  const oneWay = kind === 'oneway';
  const lanes = oneWay ? 1 : lanesPerDirection[kind];
  const incoming = oneWay && leg.sign > 0 ? 0 : lanes;
  const outgoing = oneWay && leg.sign < 0 ? 0 : lanes;
  const halfMedian = hasMedian(kind) ? medianWidth / 2 : 0;
  const paint = crossings.flatMap(crossing => {
    if (crossing.kind === 'scramble') {
      return [Math.max(...crossing.ends.map(({ curb }) => dot(delta(curb, junction), leg.direction))) + 0.65];
    }
    const [a, b] = crossing.centerline;
    const projection = dot(delta(crossing.center, junction), leg.direction);
    return projection > 0 && Math.abs(dot(delta(a, b), leg.direction)) < distance(a, b) * 0.4 &&
      Math.abs(cross(leg.direction, delta(crossing.center, junction))) < 2
      ? [projection + crossing.width / 2 + 0.65] : [];
  });
  const profile = leg.profile;
  const desiredStop = paint.length ? Math.max(...paint) : (profile?.widthForCrossing ?? metricRoadWidths[kind]) / 2 + 2;
  const short = limit < desiredStop + 2;
  const stop = frameAt(leg, Math.min(desiredStop, limit));
  const arrow = frameAt(leg, Math.min(desiredStop + 4.2, limit));
  const atOffset = (frame, offset) => add(frame.at, right(frame.outward), offset);
  if (profile) {
    const station = leg.station + leg.sign * Math.min(desiredStop, limit);
    if (refined) {
      // A paint anchor can lie inside the junction mask even when the
      // approach has usable lane geometry further along the same section.
      const probes = [...new Set([Math.min(desiredStop, limit), ...Array.from(
        { length: Math.ceil(limit / 0.25) }, (_, i) => Math.min(limit, (i + 1) * 0.25))])]
        .filter(offset => offset >= (leg.internalClearance ?? 0))
        .sort((a, b) => Math.abs(a - desiredStop) - Math.abs(b - desiredStop));
      let best = null;
      for (const offset of probes) {
        const frame = frameAt(leg, offset);
        const composition = approachLaneSection(profile, leg.station + leg.sign * offset, leg.sign);
        const collect = (lanes, dir) => lanes.flatMap((lane, i) => {
          const lateral = lane.offset * leg.sign, at = atOffset(frame, lateral);
          if (!lane.ground?.covers(point(at))) return [];
          return [{ id: id + '-' + dir + (i + 1), laneId: lane.id, index: i + 1,
            type: lane.type, width: lane.width, offset: lateral, permittedTurns: lane.permittedTurns,
            at, arrowAt: atOffset(frameAt(leg, Math.min(offset + 4.2, limit)), lateral) }];
        });
        const incoming = collect(composition.incoming, 'in'), outgoing = collect(composition.outgoing, 'out');
        const count = incoming.length + outgoing.length;
        if (count && (!best || count > best.count)) best = {frame, incoming, outgoing, count, offset};
        if (count && count === composition.incoming.length + composition.outgoing.length) break;
      }
      const frame = best?.frame ?? { outward: leg.direction };
      const incoming = best?.incoming ?? [], outgoing = best?.outgoing ?? [];
      const offsets = incoming.flatMap(lane => [lane.offset - lane.width / 2, lane.offset + lane.width / 2]);
      const paintFits = !!best && !short && best.offset >= desiredStop - 0.25 && best.offset + 2 <= limit;
      return { id, kind, bearing: bearing(frame.outward), junctionBearing: bearing(leg.direction),
        route: leg.routeIndex, sign: leg.sign, station: leg.station, available: limit, outward: frame.outward,
        arrowOutward: best ? frameAt(leg, Math.min(best.offset + 4.2, limit)).outward : frame.outward,
        short: !paintFits, incoming, outgoing,
        ...(!best && { laneAssociation: 'no-exposed-travel-lane' }),
        left: leg.sign > 0 ? profile.left : -profile.right, right: leg.sign > 0 ? profile.right : -profile.left,
        stopLine: paintFits && incoming.length ? [atOffset(frame, Math.min(...offsets)), atOffset(frame, Math.max(...offsets))] : null };
    }
    const composition = approachLaneSection(profile, station, leg.sign);
    const laneData = (lane, i, dir) => ({
      id: id + '-' + dir + (i + 1), laneId: lane.id, index: i + 1,
      type: lane.type, width: lane.width, offset: lane.offset * leg.sign,
      permittedTurns: lane.permittedTurns,
      at: atOffset(stop, lane.offset * leg.sign), arrowAt: atOffset(arrow, lane.offset * leg.sign),
    });
    const incoming = composition.incoming.filter(lane => lane.ground && !lane.ground.isEmpty()).map((lane, i) => laneData(lane, i, 'in'));
    const outgoing = composition.outgoing.filter(lane => lane.ground && !lane.ground.isEmpty()).map((lane, i) => laneData(lane, i, 'out'));
    const blocked = [...incoming, ...outgoing].some(lane =>
      ![...composition.incoming, ...composition.outgoing].find(item => item.id === lane.laneId).ground.covers(point(lane.at)));
    const left = leg.sign > 0 ? profile.left : -profile.right;
    const rightEdge = leg.sign > 0 ? profile.right : -profile.left;
    const stopOffsets = incoming.flatMap(lane => [lane.offset - lane.width / 2, lane.offset + lane.width / 2]);
    return { id, kind, bearing: bearing(leg.direction), outward: stop.outward, arrowOutward: arrow.outward,
      short: short || blocked, incoming, outgoing, left, right: rightEdge,
      stopLine: short || blocked || !incoming.length ? null : [atOffset(stop, Math.min(...stopOffsets)), atOffset(stop, Math.max(...stopOffsets))] };
  }
  const laneData = (i, direction) => {
    const offset = oneWay ? 0 : (halfMedian + laneWidth * (i + 0.5)) * (direction === 'in' ? -1 : 1);
    return {
      id: id + '-' + direction + (i + 1), index: i + 1, width: oneWay ? metricRoadWidths.oneway : laneWidth,
      at: atOffset(stop, offset), arrowAt: atOffset(arrow, offset),
    };
  };
  return {
    id, kind, bearing: bearing(refined?stop.outward:leg.direction), ...(refined&&{junctionBearing:bearing(leg.direction),route:leg.route,sign:leg.sign,station:leg.station,available:limit}), outward: stop.outward, arrowOutward: arrow.outward, short,
    stopLine: short || !incoming ? null : [atOffset(stop, -metricRoadWidths[kind] / 2 + 0.2),
      atOffset(stop, oneWay ? metricRoadWidths[kind] / 2 - 0.2 : -halfMedian - 0.13)],
    incoming: Array.from({ length: incoming }, (_, i) => laneData(i, 'in')),
    outgoing: Array.from({ length: outgoing }, (_, i) => laneData(i, 'out')),
  };
}

function proposeMovements(approaches, pavement, findMedian, refined) {
  return approaches.filter(source => source.incoming.length).flatMap(source => {
    const travel = source.outward.map(value => -value);
    const exits = approaches.filter(target => target !== source && target.outgoing.length).map(target => ({
      target, angle: Math.atan2(cross(travel, target.outward), dot(travel, target.outward)),
    }));
    const straight = exits.reduce((best, exit) => Math.abs(exit.angle) < Math.abs(best.angle) ? exit : best, { angle: Infinity });
    return exits.flatMap(exit => {
      const { target, angle } = exit;
      const turn = exit === straight && Math.abs(angle) <= Math.PI / 5 ? 'through' : angle < 0 ? 'left' : 'right';
      const from = source.incoming[0]?.permittedTurns ? source.incoming.filter(lane => lane.permittedTurns.includes(turn)) :
        turn === 'through' ? source.incoming : [turn === 'left' ? source.incoming[0] : source.incoming.at(-1)];
      return from.map(lane => {
        const to = turn === 'left' ? target.outgoing[0] : turn === 'right' ? target.outgoing.at(-1)
          : (target.outgoing.find(item => item.index === lane.index) ?? target.outgoing.at(-1));
        const buildPath = scale => {
        const span = distance(lane.at, to.at) * scale;
        const a = add(lane.at, travel, span), b = add(to.at, target.outward, -span);
        return Array.from({ length: 15 }, (_, i) => {
          const t = i / 14, s = 1 - t;
          return lane.at.map((value, axis) => s ** 3 * value + 3 * s ** 2 * t * a[axis] +
            3 * s * t ** 2 * b[axis] + t ** 3 * to.at[axis]);
        });
        };
        const paths = (refined ? [0.45, 0.30, 0.60, 0.18] : [0.45]).map(buildPath);
        const fits = path => {
          const curve = line(path);
          return pavement.some(shape => shape.covers(curve)) && !findMedian(curve).some(shape => shape.intersects(curve));
        };
        const candidate = paths.find(fits), path = candidate ?? paths[0];
        const reason = !refined && (source.short || target.short) ? 'short-approach'
          : Math.abs(angle) > 5 * Math.PI / 6 ? 'sharp-turn'
          : !candidate
            ? 'outside-carriageway' : null;
        return { fromLaneId: lane.id, toLaneId: to.id, turn, path, status: reason ? 'review' : 'candidate', reason };
      });
    });
  });
}

function placeMasts(poles, junction, legs, approaches, refined=false) {
  const options = poles.flatMap(pole => legs.flatMap((leg, i) => {
    const mount = approaches[i];
    if(refined&&mount.short)return [];
    const radius = leg.profile ? leg.profile.widthForCrossing / 2 : metricRoadWidths[leg.kind] / 2;
    const distanceAlong = dot(delta(pole.center, refined ? leg.at : junction), leg.direction);
    if (distanceAlong < -0.5 || distanceAlong > Math.min(leg.limit + 1.5, radius + 9)) return [];
    const frame = frameAt(leg, Math.max(0, distanceAlong));
    const normal = right(frame.outward);
    const lateral = dot(delta(pole.center, frame.at), normal);
    const curbGap = Math.abs(lateral) - (leg.profile ? (lateral > 0 ? mount.right : -mount.left) : radius);
    if (curbGap < -0.7 || curbGap > 2.6) return [];
    const farSide = mount.kind === 'oneway' ? !mount.incoming.length : lateral > 0;
    const aims = farSide ? approaches.filter(target => target.incoming.length && (!refined||!target.short) && target !== mount &&
      dot(leg.direction, target.outward) < -0.8) : [mount].filter(target => target.incoming.length);
    return aims.map(target => ({
      pole, target, mount, farSide, normal, lateral, mountDirection: frame.outward,
      score: Math.abs(curbGap - 0.25) + (farSide ? (1 + dot(leg.direction, target.outward)) * 3 : 1),
    }));
  })).sort((a, b) => a.score - b.score);

  const byPole = new Map(poles.map(pole => [pole.id, options.filter(option => option.pole === pole)]));
  const served = new Map();
  // Reserve one mast per feasible approach before assigning duplicate signal heads.
  function cover(pole, visited) {
    for (const option of byPole.get(pole.id)) {
      const id = option.target.id;
      if (visited.has(id)) continue;
      visited.add(id);
      const previous = served.get(id);
      if (!previous || cover(previous.pole, visited)) {
        served.set(id, option);
        return true;
      }
    }
    return false;
  }
  for (const pole of poles) cover(pole, new Set());
  const assigned = new Map([...served.values()].map(option => [option.pole.id, option]));
  return poles.map(pole => {
    const option = assigned.get(pole.id) ?? byPole.get(pole.id)[0];
    if (!option) return { poleId: pole.id, pole: pole.center, status: 'review', reason: 'no-perpendicular-mount' };
    const { mount, target, normal, lateral, farSide, mountDirection } = option;
    const heads = [];
    for (const lane of target.incoming) {
      const index = Math.min(lane.index, Math.max(mount.incoming.length, mount.outgoing.length));
      const actual = mount.left !== undefined && (farSide ? mount.outgoing : mount.incoming)[index - 1];
      const offset = actual ? actual.offset : mount.kind === 'oneway' ? 0 :
        ((hasMedian(mount.kind) ? medianWidth / 2 : 0) + laneWidth * (index - 0.5)) * Math.sign(lateral);
      const head = heads.find(head => head.index === index);
      if (head) head.laneIds.push(lane.id);
      else heads.push({ index, at: add(pole.center, normal, offset - lateral), facing: target.outward, laneIds: [lane.id] });
    }
    return {
      poleId: pole.id, pole: pole.center, status: 'candidate', mountApproachId: mount.id, approachId: target.id,
      placement: farSide ? 'far-side' : 'near-side', mountDirection, arm: [pole.center, heads[0].at], heads,
    };
  });
}

export function planIntersectionTraffic(junctions, roads, crossings, furniture, pavement, median, expanded, parking, refined=false) {
  const routes = Object.values(roads).flat().map(measureRoute);
  const prepared = junctions.map(junction => junction.legs.map(leg => {
    const route = routes[leg.route];
    let {station,step}=leg;
    if(refined&&Number.isFinite(station)){
      const segment=route.stations.findIndex((end,i)=>i>0&&end>=station);
      step=segment<1?route.stations.length-1:segment;
    } else {
      const start=route.coordinates[step-1], span=route.stations[step]-route.stations[step-1];
      const unit=delta(route.coordinates[step],start).map(value=>value/span);
      station=route.stations[step-1]+clamp(dot(delta(leg.at,start),unit),0,span);
    }
    route.junctionStations.push({ junction, station });
    return { ...leg, routeIndex: leg.route, route, station, step, profile: expanded?.profiles[leg.route] };
  }).sort((a, b) => bearing(a.direction) - bearing(b.direction)));
  const crossingsAt = groupByJunction(crossings);
  const polesAt = groupByJunction(furniture.filter(item => item.kind === 'trafficLight'));
  const findRoad = localPolygons(pavement, 30);
  const findMedian = spatialIndex(polygons(parking ? union([median, parking]) : median));
  return junctions.map((junction, i) => {
    const id = i + 1;
    const key = junction.at.join();
    const legs = prepared[i].map(leg => {
      const remaining = leg.sign > 0 ? leg.route.stations.at(-1) - leg.station : leg.station;
      const next = leg.route.junctionStations.reduce((nearest, other) => {
        const gap = leg.sign * (other.station - leg.station);
        return other.junction !== junction && gap > 0.1 ? Math.min(nearest, gap) : nearest;
      }, Infinity);
      return { ...leg, limit: Math.min(remaining, next * 0.5, 26) };
    });
    const approaches = legs.map((leg, n) => planApproach(leg, id + '.' + (n + 1), refined ? leg.at : junction.at, crossingsAt.get(key) ?? [],refined));
    const signals = placeMasts(polesAt.get(key) ?? [], junction.at, legs, approaches,refined);
    return { id, at: junction.at, approaches, signals, ...(junction.members && { members: junction.members, internalConnectors: junction.internalConnectors, envelope: junction.envelope }), movements: proposeMovements(approaches, findRoad(junction.at), findMedian, refined) };
  });
}
