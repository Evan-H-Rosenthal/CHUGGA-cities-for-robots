import { cleanArea, intersection, line, lines, nearPoint, point, polygons, subtract, union, xy } from '../geometry/geometry.js';
import { routeInside } from '../plazas/plaza-design.js';
import { add, distance, mix, center } from './landscape-rooms.js';

const unique=coords=>coords.filter((at,i)=>!i||distance(at,coords[i-1])>0.002);
const length=coords=>coords.slice(1).reduce((sum,at,i)=>sum+distance(at,coords[i]),0);

// A quadratic Bézier fillet joins the actual incoming and outgoing tangents.
// No noise or arbitrary lateral offset is applied to a direct alignment.
export function constrainedLandscapeSpline(points,domain){
  const coords=unique(points);if(coords.length<3)return coords;
  for(const fraction of [0.42,0.28,0.15,0.06]){
    const curve=[coords[0]];
    for(let i=1;i<coords.length-1;i++){
      const a=mix(coords[i],coords[i-1],fraction),b=mix(coords[i],coords[i+1],fraction);
      curve.push(a);
      const steps=Math.max(5,Math.ceil((distance(a,coords[i])+distance(b,coords[i]))/0.9));
      for(let k=1;k<=steps;k++){const t=k/steps;curve.push(mix(mix(a,coords[i],t),mix(coords[i],b,t),t));}
    }
    curve.push(coords.at(-1));
    const result=line(unique(curve));if(result.isSimple()&&domain.covers(result))return unique(curve);
  }
  return coords;
}

function routeSegment(domain,from,to){
  if(distance(from,to)<0.002)return [from,to];
  if(domain.covers(line([from,to])))return [from,to];
  return routeInside(domain,from,to);
}

export function landscapeRoute({from,to,domain,preferred=domain,guide=null}){
  if(distance(from,to)<0.03)return null;
  for(const [area,style] of [[preferred,'landscape'],[domain,'clearance-fallback']]){
    if(area.isEmpty()||!area.covers(point(from))||!area.covers(point(to)))continue;
    const guides=guide&&distance(from,guide)>1&&distance(to,guide)>1&&area.covers(point(guide))&&distance(from,guide)+distance(guide,to)<distance(from,to)*1.55+5?[guide,null]:[null];
    for(const waypoint of guides){
      const first=routeSegment(area,from,waypoint??to);if(!first)continue;
      const second=waypoint?routeSegment(area,waypoint,to):[];if(waypoint&&!second)continue;
      const points=unique([...first,...second]);if(points.length<2)continue;
      const curve=constrainedLandscapeSpline(points,area),centerline=line(curve);
      if(centerline.isSimple()&&area.covers(centerline))return {centerline,style:waypoint?'room-interface-spline':points.length>2?'obstacle-aware-spline':`${style}-direct`};
    }
  }
  return null;
}

export function roomInterfaceGuide(a,b,domain,park){
  const seam=intersection(a.shape.getBoundary(),b.shape.getBoundary());
  const available=lines(intersection(seam,domain)).sort((x,y)=>y.getLength()-x.getLength());
  if(!available.length)return null;
  const mid=mix(a.anchor,b.anchor,0.5),candidates=available.slice(0,3).flatMap(segment=>{
    const coords=segment.getCoordinates().map(xy);return [nearPoint(point(mid),segment)[1],...coords.filter((_,i)=>i%Math.max(1,Math.floor(coords.length/8))===0)];
  });
  // The crossing is supported by an allocated landscape interface and stays
  // away from the perimeter. A formal straight alignment can remain direct.
  const score=at=>Math.min(22,park.getBoundary().distance(point(at)))*0.7-distance(at,mid)*0.32;
  return candidates.sort((a,b)=>score(b)-score(a))[0]??null;
}

