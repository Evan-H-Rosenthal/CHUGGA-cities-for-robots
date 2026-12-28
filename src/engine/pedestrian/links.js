import { canonicalizeJunctions, attachApproachLengths, measureRoad } from '../roads/road-topology.js';
import { metricRoadWidths } from '../../city/mapgenerator-profiles.js';
import {
  areaTolerance, cleanArea, cleanPoints, containsPoint, intersection, line, lines, localPolygons, nearPoint, point, polygon,
  polygonal, polygons, seam,
  segmentIntersection, spatialIndex, subtract, union, xy, write, readGeometry,
} from '../geometry/geometry.js';

const advance = (p, direction, length) => [p[0] + direction[0] * length, p[1] + direction[1] * length];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const along = (p, origin, direction) => (p[0] - origin[0]) * direction[0] + (p[1] - origin[1]) * direction[1];

export const parkPathWidth = 3;

export function parkNetwork(minor, reserve, pedestrian, bounds, width = parkPathWidth) {
  const parkParts = polygons(reserve);
  const findParks = spatialIndex(parkParts);
  const centerlines = lines(union(minor.flatMap(shape => findParks(shape)
    .flatMap(park => lines(intersection(shape, park))))))
    .filter(shape => shape.getLength() > 0.15);
  const smallPark = width < parkPathWidth;
  const sidewalkParts = polygons(pedestrian);
  const findSidewalk = spatialIndex(sidewalkParts);
  const entrances = [];
  const spurs = [];
  for (const path of centerlines) {
    const ends = [path.getStartPoint(), path.getEndPoint()];
    for (const [i, end] of ends.entries()) {
      const park = findParks(end, seam).find(region => region.distance(end) <= seam);
      if (!park || park.getBoundary().distance(end) > (smallPark ? seam : width)) continue;
      const from = xy(end.getCoordinate());
      let landingRay;
      if (smallPark) {
        const adjacent = xy(path.getCoordinateN(i === 0 ? 1 : path.getNumPoints() - 2));
        const length = distance(from, adjacent);
        if (length <= 1e-6) continue;
        const outward = from.map((value, axis) => (value - adjacent[axis]) / length);
        landingRay = line([from, advance(from, outward, 9)]);
      }
      const nearest = findSidewalk(end, 8).map(sidewalk => ({ sidewalk, distance: sidewalk.distance(end) }))
        .filter(item => item.distance <= 8).sort((a, b) => a.distance - b.distance);
      for (const { sidewalk } of nearest) {
        const [, threshold] = nearPoint(end, sidewalk);
        if (entrances.some(entry => distance(entry.threshold, threshold) < width)) break;
        const usable = sidewalk.buffer(-0.85);
        if (usable.isEmpty()) continue;
        // Carry the small-park entrance tangent across the fence to avoid a kink at the gate.
        const landing = landingRay ? intersection(landingRay, usable) : usable;
        if (landingRay && landing.getLength() <= seam) continue;
        const [, to] = nearPoint(landingRay ? end : point(threshold), landing);
        if (distance(to, from) > 9) continue;
        const centerline = line([from, to]);
        const spur = centerline.buffer(smallPark ? width / 2 + 0.2 : width / 2);
        const surfaces = intersection(union([park, sidewalk]).buffer(seam), bounds);
        if (subtract(centerline, surfaces).getLength() > seam ||
            intersection(spur, park).getArea() < width / 3) continue;
        spurs.push(spur);
        // Both probes are on their respective surfaces, away from the transition when possible.
        const pathProbe = xy(path.getLength() > 2
          ? path.intersection(end.buffer(2)).getInteriorPoint().getCoordinate()
          : path.getInteriorPoint().getCoordinate());
        entrances.push({ kind: 'direct', threshold, centerline: [from, to], pathProbe, sidewalkProbe: to,
          transition: polygonal(intersection(spur, surfaces)) });
        break;
      }
    }
  }
  const mouths = smallPark ? centerlines.flatMap(shape =>
    [shape.getStartPoint(), shape.getEndPoint()].filter(end =>
      findParks(end, seam).some(park => park.getBoundary().distance(end) <= seam))
      .map(end => end.buffer(width / 2 + 0.3))) : [];
  const buffers = centerlines.map(shape => shape.buffer(width / 2)).concat(spurs, mouths);
  const findBuffers = spatialIndex(buffers);
  const paths = cleanArea(union(parkParts.map(park => polygonal(intersection(park, union(findBuffers(park)))))));
  return { centerlines, entrances, paths };
}

