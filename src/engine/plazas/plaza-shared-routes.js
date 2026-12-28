import { cleanArea, intersection, line, lines, nearPoint, point, polygons, subtract, union, write, xy } from '../geometry/geometry.js';
import { poseOnRun } from './plaza-architecture.js';
import { routeInside } from './plaza-design.js';
import { add, distance, dot, roomSpines } from './plaza-rooms.js';

const pathLength = path => path.slice(1).reduce((sum, at, i) => sum + distance(at, path[i]), 0);
const routeWidth = 1.8;
const segments = paths => paths.flatMap(path => path.slice(1).flatMap((to, i) =>
  distance(path[i], to) > 0.01 ? [line([path[i], to])] : []));

// The coarse lattice may miss a narrow but valid gap, for example between
// bollards. A continuous ring walk is a deterministic fallback.
function boundaryConnection(clear,from,to){
  for(const ring of lines(clear.getBoundary())){
    const coords=ring.getCoordinates().map(xy);
    const a=nearPoint(point(from),ring)[1],b=nearPoint(point(to),ring)[1];
    if(!clear.covers(line([from,a]))||!clear.covers(line([to,b])))continue;
    const station=at=>coords.slice(1).findIndex((p,i)=>line([coords[i],p]).isWithinDistance(point(at),0.0001));
    const ai=station(a),bi=station(b);
    if(ai<0||bi<0)continue;
    const walk=(start,end,first,last)=>{
      const path=[first];
      for(let i=start;i!==end;i=(i+1)%(coords.length-1))path.push(coords[(i+1)%(coords.length-1)]);
      return [...path,last];
    };
    const choices=[[from,...walk(ai,bi,a,b),to],[from,...walk(bi,ai,b,a).reverse(),to]]
      .map(path=>path.filter((p,i)=>!i||distance(p,path[i-1])>0.001))
      .filter(path=>path.length>1&&clear.covers(line(path))).sort((a,b)=>pathLength(a)-pathLength(b));
    if(choices[0]){
      const path=choices[0],simplified=[path[0]];
      for(let i=0;i<path.length-1;){
        let next=path.length-1;
        while(next>i+1&&!clear.covers(line([path[i],path[next]])))next--;
        simplified.push(path[next]);i=next;
      }
      return simplified;
    }
  }
  return null;
}

function connection(clear, from, targets, frame) {
  const options = targets.map(segment => ({ at: nearPoint(point(from), segment)[1] }))
    .sort((a,b) => distance(from,a.at)-distance(from,b.at)).slice(0, 8);
  const candidates = [];
  for (const { at } of options) {
    if (distance(at, from) < 0.03) return [from, at];
    const delta = at.map((n,i) => n - from[i]);
    const bends = [add(from, frame.tangent, dot(delta, frame.tangent)), add(from, frame.inward, dot(delta, frame.inward))];
    for (const path of [...bends.map(bend => [from, bend, at]), [from, at]]) {
      const clean = path.filter((p,i) => !i || distance(p,path[i-1]) > 0.02);
      if (clean.length < 2 || !clear.covers(line(clean))) continue;
      const length = pathLength(clean), direct = distance(from, at);
      if (length > direct * 1.35 + 1) continue;
      // Prefer sharing the closest trunk, then an architectural turn over
      // diagonal fan paths if the extra walking distance is modest.
      const diagonal = clean.slice(1).reduce((sum, p, i) => {
        const d = p.map((n,j)=> n-clean[i][j]), length = Math.hypot(...d);
        return sum + length * (1-Math.max(Math.abs(dot(d,frame.tangent)),Math.abs(dot(d,frame.inward)))/Math.max(0.01,length));
      },0);
      candidates.push({ path: clean, cost: length + diagonal * 2.5 + (clean.length-2)*0.25 });
    }
  }
  if (candidates.length) return candidates.sort((a,b)=>a.cost-b.cost)[0].path;
  for (const { at } of options.slice(0,3)) {
    const path = routeInside(clear, from, at) ?? boundaryConnection(clear,from,at);
    if (path) return path;
  }
  return null;
}

/** Grow one shared network inside each existing walk component. All routes
 * are checked on the metric eroded domain; route failure reserves the
 * affected site rather than allowing furniture to consume uncertain access. */
