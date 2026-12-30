import {mounting} from '../roads/signal-dimensions.js';
import { planSignals } from '../roads/signal-plan.js';
import { seededRandom } from '../geometry/street-vectors.js';
import { angularBuffer, containsPoint, line, nearPoint, point, polygon, polygons, readGeometry, spatialIndex, union, write, xy } from '../geometry/geometry.js';

import { busLoopCandidates, routePosition, writeBusRoute } from './bus-shelters.js';

const passageWidth = 1.5;
export const streetFurnitureStyles = {
  bench: { length: 1.8, width: 0.55, spacing: 18 },
  tree: { length: 1, width: 1, spacing: 11 },
  streetlight: { length: 0.24, width: 0.24, spacing: 17, round: true },
  trafficLight: { length: mounting.diameter, width: mounting.diameter, spacing: 3, round: true },
  trashBin: { length: 0.52, width: 0.52, spacing: 16 },
  bikeRack: { length: 1.85, width: 0.75, spacing: 22 },
  hydrant: { length: 0.27, width: 0.27, spacing: 35, round: true },
};

const offset = (p, direction, distance) => p.map((value, axis) => value + direction[axis] * distance);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const along = (a, b, axis) => (a[0] - b[0]) * axis[0] + (a[1] - b[1]) * axis[1];
const direction = (a, b) => b.map((value, axis) => (value - a[axis]) / distance(a, b));

export function furnitureRectangle(center, tangent, normal, length, width) {
  const start = offset(center, tangent, -length / 2);
  const end = offset(center, tangent, length / 2);
  return polygon([
    offset(start, normal, -width / 2), offset(end, normal, -width / 2),
    offset(end, normal, width / 2), offset(start, normal, width / 2),
  ]);
}