export function intersectionLegs(roads, paved, joinTolerance, refinement=false) {
  const segments = [];
  let route = 0;
  for (const [kind, points] of Object.entries(roads).flatMap(([kind, routes]) => routes.map(points => [kind, points]))) {
    const coords = cleanPoints(points);
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1], b = coords[i];
      const length = distance(a, b);
      if (length < 0.01) continue;
      segments.push({ index: segments.length, route, step: i, kind, a, b, shape: line([a, b]),
        terminals: [...(i === 1 ? [a] : []), ...(i === coords.length - 1 ? [b] : [])],
        direction: [(b[0] - a[0]) / length, (b[1] - a[1]) / length] });
    }
    route++;
  }
  const find = spatialIndex(segments, item => item.shape);
  if (paved.isEmpty()) return [];
  const onRoad = containsPoint(paved);
  const byCell = new Map();
  const junctions = [];
  for (const leg of segments) {
    for (const other of find(leg.shape, joinTolerance)) {
      if (other.index <= leg.index || (other.route === leg.route && Math.abs(other.step - leg.step) <= 1)) continue;
      const [ux, uy] = leg.direction;
      const [vx, vy] = other.direction;
      const parallel=Math.abs(ux*vy-uy*vx)<(refinement ? .08 : .4);
      const touch=refinement&&parallel&&leg.route!==other.route?leg.terminals.find(a=>other.terminals.some(b=>distance(a,b)<.1)):null;
      if(parallel&&!touch)continue;
      let at=touch??segmentIntersection(leg,other);
      let ends = [[leg, leg.a], [leg, leg.b], [other, other.a], [other, other.b]];
      if (!at && joinTolerance && leg.route !== other.route) {
        // Treat a terminal already in the receiving road's pavement as a T-junction.
        for (const [stem, through] of [[leg, other], [other, leg]]) {
          for (const end of stem.terminals) {
            const terminal = point(end);
            if (!through.shape.isWithinDistance(terminal, joinTolerance) || !onRoad(terminal)) continue;
            [, at] = nearPoint(terminal, through.shape);
            ends = [[through, through.a], [through, through.b], [stem, stem.a === end ? stem.b : stem.a]];
            break;
          }
          if (at) break;
        }
      }
      if (!at) continue;
      const site = point(at);
      if (!onRoad(site)) continue;
      const cell = at.map(x => Math.floor(x / 1.25));
      let junction;
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          junction ??= byCell.get([cell[0] + i, cell[1] + j].join())
            ?.find(item => distance(item.at, at) < 1.25);
        }
      }
      if (!junction) {
        junction = { at, directions: [], approaches: [], axes: [], legs: [], ...(refinement&&{contacts:[]}) };
        const key = cell.join();
        if (!byCell.has(key)) byCell.set(key, []);
        byCell.get(key).push(junction);
        junctions.push(junction);
      }
      if(refinement)junction.contacts.push(...[leg,other].map(s=>({route:s.route,step:s.step,kind:s.kind,at})));
      for (const { direction } of [leg, other]) {
        if (junction.directions.every(d => Math.abs(d[0] * direction[0] + d[1] * direction[1]) < 0.985)) {
          junction.directions.push(direction);
        }
      }
      for (const { kind, direction, route } of [leg, other]) {
        if (!junction.axes.some(axis => axis.kind === kind &&
            Math.abs(axis.direction[0] * direction[0] + axis.direction[1] * direction[1]) > 0.985)) {
          junction.axes.push({ kind, direction, route });
        }
      }
      for (const [segment, endpoint] of ends) {
        const length = distance(at, endpoint);
        if (length <= 0.04) continue;
        const direction = [(endpoint[0] - at[0]) / length, (endpoint[1] - at[1]) / length];
        const index = junction.approaches.findIndex(d => d[0] * direction[0] + d[1] * direction[1] >= 0.985);
        if (index < 0) {
          junction.approaches.push(direction);
        }
        if (joinTolerance && (index < 0 || metricRoadWidths[segment.kind] > metricRoadWidths[junction.legs[index].kind])) {
          junction.legs[index < 0 ? junction.approaches.length - 1 : index] = {
            direction, kind: segment.kind, route: segment.route, step: segment.step,
            sign: endpoint === segment.b ? 1 : -1, at,
          };
        }
      }
    }
  }
  return refinement===true||refinement==="connections"?attachApproachLengths(canonicalizeJunctions(roads,junctions,refinement==="connections"?2:3),roads):junctions;
}

