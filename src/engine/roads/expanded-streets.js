import { seededRandom } from '../../streets/geometry.js';
import { expandedDefaults, hasMedian, lanesPerDirection, sidewalkWidth } from '../../city/mapgenerator-profiles.js';
import { cleanArea, cleanPoints, intersection, line, lines, offsetLine, point, polygon, polygons, readGeometry,
  spatialIndex, surfaceBand, streetBuffer, subtract, union, write } from '../../city/semantics/geometry.js';
import { compoundRoadJunctions, intersectionLegs } from '../../city/semantics/links.js';

export const laneDimensions = {
  travel: 3.05, wide: 3.4, parking: 2.44, turn: 3.05, parkingLength: 6, median: 2.5,
};

const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const add = (a, b, scale) => [a[0] + b[0] * scale, a[1] + b[1] * scale];
const right = ([x, y]) => [-y, x];

function measure(shape) {
  const points = cleanPoints(shape.getCoordinates());
  const stations = [0];
  for (let i = 1; i < points.length; i++) stations.push(stations.at(-1) + distance(points[i], points[i - 1]));
  const length = stations.at(-1);
  function frame(station) {
    const s = Math.max(0, Math.min(length, station));
    const i = Math.max(1, stations.findIndex(value => value >= s));
    const span = stations[i] - stations[i - 1];
    const direction = points[i].map((value, axis) => (value - points[i - 1][axis]) / span);
    return { at: s === 0 ? points[0] : s === length ? points.at(-1) : add(points[i - 1], direction, s - stations[i - 1]), direction };
  }
  function slice(start, end) {
    return line([frame(start).at, ...points.filter((_, i) => stations[i] > start && stations[i] < end), frame(end).at]);
  }
  function stationAt(leg) {
    const a = points[leg.step - 1], b = points[leg.step];
    const d = b.map((v, i) => v - a[i]);
    const fraction = Math.max(0, Math.min(1, dot(leg.at.map((v, i) => v - a[i]), d) / dot(d, d)));
    return stations[leg.step - 1] + fraction * distance(a, b);
  }
  return { length, frame, slice, stationAt };
}

function band(shape, left, rightEdge) {
  return streetBuffer(offsetLine(shape, (left + rightEdge) / 2), (rightEdge - left) / 2);
}

function travel(width, direction, key, index, count) {
  return { key, type: 'travel', width, direction, permittedTurns: [
    ...(index === 0 ? ['left'] : []), 'through', ...(index === count - 1 ? ['right'] : []),
  ] };
}

function makeProfile(kind, shape, id, water, preferences, random, preserveClosedLoops, radialConfiguration) {
  const oneWay = kind === 'oneway';
  const count = radialConfiguration === 'roundabout' ? 2 : radialConfiguration ? 1
    : oneWay ? (random() < 0.4 ? 2 : 1) : lanesPerDirection[kind];
  const width = radialConfiguration ? laneDimensions.travel
    : oneWay && count === 1 || random() < 0.36 ? laneDimensions.wide : laneDimensions.travel;
  // Retain the standard 2.5 m median and allow a 3.05 m boulevard variant that fits a turn pocket.
  const median = !radialConfiguration && hasMedian(kind) ? (random() < 0.35 ? laneDimensions.turn : laneDimensions.median) : 0;
  const chance = radialConfiguration || preserveClosedLoops && shape.isClosed() || kind === 'coastal' || !intersection(shape, water).isEmpty() ? 0 :
    kind === 'minor' || oneWay ? preferences.localParking : preferences.avenueParking;
  const lane = (type, width, direction, key) => ({ key, type, width, direction, permittedTurns: [] });
  const forward = Array.from({ length: count }, (_, i) => travel(width, 1, 'f' + i, i, count));
  if (radialConfiguration === 'roundabout') {
    forward[0].permittedTurns = ['through'];
    forward[1].permittedTurns = ['through', 'right'];
  }
  const reverse = oneWay ? [] : Array.from({ length: count }, (_, i) => travel(width, -1, 'b' + i, i, count)).reverse();
  const lanes = [
    ...(random() < chance ? [lane('parking', laneDimensions.parking, -1 + (oneWay ? 2 : 0), 'pl')] : []),
    ...reverse, ...(median ? [lane('median', median, 0, 'median')] : []), ...forward,
    ...(random() < chance ? [lane('parking', laneDimensions.parking, 1, 'pr')] : []),
  ];
  let edge = -(oneWay ? count * width / 2 : count * width + median / 2) -
    (lanes[0].type === 'parking' ? laneDimensions.parking : 0);
  for (const item of lanes) {
    item.offset = edge + item.width / 2;
    edge += item.width;
  }
  const left = lanes[0].offset - lanes[0].width / 2, rightEdge = edge;
  return { id, kind, shape, left, right: rightEdge, width: rightEdge - left, lanes, ...measure(shape), junctions: [], pockets: [], ...(radialConfiguration && { radialConfiguration }) };
}