export function sharedPlazaRoutes({ shape, rooms, design, architecture, clearance, anchors, alternative, amenityAccess = [] }) {
  // Reuse the same pedestrian-center components already proven by the
  // production validator after installing mandatory fixtures.
  const components = clearance[0].components.flatMap(component => anchors.length ?
    polygons(cleanArea(subtract(component, union(anchors.map(anchor => anchor.halo.buffer(0.75)))))) : [component]);
  const streetTrunks = architecture.runs.filter(run => run.role === 'street' && run.length > 2).map(run => {
    const steps = Math.ceil(run.length / 1.5);
    const coords = Array.from({length:steps+1},(_,i)=>{
      const pose = poseOnRun(run,run.length*i/steps);
      return add(pose.at,pose.inward,-1.05);
    });
    return line(coords);
  });
  const terminals = [
    ...design.circulation.portals.map(at => ({ at, kind:'portal' })),
    ...design.circulation.doorAnchors.map(at => ({ at, kind:'entrance' })),
    ...amenityAccess.map(at=>({at,kind:'amenity-approach'})),
  ];
  const paths = [], unlinked = [];
  const snapped = terminals.map(terminal => {
    const probe = point(terminal.at);
    let component = components.find(part => part.covers(probe));
    if (component) return { ...terminal, component, snapped: terminal.at };
    const choices = components.map(part => ({ part, distance: part.distance(probe) })).sort((a,b)=>a.distance-b.distance);
    if (choices[0]?.distance <= 0.35) {
      component = choices[0].part;
      return { ...terminal, component, snapped: nearPoint(probe, component)[1] };
    }
    unlinked.push(terminal);
    return null;
  }).filter(Boolean);
  for (const component of components) {
    const local = snapped.filter(terminal => terminal.component === component);
    if (!local.length) continue;
    const trunk = rooms.map(room => ({ room, path: roomSpines(room, component, alternative) })).filter(site => site.path);
    for (const street of streetTrunks) for (const part of lines(intersection(street, component))) {
      if (part.getLength() > 1) trunk.push({ room:rooms[0], path:part.getCoordinates().map(xy), street:true });
    }
    trunk.sort((a,b)=>(b.street?1:0)-(a.street?1:0)||pathLength(b.path)-pathLength(a.path));
    // Seed a spine where possible; in compact sites start with a direct
    // terminal-to-terminal connection or a small existing accessible segment.
    const network = [];
    if (trunk.length) network.push(trunk.shift().path);
    else if (local.length >= 2) {
      const path = routeInside(component, local[0].snapped, local[1].snapped) ?? boundaryConnection(component,local[0].snapped,local[1].snapped);
      if (path && pathLength(path) > 0.02) network.push(path);
    }
    if (!network.length) {
      if (local.length > 1) unlinked.push(...local.map(({at,kind})=>({at,kind})));
      continue;
    }
    for (const { room, path } of trunk) {
      const from = path[0], to = path.at(-1);
      const candidates = [connection(component, from, segments(network), room.frame), connection(component, to, segments(network), room.frame)]
        .filter(Boolean).sort((a,b)=>pathLength(a)-pathLength(b));
      if (candidates.length) network.push(candidates[0], path);
    }
    // Connect to the nearest existing edge, including earlier branches. Long
    // paths become a common route rather than reserving many individual fans.
    const pending = [...local];
    while (pending.length) {
      const targetSegments = segments(network);
      pending.sort((a,b)=>Math.min(...targetSegments.map(segment=>segment.distance(point(a.snapped)))) -
        Math.min(...targetSegments.map(segment=>segment.distance(point(b.snapped)))));
      const terminal = pending.shift();
      const frame = rooms.find(room=>room.shape.isWithinDistance(point(terminal.snapped),0.5))?.frame ?? rooms[0].frame;
      const path = connection(component, terminal.snapped, targetSegments, frame);
      if (path && pathLength(path)>0.02) network.push(path);
      if (!path) unlinked.push({at:terminal.at,kind:terminal.kind});
    }
    paths.push(...network.filter(path=>pathLength(path)>0.02));
  }
  const centerlines = paths.map(path => line(path));
  const fallback = cleanArea(intersection(shape, union(unlinked.map(terminal=>point(terminal.at).buffer(1.8)))));
  const corridors = cleanArea(intersection(shape, union([...centerlines.map(path=>path.buffer(routeWidth/2)),fallback])));
  return { corridors, paths, unlinked, fallback, width: routeWidth, length: union(centerlines).getLength(),
    terminals: terminals.map(({at,kind})=>({at,kind})) };
}

export function terminalAccess(clearance, terminals) {
  return clearance.map(layer=>terminals.map(({at})=>layer.components.some(component=>component.covers(point(at)))));
}
export function retainsTerminals(clearance, terminals, original) {
  return terminalAccess(clearance, terminals).every((layer,i)=>layer.every((access,j)=>!original[i][j] || access));
}