export function placeStreetFurniture({ seed, sidewalks, signalSidewalks, signalCurbs, curbs, junctions, widthAt, crossings, buildings, entrances, bridges, parkingFrontage, busNetwork, busWalk, progress, signalNetwork, signalsOnly=false }) {
  const sidewalkParts = polygons(sidewalks);
  const findSidewalk = spatialIndex(sidewalkParts.map(shape => ({ shape, has: containsPoint(shape) })), item => item.shape);
  const findSignalGround = signalSidewalks
    ? spatialIndex(polygons(signalSidewalks).map(shape => ({ shape, has: containsPoint(shape) })), item => item.shape)
    : findSidewalk;
  const findCurbs = spatialIndex(curbs);
  const findParking = parkingFrontage && spatialIndex(polygons(parkingFrontage));
  const findSignalCurbs = signalCurbs ? spatialIndex(signalCurbs) : findCurbs;
  const findJunctions = spatialIndex(junctions.map(({ at }) => point(at)));
  const shops = buildings.filter(({ use }) => use === 'mixed-use' || use === 'office')
    .flatMap(({ doors }) => doors.map(({ threshold }) => point(threshold)));
  const findActivity = spatialIndex(shops);
  const keepouts = [
    ...buildings.flatMap(({ doors }) => doors.map(({ threshold, outward }) =>
      angularBuffer(line([threshold, offset(threshold, outward, 3.2)]), 0.85))),
    ...entrances.map(({ transition }) => transition.buffer(0.7)),
    ...bridges.map(({ shape }) => shape.buffer(0.6)),
  ];
  const findKeepout = spatialIndex(keepouts);
  const findCrossingKeepout = spatialIndex(crossings.map(({ strip }) => strip.buffer(1.1)));
  // A push-button pole can sit close to the side of the ramp while keeping its full landing clear.
  const findSignalKeepout = spatialIndex(widthAt
    ? crossings.flatMap(({ ends }) => ends.filter(e=>e?.curb&&e?.probe).map(({ curb, probe }) => line([curb, probe]).buffer(0.75)))
    : crossings.map(({ strip }) => strip.buffer(0.3)));
  const random = seededRandom(seed + ':street-furniture');
  const placed = [];
  const grid = new Map();
  const cellSize = 12;
  const cell = at => at.map(value => Math.floor(value / cellSize));
  const neighboring = (at, reach) => {
    const [x, y] = cell(at);
    const range = Math.ceil(reach / cellSize);
    const neighbors = [];
    for (let i = x - range; i <= x + range; i++) {
      for (let j = y - range; j <= y + range; j++) neighbors.push(...(grid.get(i + ',' + j) ?? []));
    }
    return neighbors;
  };

  function register(item) {
    item.id = placed.length + 1;
    placed.push(item);
    if (progress && placed.length % 100 === 0) progress(placed.slice(-100));
    const key = cell(item.center).join(',');
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(item);
  }

  // Install an entire stop as one unit, including its waiting area and a
  // continuous sidewalk passage behind it. Parking lanes cannot serve it.
  function planBusStops() {
    if (!busNetwork) return [];
    const findBusGround = spatialIndex(polygons(busWalk));
    const candidates = busLoopCandidates(busNetwork.profiles, busNetwork.bounds, seed);
    let selected;
    for (const route of candidates) {
      const count = Math.max(2, Math.round(route.length / 155));
      const spacing = route.length / count;
      const stops = [];
      const shifts = [0, ...Array.from({ length: Math.floor(Math.min(60, spacing * 0.38) / 4) }, (_, i) => [4 * (i + 1), -4 * (i + 1)]).flat()];
      for (let index = 0; index < count; index++) {
        const target = (index + 0.5) * spacing;
        for (const shift of shifts) {
          const position = routePosition(route, target + shift);
          if (!position) continue;
          const { edge, station, alongEdge } = position;
          const { profile, direction: sign } = edge;
          if (Math.min(alongEdge, edge.length - alongEdge) < 10) continue;
          if (profile.radialConfiguration === 'roundabout') continue;
          const outer = sign > 0 ? profile.right : -profile.left;
          const sections = profile.sections.filter(section => section.end >= station - 4 && section.start <= station + 4);
          if (sections.some(section => {
            const lane = sign > 0 ? section.lanes.at(-1) : section.lanes[0];
            return lane.type !== 'travel' || lane.direction !== sign;
          })) continue;
          const { at, direction: axis } = profile.frame(station);
          const tangent = axis.map(value => value * sign);
          const normal = [-tangent[1], tangent[0]];
          const curbAt = offset(at, normal, outer);
          const probe = point(curbAt);
          const curb = findCurbs(probe, 0.6).filter(edge => edge.isWithinDistance(probe, 0.6))
            .find(edge => {
              const heading = direction(xy(edge.getStartPoint().getCoordinate()), xy(edge.getEndPoint().getCoordinate()));
              return Math.abs(along(heading, [0, 0], tangent)) > 0.94;
            });
          if (!curb) continue;
          const anchor = nearPoint(curb, probe)[0];
          const center = offset(anchor, normal, 0.70);
          const length = 3.2, width = 1.05;
          const shape = furnitureRectangle(center, tangent, normal, length, width);
          const signCenter = offset(offset(anchor, tangent, 2.3), normal, 0.32);
          const signShape = point(signCenter).buffer(0.11);
          const waiting = furnitureRectangle(offset(center, tangent, 2.5), tangent, normal, 1.7, 1.05);
          const occupiedShape = union([shape, waiting, signShape]);
          const bypass = furnitureRectangle(offset(offset(center, tangent, 0.85), normal, width / 2 + 0.08 + passageWidth / 2),
            tangent, normal, 7.0, passageWidth);
          const ground = findBusGround(shape, 4).find(part => part.covers(occupiedShape) && part.covers(bypass));
          if (!ground || [...findKeepout(occupiedShape), ...findCrossingKeepout(occupiedShape)].some(area => area.intersects(occupiedShape))) continue;
          const routeStation = ((target + shift) % route.length + route.length) % route.length;
          if (stops.some(stop => {
            const gap = Math.abs(stop.routeStation - routeStation);
            return distance(stop.center, center) < 55 || Math.min(gap, route.length - gap) < spacing * 0.5;
          })) continue;
          stops.push({ center, shape, waiting, occupiedShape, bypass, signCenter, signShape, tangent, normal, anchor, station, edge,
            routeStation, length, width });
          break;
        }
      }
      if (stops.length < 2) continue;
      const stations = stops.map(stop => stop.routeStation).sort((a, b) => a - b);
      const largestGap = Math.max(...stations.slice(1).map((station, i) => station - stations[i]),
        route.length + stations[0] - stations.at(-1));
      const score = stops.length / count + Math.min(stops.length, 8) * 0.3 + route.score - largestGap / route.length;
      if (!selected || score > selected.score) selected = { route, stops, score };
      if (stops.length === count && count >= 4) break;
    }
    if (!selected) return [];
    const stops = selected.stops.sort((a, b) => a.routeStation - b.routeStation).map((stop, index) => {
      const { center, shape, waiting, bypass, signCenter, signShape, tangent, station, edge, routeStation, length, width } = stop;
      const bearingRadians = Math.atan2(tangent[1], tangent[0]);
      const stopId = index + 1;
      const metadata = { busRouteId: 1, busStopId: stopId, bearingRadians, bypass };
      const shelter = { ...metadata, kind: 'busShelter', center, length, width, shape, occupiedShape: union([shape, waiting]) };
      const sign = { ...metadata, kind: 'busStopSign', center: signCenter, length: 0.22, width: 0.22, shape: signShape };
      register(shelter);
      register(sign);
      return { id: stopId, shelterId: shelter.id, signId: sign.id, roadId: edge.profile.id, direction: edge.direction,
        station, routeStation, curb: stop.anchor, waitingArea: write(waiting) };
    });
    return [writeBusRoute(selected.route, stops)];
  }
  const busRoutes = planBusStops();

  function place(kind, curb, at, { junction, corner, acceptsCenter, crosswalk, infill = false, cluster = false, parkingTree = false, busStopId, setbackChoice, checkOnly=false, extra=[], reserved } = {}) {
    const { length, width, spacing, round } = streetFurnitureStyles[kind];
    const metricSignal = widthAt && kind === 'trafficLight';
    const sameKindSpacing = metricSignal && signalNetwork ? .52 : metricSignal ? 1.8 : widthAt && kind === 'bench' ? 12 :
      widthAt && kind === 'bikeRack' ? 14 :
        findParking && kind === 'tree' ? (parkingTree ? 7.5 : 9) : spacing;
    const tangent = direction(xy(curb.getStartPoint().getCoordinate()), xy(curb.getEndPoint().getCoordinate()));
    const nearby = [...neighboring(at, Math.max(spacing + (infill ? 4 : 1), 7)),...extra]
      .filter(item=>item!==reserved);
    const setbacks = infill ? (widthAt ? [2.1, 2.7, 3.3, 4.1, 5.1] : [2.1, 2.7, 3.3])
      : kind === 'trafficLight' ? (metricSignal ? [0.19, 0.3, 0.45, 0.65] : [0.21, 0.3, 0.45]) : [width / 2 + 0.18, width / 2 + 0.35];
    for (const sign of [1, -1]) {
      const normal = [-tangent[1] * sign, tangent[0] * sign];
      for (const setback of setbackChoice === undefined ? setbacks : [setbackChoice]) {
        const center = reserved?.center ?? offset(at, normal, setback);
        if (acceptsCenter && !acceptsCenter(center)) continue;
        const centerPoint = point(center);
        const findGround = kind === 'trafficLight' ? findSignalGround : findSidewalk;
        const ground = findGround(centerPoint).find(part => part.has(centerPoint));
        if (!ground) continue;
        if (kind==='streetlight' && signalNetwork && !reserved && !signalsOnly) {
          const candidates=nearby.filter(item=>item.reservation && distance(center,item.center)<=2.45 &&
            ground.shape.covers(line([center,item.center])) &&
            item.reservation.pedestrianHeads.every(h=>distance(h.at,item.center)>.3))
            .sort((a,b)=>distance(center,a.center)-distance(center,b.center)||a.id-b.id);
          for(const base of candidates) {
            const lamp=place(kind,curb,base.center,{reserved:base,checkOnly:true,setbackChoice:0,infill});
            if(!lamp)continue;
            const post=base.reservation;
            Object.assign(base,lamp,{
              shape:base.shape, width:base.width, length:base.length,
              bypass:union([base.bypass,lamp.bypass])
            });
            post.role='streetlight';
            post.hostKind='streetlight';
            post.minimumMountHeight=post.height;
            delete post.height;
            delete base.reservation;
            return true;
          }
        }
        if (nearby.some(item => {
          const separateFrontage = widthAt && (kind === 'bench' || kind === 'bikeRack' || findParking && kind === 'tree') && item.ground !== ground;
          return distance(center, item.center) < (item.kind === kind && !separateFrontage ? sameKindSpacing : infill && !cluster ? 5 : 2.4);
        })) continue;
        const shape = reserved?.shape ?? (round ? centerPoint.buffer(width / 2) : furnitureRectangle(center, tangent, normal, length, width));
        const findCrossings = kind === 'trafficLight' ? findSignalKeepout : findCrossingKeepout;
        if ([...findKeepout(shape), ...findCrossings(shape)].some(protectedArea => protectedArea.intersects(shape))) continue;
        // Keep a continuous strip behind the object, with space to return to the sidewalk at either end.
        const bypassWidth = reserved ? Math.max(passageWidth,signalNetwork.clearance??0) : metricSignal ? Math.max(1.25, signalNetwork?.clearance ?? 0) : passageWidth;
        const bypassAt = offset(center, normal, (reserved?.width ?? width) / 2 + 0.08 + bypassWidth / 2);
        const bypassLength = kind === 'trafficLight' ? 1.5 : length + 2;
        const bypass = furnitureRectangle(bypassAt, tangent, normal, bypassLength, bypassWidth);
        if (!ground.has(point(bypassAt)) || !ground.shape.covers(shape) || !ground.shape.covers(bypass)) continue;
        const curbLane = infill && furnitureRectangle(offset(center, normal, -width / 2 - 0.08 - passageWidth / 2),
          tangent, normal, length + 2, passageWidth);
        if (curbLane && !ground.shape.covers(curbLane)) continue;
        if (nearby.some(item => (item.occupiedShape ?? item.shape).intersects(shape) || (item.occupiedShape ?? item.shape).intersects(bypass) || item.bypass?.intersects(shape) ||
            (curbLane && (item.occupiedShape ?? item.shape).intersects(curbLane)) || (item.curbLane && item.curbLane.intersects(shape)))) continue;
        const item = {
          kind, center, bearingRadians: Math.atan2(tangent[1], tangent[0]),
          length, width, shape, bypass, curbLane, ground,
          ...(junction ? { junction, corner } : {}),
          ...(crosswalk ? { crosswalk } : {}),
          ...(infill ? { placement: 'wide-sidewalk' } : {}),
          ...(busStopId ? { busStopId, busRouteId: 1 } : {}),
          ...(kind === 'tree' ? { canopyDiameter: 3.4 + random() * 1.2 } : {}),
        };
        if (checkOnly) return item;
        register(item);
        return true;
      }
    }
    return false;
  }

  const crossingsByJunction = new Map();
  for (const crossing of crossings) {
    const key = crossing.junction.join(',');
    if (!crossingsByJunction.has(key)) crossingsByJunction.set(key, []);
    crossingsByJunction.get(key).push(crossing);
  }
  // A site is only registered after the whole arm or pedestrian mount fits.
  function sites(at, radius, detailed = false) {
    const origin = point(at);
    const options = [];
    for (const edge of findSignalCurbs(origin, radius)) {
      if (edge.getLength() < .08 || !edge.isWithinDistance(origin, radius)) continue;
      const start = xy(edge.getStartPoint().getCoordinate());
      const tangent = direction(start,xy(edge.getEndPoint().getCoordinate()));
      const anchor = nearPoint(origin,edge)[1];
      const along = distance(start,anchor);
      const span = Math.min(radius, edge.getLength());
      const pitch = detailed ? .25 : 1;
      for (let i=0; i<=Math.ceil(span/pitch)*2; i++) {
        const step = (i%2 ? -(i+1)/2 : i/2)*pitch;
        if (along+step<0 || along+step>edge.getLength()) continue;
        const site = offset(anchor,tangent,step);
        for (const side of [1,-1]) {
          for (const setback of detailed ? [.19,.30,.45,.65] : [.30]) {
            const center = offset(site,[-tangent[1],tangent[0]],side*setback);
            if (distance(center,at)<=radius) options.push({center,edge,site,setback});
          }
        }
      }
    }
    return options.sort((a,b)=>distance(a.center,at)-distance(b.center,at) ||
      a.center[0]-b.center[0] || a.center[1]-b.center[1]);
  }

  function install({center,edge,site,setback},junction,role) {
    if (!place('trafficLight',edge,site,{junction,setbackChoice:setback,acceptsCenter:p=>distance(center,p)<1e-6})) return;
    const item=placed.at(-1);
    item.signalRole=role;
    return item;
  }

  function probe({center,edge,site,setback},extra=[]) {
    return place('trafficLight',edge,site,{setbackChoice:setback,
      acceptsCenter:p=>distance(center,p)<1e-6,checkOnly:true,extra});
  }

  function visible(start,end) {
    const ray=line([start,end]);
    return !findKeepout(ray).some(shape=>shape.intersects(ray)) &&
      !neighboring(start,ray.getLength()+1).some(o=>(o.occupiedShape??o.shape).intersects(ray));
  }

  const strips=signalNetwork&&spatialIndex(crossings.map(c=>c.strip).filter(Boolean));
  function landing(t,center) {
    const base=point(center);
    if(strips(base,mounting.diameter/2).some(strip=>strip.isWithinDistance(base,mounting.diameter/2)))return false;
    return findSignalGround(base).some(part=>part.has(base)&&part.shape.covers(line([center,t.waiting])));
  }
  const planned=signalNetwork && planSignals(signalNetwork.traffic,crossings,{sites,install,probe,visible,landing,trace:signalNetwork.trace});
  const trafficSignals = planned ? planned.trafficSignals : junctions.flatMap(({ at: junction, approaches, envelope }, index) => {
    const center = point(junction);
    const compound = envelope && readGeometry(envelope);
    const search = widthAt ? Math.max(8, widthAt(junction) * Math.SQRT1_2 + 4) : 8;
    const group = crossingsByJunction.get(junction.join(',')) ?? [];
    const landings = group.flatMap(({ id, kind: crossingKind, ends }) => ends.flatMap(({ kind, curb, probe }, endIndex) =>
      (kind === 'pedestrian' || widthAt && kind === 'park-path') && distance(curb, junction) <= search + 1.5
        ? [{ id, crossingKind, endIndex, curb, probe }] : []));
    const minimumCurb = widthAt ? 0.08 : 0.5;
    const nearby = findSignalCurbs(center, search).filter(edge => edge.getLength() >= minimumCurb && edge.isWithinDistance(center, search))
      .map(edge => ({ edge, anchor: nearPoint(center, edge)[1] }))
      .sort((a, b) => distance(a.anchor, junction) - distance(b.anchor, junction));
    const bearings = approaches.map(([x, y]) => Math.atan2(y, x)).sort((a, b) => a - b);
    const turn = 2 * Math.PI;
    const poleIds = [];
    function placeAtCorner(corner, allowStraight = false) {
      const start = bearings[corner];
      const end = bearings[corner + 1] ?? bearings[0] + turn;
      const opening = end - start;
      // A straight curb across the stem of a T-junction has no corner.
      if (!allowStraight && opening >= Math.PI - 0.1) return false;
      const inCorner = ([x, y]) => {
        const bearing = Math.atan2(y - junction[1], x - junction[0]);
        return (bearing - start + turn) % turn < opening;
      };
      const tip = nearby.find(({ anchor }) => inCorner(anchor));
      const cornerLandings = landings.filter(landing => inCorner(landing.curb));
      cornerLandings.sort((a, b) => distance(a.curb, junction) - distance(b.curb, junction));
      const installed = cornerLandings.some(({ id, crossingKind, endIndex, curb, probe }) => {
        const curbPoint = point(curb);
        const outward = direction(curb, probe);
        return findSignalCurbs(curbPoint, 2.45).some(edge => {
          if (edge.getLength() < minimumCurb || !edge.isWithinDistance(curbPoint, 2.45)) return false;
          const tangent = direction(xy(edge.getStartPoint().getCoordinate()), xy(edge.getEndPoint().getCoordinate()));
          if (Math.abs(tangent[0] * outward[0] + tangent[1] * outward[1]) > (crossingKind === 'scramble' ? 0.9 : 0.5)) return false;
          const side = along(junction, curb, tangent) < 0 ? -1 : 1;
          const acceptsCenter = at => (!compound || !compound.covers(point(at))) && inCorner(at) && (crossingKind === 'scramble' || along(at, curb, tangent) * side > 0) &&
            distance(at, curb) <= 2.45 && distance(at, junction) <= search &&
            (!widthAt || crossingKind === 'scramble' || distance(at, junction) <= distance(curb, junction) + 0.25);
          const steps = widthAt ? [1, 1.25, 1.5, 1.85, 2.2, -1, -1.5, -2.2] : [0, 1.4, 1.65, 1.85, 2.1, 2.3];
          return steps.some(step => {
            const at = offset(curb, tangent, step * side);
            const [, anchor] = nearPoint(point(at), edge);
            return distance(at, anchor) <= 0.52 &&
              place('trafficLight', edge, anchor, { junction, corner, acceptsCenter, crosswalk: { id, endIndex } });
          });
        });
      });
      if (installed || compound || !tip || (!widthAt && cornerLandings.length)) return installed;
      const cornerRadius = widthAt ? 2.75 : 1.45;
      const steps = widthAt ? [0, -0.35, 0.35, -0.7, 0.7, -1.2, 1.2, -1.75, 1.75, -2.3, 2.3, -2.65, 2.65] : [0, -0.65, 0.65, -1.2, 1.2];
      const acceptsCenter = at => inCorner(at) && distance(at, tip.anchor) <= cornerRadius;
      return nearby.some(({ edge, anchor }) => {
        if (distance(anchor, tip.anchor) > (widthAt ? 2.5 : 0.9)) return false;
        const tangent = direction(xy(edge.getStartPoint().getCoordinate()), xy(edge.getEndPoint().getCoordinate()));
        return steps.some(step => {
          const at = offset(anchor, tangent, step);
          if (!edge.isWithinDistance(point(at), 0.02)) return false;
          const crossing = widthAt && cornerLandings.find(landing => distance(at, landing.curb) <= 2);
          return place('trafficLight', edge, at, { junction, corner, acceptsCenter,
            ...(crossing ? { crosswalk: { id: crossing.id, endIndex: crossing.endIndex } } : {}) });
        });
      });
    }
    for (const corner of bearings.keys()) {
      if (placeAtCorner(corner)) poleIds.push(placed.at(-1).id);
    }
    if (widthAt && !poleIds.length && bearings.length === 3) {
      const straight = bearings.findIndex((start, corner) => (bearings[corner + 1] ?? bearings[0] + turn) - start >= Math.PI - 0.1);
      if (straight >= 0 && placeAtCorner(straight, true)) poleIds.push(placed.at(-1).id);
    }
    return poleIds.length ? [{ id: index + 1, junction, poleIds }] : [];
  });

  function finalizeSupport(item) {
    if(!item.reservation)return;
    item.height=item.reservation.height;
    delete item.reservation;
  }
  if(signalsOnly&&planned)for(const item of placed)finalizeSupport(item);
  if(signalsOnly){
    if(planned)for(const post of planned.signalPlan.posts){
      post.furnitureId=post.poleId;
      post.hostKind=placed[post.poleId-1]?.kind??post.role;
    }
    return {items:placed,trafficSignals,busRoutes,...(planned&&{signalPlan:planned.signalPlan})};
  }
  // A shelter attracts a bin and a tree where the neighboring curb permits it.
  for (const route of busRoutes) for (const stop of route.stops) {
    const shelter = placed[stop.shelterId - 1];
    const tangent = [Math.cos(shelter.bearingRadians), Math.sin(shelter.bearingRadians)];
    const normal = [-tangent[1], tangent[0]];
    for (const [kind, shifts] of [['trashBin', [5, -4, 7, -6]], ['tree', [-6, 7, -9, 10]]]) {
      for (const shift of shifts) {
        const probe = point(offset(stop.curb, tangent, shift));
        const curb = findCurbs(probe, 0.75).find(edge => edge.isWithinDistance(probe, 0.75));
        if (!curb) continue;
        const at = nearPoint(curb, probe)[0];
        if (place(kind, curb, at, { cluster: true, busStopId: stop.id,
          acceptsCenter: center => along(center, at, normal) > 0 })) break;
      }
    }
  }

  const frontageSamples = new Set();
  const infillSamples = [];
  const frontage = [];
  function placeFrontage({ at, curb, nearCorner, nearActivity }) {
    if (random() < (widthAt ? 0.25 : 0.36)) return;
    const choices = nearCorner ? ['streetlight', 'trashBin', 'hydrant']
      : nearActivity ? ['tree', 'streetlight', 'bench', 'trashBin', 'bikeRack', 'hydrant']
        : ['tree', 'tree', 'streetlight', 'bench', 'trashBin', 'hydrant'];
    if (widthAt && !nearCorner) choices.push('bench', nearActivity ? 'bikeRack' : 'bench');
    const first = Math.floor(random() * choices.length);
    for (let attempt = 0; attempt < choices.length; attempt++) {
      if (place(choices[(first + attempt) % choices.length], curb, at)) break;
    }
  }
  for (const curb of curbs) {
    const length = curb.getLength();
    if (length < 1) continue;
    const a = xy(curb.getStartPoint().getCoordinate());
    const tangent = direction(a, xy(curb.getEndPoint().getCoordinate()));
    const count = Math.max(1, Math.ceil(length / (widthAt ? 6 : 8)));
    for (let i = 0; i < count; i++) {
      const at = offset(a, tangent, (i + 0.25 + random() * 0.5) * length / count);
      const key = at.map(value => Math.floor(value / (widthAt ? 4 : 5))).join(',');
      if (frontageSamples.has(key)) continue;
      frontageSamples.add(key);
      const probe = point(at);
      const nearCorner = findJunctions(probe, 5).some(junction => junction.isWithinDistance(probe, 5));
      const nearActivity = findActivity(probe, 18).some(entrance => entrance.isWithinDistance(probe, 18));
      if (!nearCorner) infillSamples.push({ at, curb, nearActivity });
      const sample = { at, curb, nearCorner, nearActivity };
      if (widthAt) frontage.push(sample);
      else placeFrontage(sample);
    }
  }
  // Give curbside planting priority beside actual parking lanes, before benches and bins
  // occupy the available frontage. Every tree still has to pass the through-route checks.
  if (findParking) {
    for (const { at, curb } of infillSamples) {
      const probe = point(at);
      if (findParking(probe, 0.85).some(lane => lane.isWithinDistance(probe, 0.85))) {
        place('tree', curb, at, { parkingTree: true });
      }
    }
  }
  const clusterAnchors = [];
  if (widthAt) {
    for (const { at, curb, nearActivity } of infillSamples) {
      if (random() < 0.35 || clusterAnchors.some(anchor => distance(anchor, at) < 14)) continue;
      const tangent = direction(xy(curb.getStartPoint().getCoordinate()), xy(curb.getEndPoint().getCoordinate()));
      const normal = [-tangent[1], tangent[0]];
      const side = [1, -1].find(sign => {
        const p = point(offset(at, normal, 3.3 * sign));
        return findSidewalk(p).some(part => part.has(p));
      });
      if (!side) continue;
      const acceptsCenter = center => along(center, at, normal) * side > 0;
      const options = { infill: true, cluster: true, acceptsCenter };
      const initial = placed.length;
      const anchorKind = nearActivity && random() < 0.5 ? 'bikeRack' : 'bench';
      if (!place(anchorKind, curb, at, options)) {
        options.infill = false;
        if (!place(anchorKind, curb, at, options)) continue;
      }
      const companions = anchorKind === 'bikeRack' ? ['bench', 'trashBin'] : nearActivity ? ['bikeRack', 'trashBin'] : ['trashBin', 'tree'];
      for (const [i, kind] of companions.entries()) {
        for (const step of [3.2 + i * 1.4, -3.2 - i * 1.4, 5.5, -5.5]) {
          const site = offset(at, tangent, step);
          if (!curb.isWithinDistance(point(site), 0.02)) continue;
          if (place(kind, curb, site, options)) break;
        }
      }
      clusterAnchors.push(at);
      if (placed.length > initial + 1) {
        for (const item of placed.slice(initial)) item.clusterId = clusterAnchors.length;
      }
    }
  }
  if (findParking) {
    for (const { at, curb } of infillSamples) {
      if (random() < 0.65) place('tree', curb, at);
    }
  }
  frontage.forEach(placeFrontage);
  for (const { at, curb, nearActivity } of infillSamples) {
    const tangent = direction(xy(curb.getStartPoint().getCoordinate()), xy(curb.getEndPoint().getCoordinate()));
    const hasDepth = [-1, 1].some(sign => {
      const probe = point(offset(at, [-tangent[1], tangent[0]], (2.7 + passageWidth) * sign));
      return findSidewalk(probe).some(part => part.has(probe));
    });
    if (!hasDepth) continue;
    const types = nearActivity ? ['bench', 'bikeRack', 'tree', 'trashBin'] : ['tree', 'bench', 'trashBin'];
    const first = Math.floor(random() * types.length);
    for (let i = 0; i < types.length; i++) {
      if (place(types[(first + i) % types.length], curb, at, { infill: true })) break;
    }
  }
  if(planned)planned.signalPlan.coverage.supportsByRole=Object.fromEntries(
    [...new Set(planned.signalPlan.posts.map(post=>post.role))].map(role=>
      [role,planned.signalPlan.posts.filter(post=>post.role===role).length]));
  if(planned)for(const post of planned.signalPlan.posts){
    post.furnitureId=post.poleId;
    post.hostKind=placed[post.poleId-1]?.kind??post.role;
  }
  if(planned)for(const item of placed)finalizeSupport(item);
  return { items: placed, trafficSignals, busRoutes, ...(planned&&{signalPlan:planned.signalPlan}) };
}

export function writeFurniture(items) {
  return items.map(({ shape, bypass, curbLane, ground, reservation, occupiedShape, ...item }) => ({
    ...item, geometry: write(shape), ...(occupiedShape && { occupiedGeometry: write(occupiedShape) }),
  }));
}