function planPockets(profiles, junctions, frequency, random) {
  for (const junction of junctions) {
    for (const leg of junction.legs) {
      const profile = profiles[leg.route];
      profile.junctions.push({ junction, leg, station: profile.stationAt(leg) });
    }
  }
  for (const profile of profiles) {
    if (profile.radialConfiguration) continue;
    for (const { junction, leg, station } of profile.junctions) {
      const direction = -leg.sign;
      const travelLanes = profile.lanes.filter(lane => lane.type === 'travel' && lane.direction === direction);
      if (!travelLanes.length || random() >= frequency) continue;
      const turns = junction.legs.filter(other => other !== leg &&
        profiles[other.route].lanes.some(lane => lane.type === 'travel' && lane.direction === other.sign)).map(other => {
        const incoming = leg.direction.map(v => -v);
        return Math.atan2(cross(incoming, other.direction), dot(incoming, other.direction));
      }).filter(angle => Math.abs(angle) > Math.PI / 6 && Math.abs(angle) < 5 * Math.PI / 6);
      const leftTurn = turns.some(angle => angle < 0), rightTurn = turns.some(angle => angle > 0);
      if (!leftTurn && !rightTurn) continue;
      const available = leg.sign > 0 ? profile.length - station : station;
      const spacing = profile.junctions.reduce((min, other) => {
        const gap = (other.station - station) * leg.sign;
        return gap > 0.5 ? Math.min(min, gap / 2) : min;
      }, available);
      const reach = Math.min(36, spacing, available);
      // Leave enough room beyond the widest adjoining carriageway for a meaningful queue.
      const throat = Math.max(...junction.legs.map(other => {
        const p = profiles[other.route];
        return Math.max(-p.left, p.right);
      }));
      if (reach < Math.max(throat,leg.internalClearance??0) + 8) continue;
      const range = [station, station + leg.sign * reach].sort((a, b) => a - b);
      const median = profile.lanes.find(lane => lane.type === 'median' && lane.width >= laneDimensions.turn);
      const parking = profile.lanes.find(lane => lane.key === (direction > 0 ? 'pr' : 'pl'));
      const spare = travelLanes.reduce((sum, lane) => sum + lane.width - laneDimensions.travel, 0);
      const inner = travelLanes.reduce((best, lane) => lane.key.endsWith('0') ? lane : best, travelLanes[0]);
      const outer = travelLanes.find(lane => lane.key === (direction > 0 ? 'f' : 'b') + (travelLanes.length - 1));
      const canParking = rightTurn && parking && spare >= laneDimensions.turn - laneDimensions.parking - 1e-6;
      let strategy, turn, key;
      if (leftTurn && median) { strategy = 'median-pocket'; turn = 'left'; key = median.key; }
      else if (canParking && (travelLanes.length < 2 || random() < 0.25)) {
        strategy = 'parking-pocket'; turn = 'right'; key = parking.key;
      } else if (travelLanes.length >= 2) {
        strategy = 'convert-travel'; turn = leftTurn ? 'left' : 'right'; key = (leftTurn ? inner : outer).key;
      } else continue;
      profile.pockets.push({ junction: junction.at, range, direction, strategy, turn, key });
    }
  }
}