export function nearestNetwork(at,paths,domain,limit=12){
  return paths.filter(path=>path.robotAccessible).flatMap(path=>{
    const projected=nearPoint(point(at),path.centerline)[1];
    const ends=[xy(path.centerline.getStartPoint().getCoordinate()),xy(path.centerline.getEndPoint().getCoordinate())];
    return [projected,...ends].filter(p=>domain.covers(point(p))).map(p=>({at:p,id:path.id+'-join-'+p.map(v=>Math.round(v*1000)).join('-'),distance:distance(at,p)}));
  }).sort((a,b)=>a.distance-b.distance).filter((candidate,i,all)=>all.slice(0,i).every(other=>distance(candidate.at,other.at)>1)).slice(0,limit);
}

function loopRing(room,offset){
  const inside=polygons(cleanArea(room.shape.buffer(-offset).buffer(-1.8).buffer(1.8))).sort((a,b)=>b.getArea()-a.getArea())[0];
  if(!inside||inside.getArea()<150)return null;
  const ring=lines(inside.getBoundary())[0];return ring?line(ring.getCoordinates().map(xy)):null;
}

function sampleRing(ring,spacing=5){
  const coords=ring.getCoordinates().map(xy),result=[],total=length(coords);let station=0,next=0;
  for(let i=1;i<coords.length;i++){
    const span=distance(coords[i-1],coords[i]);
    while(next<=station+span&&next<total-0.001){result.push({at:mix(coords[i-1],coords[i],(next-station)/Math.max(span,0.001)),station:next});next+=spacing;}
    station+=span;
  }
  return result;
}

/** Fit a coherent loop and two links to the existing public backbone as one unit. */
export function landscapeLoop({room,pond,kind,width,paths,free,park,preferred,makePath}){
  const domain=free.buffer(-width/2-0.08);
  const offsets=pond?[width/2+1.2,width/2+1.8]:[Math.max(6,Math.min(12,Math.sqrt(room.area)*0.14)),Math.max(4,Math.sqrt(room.area)*0.08)];
  for(const offset of offsets){
    const boundary=pond?lines(pond.shape.buffer(offset).getBoundary())[0]:loopRing(room,offset);
    if(!boundary)continue;
    const ring=line(boundary.getCoordinates().map(xy)),loopLength=ring.getLength(),surface=ring.buffer(width/2);
    if(loopLength<30||!free.buffer(0.001).covers(surface)||(!pond&&!room.shape.buffer(0.01).covers(surface)))continue;
    const previous=union(paths.map(path=>path.surface));
    if(intersection(surface,previous).getArea()>surface.getArea()*0.5)continue;
    // A loop needs two access points separated along its circumference and
    // along the public network, so it is useful as a circuit or through-route.
    const samples=sampleRing(ring,Math.max(4,loopLength/32));
    const choices=samples.flatMap(sample=>nearestNetwork(sample.at,paths,domain,2).map(target=>({...sample,target})))
      .filter(choice=>choice.target.distance<=Math.max(24,Math.sqrt(room.area)*0.45)).sort((a,b)=>a.target.distance-b.target.distance);
    let first=null,second=null;
    function link(choice){
      if(choice.target.distance<0.003)return {...choice,route:null};
      const route=landscapeRoute({from:choice.at,to:choice.target.at,domain,preferred});
      return route&&route.centerline.getLength()<choice.target.distance*1.8+4?{...choice,route}:null;
    }
    for(const choice of choices.slice(0,15))if((first=link(choice)))break;
    if(!first)continue;
    for(const choice of choices.filter(candidate=>Math.min(Math.abs(candidate.station-first.station),loopLength-Math.abs(candidate.station-first.station))>=Math.min(24,loopLength*0.27)&&distance(candidate.target.at,first.target.at)>12).slice(0,20))if((second=link(choice)))break;
    if(!second)continue;
    const additions=[makePath(ring,kind,width,{role:pond?'shoreline-loop':room.role+'-loop',roomId:room.id})];
    for(const connection of [first,second])if(connection.route)additions.push(makePath(connection.route.centerline,kind,width,{role:'loop-access',roomId:room.id,routeStyle:connection.route.style}));
    paths.push(...additions);
    return {roomId:room.id,kind,role:pond?'shoreline':room.role,length:loopLength,pathIds:additions.map(p=>p.id),accessPoints:[first.target.at,second.target.at],interiorLength:subtract(ring,park.getBoundary().buffer(10)).getLength()};
  }
  return null;
}