function linkedCrossing(center, direction, findRoad, findPedestrian, findPaths, bounds, maxSpan) {
  const normal = [-direction[1], direction[0]];
  const reach = maxSpan === 8 ? 10 : maxSpan + 2;
  const ray = line([advance(center, normal, -reach), advance(center, normal, reach)]);
  const road = findRoad(center).find(shape => shape.covers(point(center)));
  if (!road) return;
  const slice = lines(intersection(ray, road)).map(shape =>
    shape.getCoordinates().map(p => along(xy(p), center, normal)).sort((a, b) => a - b))
    .find(samples => samples[0] <= 0 && samples.at(-1) >= 0);
  if (!slice || slice[0] > -0.35 || slice.at(-1) < 0.35 || slice.at(-1) - slice[0] > maxSpan) return;

  const sides = [slice[0], slice.at(-1)];
  const curbs = sides.map(offset => advance(center, normal, offset));
  const probes = sides.map(offset => advance(center, normal, offset + Math.sign(offset) * 1.15));
  const landings = probes.map(probe => {
    const at = point(probe);
    const pedestrian = findPedestrian(at).find(shape => shape.covers(at));
    if (pedestrian) return { kind: 'pedestrian', shape: pedestrian };
    const path = findPaths(at).find(shape => shape.covers(at));
    if (path) return { kind: 'park-path', shape: path };
  });
  if (landings.some(landing => !landing) || landings.every(landing => landing.kind === 'park-path')) return;

  const widths = landings.some(landing => landing.kind === 'park-path') ? [1.35, 0.95, 0.8] : [1.35, 0.95];
  for (const halfWidth of widths) {
    const strip = polygon([
      advance(probes[0], direction, -halfWidth), advance(probes[1], direction, -halfWidth),
      advance(probes[1], direction, halfWidth), advance(probes[0], direction, halfWidth),
    ]);
    if (!bounds.getEnvelopeInternal().contains(strip.getEnvelopeInternal())) continue;
    const shape = polygonal(intersection(strip, road));
    const connectedArea = shape.getArea() + union(landings.map(landing => intersection(strip, landing.shape))).getArea();
    if (strip.getArea() - connectedArea > 0.035) continue;
    const crossingParts = polygons(shape);
    if (crossingParts.length !== 1 || shape.getArea() < 1) continue;
    const ends = landings.map((landing, i) => ({
      kind: landing.kind, curb: curbs[i], probe: probes[i],
      ramp: { point: curbs[i], towardCrossing: advance([0, 0], normal, i ? -1 : 1) },
    }));
    return { shape, strip, center, centerline: curbs, ends, width: halfWidth * 2 };
  }
}