function sectionLanes(profile, pocket) {
  const lanes = profile.lanes.map(lane => ({ ...lane, permittedTurns: [...lane.permittedTurns] }));
  if (!pocket) return lanes;
  const chosen = lanes.find(lane => lane.key === pocket.key);
  chosen.type = 'turn';
  chosen.direction = pocket.direction;
  chosen.permittedTurns = [pocket.turn];
  chosen.strategy = pocket.strategy;
  if (pocket.strategy === 'parking-pocket') {
    const travelLanes = lanes.filter(lane => lane.type === 'travel' && lane.direction === pocket.direction);
    const reduction = (laneDimensions.turn - chosen.width) / travelLanes.length;
    chosen.width = laneDimensions.turn;
    travelLanes.forEach(lane => { lane.width -= reduction; });
    let edge = profile.left;
    for (const lane of lanes) {
      lane.offset = edge + lane.width / 2;
      edge += lane.width;
    }
  }
  // When a dedicated turn lane is present, through/shared lanes cannot make that same turn.
  for (const lane of lanes) {
    if (lane.type === 'travel' && lane.direction === pocket.direction) {
      lane.permittedTurns = lane.permittedTurns.filter(turn => turn !== pocket.turn);
    }
  }
  return lanes;
}

export function prepareStreetProfiles(streets,water,seed,settings={},preserveClosedLoops=false,radialConfigurations=new Map()){
  const preferences = { ...expandedDefaults, ...settings };
  const random = seededRandom(seed + ':expanded-street-configurations');
  const profiles = Object.entries(streets).flatMap(([kind, routes]) => routes.map((shape, index) =>
    ({ ...makeProfile(kind, shape, kind + ':' + index, water, preferences, random, preserveClosedLoops, radialConfigurations.get(shape)), index })));
  return {profiles,preferences,random};
}

export function planExpandedStreets(streets,bounds,water,seed,settings={},preserveClosedLoops=false,radialConfigurations=new Map(),refinement=null){
  const prepared=refinement?.prepared??prepareStreetProfiles(streets,water,seed,settings,preserveClosedLoops,radialConfigurations);
  const {preferences,random}=prepared;
  const bySource=new Map(prepared.profiles.map(profile=>[profile.shape,profile]));
  const profiles=refinement?Object.entries(streets).flatMap(([kind,routes])=>routes.map((shape,index)=>{
    const original=bySource.get(refinement.sourceShapes.get(shape)??shape);
    return {...original,kind,index,shape,...measure(shape),junctions:[],pockets:[]};
  })):prepared.profiles;
  const coordinates = Object.fromEntries(Object.entries(streets).map(([kind, routes]) => [kind, routes.map(route => route.getCoordinates())]));
  const corridor=refinement?.surfaceIntegrity?surfaceBand:band;
  const rawJunctions = intersectionLegs(coordinates, subtract(bounds, water), 0.75,!!refinement).filter(j => j.approaches.length >= 3);
  const junctions = refinement ? compoundRoadJunctions(coordinates,rawJunctions,profiles.map(p=>p.width)) : rawJunctions;
  planPockets(profiles, junctions, preferences.turningFrequency, random);
  for (const profile of profiles) {
    const stations=refinement?profile.junctions.map(j=>j.station).filter(s=>s>.05&&s<profile.length-.05):[];
    const cuts = [...new Set([0, profile.length, ...profile.pockets.flatMap(pocket => pocket.range),...stations])].sort((a, b) => a - b);
    profile.sections = cuts.slice(1).flatMap((end, i) => {
      const start = cuts[i];
      if (end - start < 0.01) return [];
      const middle = (start + end) / 2;
      const pocket = profile.pockets.find(p => middle >= p.range[0] && middle <= p.range[1]);
      return [{ start, end, pocket, lanes: sectionLanes(profile, pocket).map(lane => ({ ...lane, id: profile.id + ':' + i + ':' + lane.key })) }];
    });
    profile.pavement = cleanArea(intersection(corridor(profile.shape, profile.left, profile.right), bounds));
    profile.corridor = corridor(profile.shape, profile.left - sidewalkWidth - 0.005, profile.right + sidewalkWidth + 0.005);
    profile.widthForCrossing = Math.max(-profile.left, profile.right) * 2;
  }
  const byKind = Object.fromEntries(Object.entries(streets).map(([kind]) =>
    [kind, profiles.filter(profile => profile.kind === kind)]));
  return { profiles, byKind, preferences, junctions, ...(refinement?.surfaceIntegrity&&{surfaceIntegrity:true}) };
}