// Combine overlapping pairs with a single short, direct connector. Parallel
// connectors and long detours can enclose traffic islands and stay independent.
export function compoundRoadJunctions(roads, junctions, widths) {
  const routes=Object.values(roads).flat().map(measureRoad);
  const radius=j=>Math.max(...j.legs.map(l=>widths?.[l.route]??metricRoadWidths[l.kind]))/2+2;
  const candidates=[];
  for (const [i,a] of junctions.entries()) for (let k=i+1;k<junctions.length;k++) {
    const b=junctions[k], gap=distance(a.at,b.at);
    if(gap>=radius(a)+radius(b)-1) continue;
    const connectors=a.legs.flatMap(from=>b.legs.filter(to=>to.route===from.route&&to.sign===-from.sign&&
      (to.station-from.station)*from.sign>0.1).map(to=>({from,to,length:Math.abs(to.station-from.station)})))
      .filter(c=>c.length<=gap*1.3+.5&&c.length<=Math.min(12,radius(a)+radius(b)-1));
    if(connectors.length!==1)continue;
    const {from,to,length}=connectors[0], route=routes[from.route];
    if(junctions.some(j=>j!==a&&j!==b&&j.legs.some(l=>l.route===from.route&&
      l.station>Math.min(from.station,to.station)+.1&&l.station<Math.max(from.station,to.station)-.1)))continue;
    const legs=[...a.legs.filter(l=>l!==from),...b.legs.filter(l=>l!==to)];
    if(legs.length<3||legs.some((l,n)=>legs.slice(n+1).some(other=>l.route===other.route&&l.sign===other.sign)))continue;
    const path=line(route.section(Math.min(from.station,to.station),Math.max(from.station,to.station)));
    const envelope=union([point(a.at).buffer(radius(a)),point(b.at).buffer(radius(b)),
      path.buffer((widths?.[from.route]??metricRoadWidths[from.kind])/2)]);
    // Close, nearly parallel external arms remain distinct if their lanes are
    // on separate roads. Suppress only the two ends of the internal connector.
    const axes=[...a.axes,...b.axes].filter(axis=>legs.some(l=>l.route===axis.route));
    candidates.push({i,k,length,junction:{at:a.at,legs,axes,directions:legs.map(l=>l.direction),
      approaches:legs.map(l=>l.direction),members:[{id:i+1,at:a.at},{id:k+1,at:b.at}],envelope:write(envelope),
      internalConnectors:[{route:from.route,start:Math.min(from.station,to.station),end:Math.max(from.station,to.station),geometry:write(path)}]}});
  }
  const used=new Set(), merged=new Map();
  for(const {i,k,junction} of candidates.sort((a,b)=>a.length-b.length||a.i-b.i||a.k-b.k)){
    if(used.has(i)||used.has(k))continue;
    used.add(i);used.add(k);merged.set(i,junction);
  }
  const result=attachApproachLengths(junctions.flatMap((j,i)=>merged.has(i)?[merged.get(i)]:used.has(i)?[]:[j]),roads);
  for(const j of result)if(j.envelope){
    const envelope=readGeometry(j.envelope);
    j.legs=j.legs.map(leg=>{
      const route=routes[leg.route];
      let offset=0;
      while(offset<=leg.available&&envelope.covers(point(route.frame(leg.station+leg.sign*offset).at)))offset+=.25;
      return {...leg,internalClearance:offset};
    });
  }
  return result;
}

export function roadCrossings(roads, pavement, pedestrian, paths, bounds, widthAt, isAvenue, crossesBlockedGround, routeWidths, refinement=false, preparedJunctions) {
  const maxSpan = routeWidths ? 38 : widthAt ? 28 : 8;
  const findRoad = localPolygons(pavement, widthAt ? maxSpan + 3 : undefined);
  const findPedestrian = spatialIndex(polygons(pedestrian));
  const findPaths = spatialIndex(polygons(paths));
  const junctions = preparedJunctions ?? intersectionLegs(roads, pavement, widthAt ? 0.75 : 0, refinement);
  const crossings = [];
  const placed = new Map();
  const cellSize = 14;
  const cellAt = center => center.map(value => Math.floor(value / cellSize));
  function conflicts(crossing) {
    const [x, y] = cellAt(crossing.center);
    for (let i = x - 1; i <= x + 1; i++) {
      for (let j = y - 1; j <= y + 1; j++) {
        if ((placed.get([i, j].join()) ?? []).some(existing => distance(existing.center, crossing.center) < 3.2 ||
            intersection(existing.shape, crossing.shape).getArea() > areaTolerance)) return true;
      }
    }
    return false;
  }
  function registerCrossing(crossing, junction, kind) {
    crossings.push({ ...crossing, junction, id: crossings.length + 1, ...(kind ? { kind } : {}) });
    const cell = cellAt(crossing.center).join();
    if (!placed.has(cell)) placed.set(cell, []);
    placed.get(cell).push(crossing);
  }
  let candidateLegs = 0;
  const avenueIntersection = ({ axes, approaches }) => isAvenue && approaches.length >= 3 &&
    axes.filter(axis => isAvenue(axis.kind)).some(axis => axes.some(other => isAvenue(other.kind) &&
      Math.abs(axis.direction[0] * other.direction[1] - axis.direction[1] * other.direction[0]) >= 0.4));
  const ordered = isAvenue ? [...junctions].sort((a, b) => Number(avenueIntersection(b)) - Number(avenueIntersection(a))) : junctions;
  for (const junction of ordered) {
    const { at, directions, approaches, axes } = junction;
    if (junction.envelope) {
      const envelope=readGeometry(junction.envelope);
      for (const leg of junction.legs) {
        candidateLegs++;
        for (let offset=leg.internalClearance+1.75;offset+1.5<=leg.available;offset+=.75) {
          const crossing=linkedCrossing(advance(leg.at,leg.direction,offset),leg.direction,findRoad,findPedestrian,findPaths,bounds,30);
          if (!crossing||intersection(envelope,crossing.shape).getArea()>.01||crossesBlockedGround?.(crossing.strip)||conflicts(crossing))continue;
          registerCrossing(crossing,at);
          break;
        }
      }
      continue;
    }
    const allArms = avenueIntersection(junction);
    const mainAxes = axes.filter(axis => axis.kind === 'main');
    if (isAvenue && approaches.length === 4 && mainAxes.length === 2 && (!refinement||junction.legs.every(leg=>leg.available>widthAt(at)/2+3))) {
      const bearings = approaches.map(([x, y]) => Math.atan2(y, x)).sort((a, b) => a - b);
      const diagonals = bearings.slice(0, 2).map((bearing, index) => {
        const angle = (bearing + bearings[index + 1]) / 2;
        return linkedCrossing(at, [Math.sin(angle), -Math.cos(angle)], findRoad, findPedestrian, findPaths, bounds, maxSpan);
      });
      if (diagonals.every(crossing => crossing && crossing.ends.every(end => end.kind === 'pedestrian')) &&
          distance(diagonals[0].ends[0].curb, diagonals[1].ends[0].curb) > 2) {
        const ends = diagonals.flatMap(crossing => crossing.ends)
          .sort((a, b) => Math.atan2(a.curb[1] - at[1], a.curb[0] - at[0]) -
            Math.atan2(b.curb[1] - at[1], b.curb[0] - at[0]));
        const core = polygon(ends.map(end => end.curb));
        const pavedCore = intersection(core, union(findRoad(at)));
        const shape = cleanArea(union([pavedCore, ...diagonals.map(crossing => crossing.shape)]));
        const strip = union([shape, ...diagonals.map(crossing => crossing.strip)]);
        const scramble = { shape, strip, center: at, ends };
        if (core.getArea() - pavedCore.getArea() <= 0.1 && polygons(shape).length === 1 &&
            !crossesBlockedGround?.(strip) && !conflicts(scramble)) {
          registerCrossing(scramble, at, 'scramble');
          continue;
        }
      }
    }
    if (isAvenue && approaches.length < 3) continue;
    for (const direction of directions) {
      const setbacks = widthAt ? axes.flatMap(axis => {
        const sine = Math.abs(axis.direction[0] * direction[1] - axis.direction[1] * direction[0]);
        const width = routeWidths?.[axis.route] ?? metricRoadWidths[axis.kind];
        return sine >= 0.4 && width ? [width / (2 * sine)] : [];
      }) : [];
      const start = Math.max(...(setbacks.length ? setbacks : [widthAt ? widthAt(at) / 2 : 0])) + 1.65;
      const offsets = widthAt ? (allArms ? [start, start + 0.75, start + 1.5, start + 2.25, start + 3, start + 4.5, start + 6] :
        [start, start + 1.5, start + 3]) : [4, 6, 8, 2.8, 0];
      const acrossAvenue = isAvenue && axes.some(axis => isAvenue(axis.kind) &&
        Math.abs(axis.direction[0] * direction[0] + axis.direction[1] * direction[1]) > 0.985);
      let avenueCrossing = false;
      for (const sign of [-1, 1]) {
        if (avenueCrossing) break;
        if (isAvenue && !approaches.some(approach => (approach[0] * direction[0] + approach[1] * direction[1]) * sign > 0.985)) continue;
        candidateLegs++;
        for (const offset of offsets) {
          if(refinement&&!junction.legs.some(leg=>(leg.direction[0]*direction[0]+leg.direction[1]*direction[1])*sign>.985&&leg.available>=offset+1.5))continue;
          const center = advance(at, direction, sign * offset);
          const crossing = linkedCrossing(center, direction, findRoad, findPedestrian, findPaths, bounds,
            routeWidths ? 30 : widthAt ? 21 : maxSpan);
          if (!crossing || crossesBlockedGround?.(crossing.strip) ||
              (offset === 0 && crossing.ends.every(end => end.kind === 'pedestrian'))) continue;
          if (conflicts(crossing)) {
            if (allArms) continue;
            break;
          }
          registerCrossing(crossing, at, acrossAvenue ? 'avenue' : undefined);
          avenueCrossing = acrossAvenue && !allArms;
          break;
        }
      }
    }
  }
  return { crossings, junctions: junctions.length, roadJunctions: junctions.filter(({ approaches }) => approaches.length >= 3), candidateLegs };
}