export function approachLaneSection(profile, station, sign) {
  const s = Math.max(0, Math.min(profile.length, station));
  const section = profile.sections.find(part => s >= part.start - 1e-6 && s <= part.end + 1e-6) ?? profile.sections[0];
  const lanes = section.lanes.filter(lane => (lane.type === 'travel' || lane.type === 'turn'));
  const ordered = direction => lanes.filter(lane => lane.direction === direction)
    .sort((a, b) => (a.offset - b.offset) * direction);
  return { incoming: ordered(-sign), outgoing: ordered(sign) };
}

function rectangle(at, direction, length, width) {
  const normal = right(direction);
  return polygon([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) =>
    add(add(at, direction, a * length / 2), normal, b * width / 2)));
}

export function finalizeExpandedStreets(plan, bounds, water, junctions, crossings, driveway, pavement, widthAt) {
  const corridor=plan.surfaceIntegrity?surfaceBand:band;
  const openings = spatialIndex([
    ...junctions.flatMap(({ at, legs, envelope }) => {
      if (envelope) return [readGeometry(envelope)];
      const core = point(at).buffer(widthAt(at) / 2 + 2);
      const window = point(at).buffer(widthAt(at) * 1.6);
      const shapes = [...new Set(legs.map(leg => leg.route))].map(id => intersection(plan.profiles[id].pavement, window));
      const overlaps = shapes.flatMap((shape, i) => shapes.slice(i + 1).map(other => intersection(shape, other)));
      // Buffer individual overlaps before combining them, including tiny disconnected intersections.
      return [core, ...overlaps.filter(shape => shape.getArea() > 1e-6).map(shape => shape.buffer(0.5))];
    }),
    ...crossings.map(({ strip }) => strip.buffer(0.5)),
  ]);
  const parkingExclusions = spatialIndex(polygons(driveway.buffer(0.3)));
  const findWater = spatialIndex(polygons(water));
  const turnExclusions = spatialIndex(plan.profiles.flatMap(profile => profile.sections.flatMap(section =>
    section.lanes.filter(lane => lane.type === 'turn').map(lane =>
      corridor(profile.slice(section.start, section.end), lane.offset - lane.width / 2, lane.offset + lane.width / 2)))));
  const lanes = [], medians = [], parkingAreas = [], planting = [], stalls = [], center = [], separators = [], turns = [], oneWayArrows = [];
  const references = [];
  for (const profile of plan.profiles) {
    const intersections = openings(profile.shape, profile.widthForCrossing / 2);
    const junctionMask = union(intersections);
    const relevantParking = union([junctionMask, ...findWater(profile.pavement), ...parkingExclusions(profile.pavement),
      ...turnExclusions(profile.pavement)]);
    const clearLine = (shape, mask) => lines(subtract(intersection(shape, plan.surfaceIntegrity?profile.pavement:bounds), mask))
      .filter(part => part.getLength() > 0.45).map(part => write(part).coordinates);
    for (const { start, end, lanes: crossSection } of profile.sections) {
      const route = plan.surfaceIntegrity&&start===0&&end===profile.length?profile.shape:profile.slice(start, end);
      for (const [i, lane] of crossSection.entries()) {
        const centerline = offsetLine(route, lane.offset);
        const unmasked = intersection(corridor(route, lane.offset - lane.width / 2, lane.offset + lane.width / 2), profile.pavement);
        const mask = lane.type === 'parking' ? relevantParking : junctionMask;
        const shape = cleanArea(subtract(unmasked, mask));
        lane.ground = shape;
        if (shape.isEmpty()) continue;
        const { ground, ...semanticLane } = lane;
        lanes.push({ ...semanticLane, roadId: profile.id, kind: profile.kind, start, end,
          geometry: write(shape), centerline: { type: 'MultiLineString', coordinates: clearLine(centerline, mask) } });
        if (lane.type === 'median') {
          const ground = cleanArea(subtract(shape, water));
          medians.push(ground);
          for (let s = start + 4; s < end; s += 10) {
            const frame = profile.frame(s), at = add(frame.at, right(frame.direction), lane.offset);
            const site = point(at);
            if (ground.covers(site) && ground.getBoundary().distance(site) > 0.35) planting.push(at);
          }
        }
        if (i > 0 && lane.type !== 'median' && crossSection[i - 1].type !== 'median') {
          const previous = crossSection[i - 1];
          const edge = lane.offset - lane.width / 2;
          const opposing = previous.direction !== lane.direction && previous.type !== 'parking' && lane.type !== 'parking';
          const group = opposing ? center : separators;
          for (const offset of opposing ? [edge - 0.13, edge + 0.13] : [edge]) {
            group.push(...clearLine(offsetLine(route, offset), junctionMask));
          }
        }
        if (lane.type === 'parking') {
          parkingAreas.push(shape);
          const tolerance = shape.buffer(0.015);
          for (let s = start + laneDimensions.parkingLength / 2; s + laneDimensions.parkingLength / 2 <= end; s += laneDimensions.parkingLength) {
            const frame = profile.frame(s), at = add(frame.at, right(frame.direction), lane.offset);
            const space = rectangle(at, frame.direction, laneDimensions.parkingLength, lane.width);
            // Full-sized spaces only. Do not squeeze a rectangle into a curve or a junction.
            if (tolerance.covers(space) && !relevantParking.intersects(space) && subtract(space, shape).getArea() < 0.001) {
              stalls.push({ laneId: lane.id, length: laneDimensions.parkingLength, width: lane.width, at,
                bearing: Math.atan2(frame.direction[1], frame.direction[0]), geometry: write(space) });
            }
          }
        }
        if (lane.type === 'travel' || lane.type === 'turn') {
          for (let s = start + 5; s < end - 2; s += 15) {
            const frame = profile.frame(s), at = add(frame.at, right(frame.direction), lane.offset);
            if (!shape.covers(point(at)) || shape.getBoundary().distance(point(at)) < 1.0) continue;
            const direction = frame.direction.map(v => v * lane.direction);
            if (lane.type === 'turn' || profile.kind === 'oneway') {
              const turn = lane.type === 'turn' ? (lane.permittedTurns[0] === 'left' ? -1 : 1) : 0;
              const arrow = [add(at, direction, -1.1), add(at, direction, turn ? 0.45 : 1.1)];
              const facing = turn ? right(direction).map(v => v * turn) : direction;
              const endPoint = turn ? add(arrow.at(-1), facing, 0.75) : arrow.at(-1);
              const head = [add(add(endPoint, facing, -0.42), right(facing), -0.28),
                endPoint, add(add(endPoint, facing, -0.42), right(facing), 0.28)];
              const target = lane.type === 'turn' ? turns : oneWayArrows;
              target.push(turn ? [...arrow, endPoint] : arrow, head);
            }
            if (references.length < 120 && s > start + 5 && shape.covers(rectangle(at, direction, 4.6, 1.8)) &&
                references.every(ref => distance(ref.at, at) > 38)) {
              references.push({ at, bearing: Math.atan2(direction[1], direction[0]) });
            }
          }
        }
      }
    }
  }
  const median = cleanArea(union(medians));
  const byKind = Object.fromEntries(Object.entries(plan.byKind).map(([kind, profiles]) =>
    [kind, write(cleanArea(union(profiles.map(profile => profile.pavement))))]));
  const multiLine = coordinates => ({ type: 'MultiLineString', coordinates });
  return {
    median, planting, parkingGround: cleanArea(union(parkingAreas)),
    displayed: {
      pavement: write(cleanArea(pavement)), interior: write(cleanArea(pavement.buffer(-0.325))),
      overWater: write(cleanArea(intersection(pavement, water))), byKind,
      markings: { center: multiLine(center), separators: multiLine(separators), oneWayArrows: multiLine(oneWayArrows), turns: multiLine(turns) },
      oneWayRoutes: (plan.byKind.oneway ?? []).map(profile => write(profile.shape)),
      lanes, stalls, references,
      configurations: plan.profiles.map(({ id, kind, width, left, right, shape, lanes, pockets, radialConfiguration }) =>
        ({ id, kind, width, left, right, centerline: write(shape), lanes, pockets, ...(radialConfiguration && { radialConfiguration }) })),
    },
  };
}
