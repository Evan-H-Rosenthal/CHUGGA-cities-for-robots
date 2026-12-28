import { seededRandom } from '../../src/engine/geometry/street-vectors.js';
import { polygon, point, readGeometry as read, write, cleanArea, union, intersection, subtract, polygons, lines, line, nearPoint, xy } from '../../src/engine/geometry/geometry.js';
import { routeInside } from '../../src/engine/plazas/plaza-design.js';

export const algorithms=['ProbableTrain','Cells','Green Spaces','PlaceMaker','ParkManager'];
export const NativeSettings={noiseSize:20,noiseAngle:90,rotation:0,spacing:20};
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
export function newSeed(){return String(crypto.getRandomValues(new Uint32Array(1))[0]);}
export function generateShape(vertices,seed){
  const random=seededRandom(String(seed)),blob=vertices==='',n=blob?128:Math.max(3,Math.floor(Number(vertices)));
  if(!Number.isSafeInteger(n)||n>100000)throw Error('Vertex count exceeds practical browser geometry capacity.');
  const rotation=random()*Math.PI*2,aspect=0.72+random()*0.45;
  const phases=[random()*6.28,random()*6.28,random()*6.28];
  const coords=Array.from({length:n},(_,i)=>{
    const a=i*Math.PI*2/n+rotation;
    const radius=65*(blob?1+0.09*Math.sin(a*3+phases[0])+0.05*Math.sin(a*5+phases[1])+0.025*Math.sin(a*7+phases[2]):0.86+random()*0.28);
    return [90+Math.cos(a)*radius,90+Math.sin(a)*radius*aspect];
  });
  return write(polygon(coords));
}

export function generateEntrances(boundary,count,seed){
  if(!Number.isInteger(count)||count<1||count>20)throw Error('Enter between 1 and 20 entrances.');
  const random=seededRandom(String(seed)),shape=read(boundary);
  const coords=shape.getExteriorRing().getCoordinates().map(xy);
  const lengths=coords.slice(1).map((p,i)=>distance(p,coords[i])),perimeter=lengths.reduce((a,b)=>a+b,0);
  const at=station=>{let i=0;while(i<lengths.length-1&&station>lengths[i])station-=lengths[i++];return mix(coords[i],coords[i+1],station/lengths[i]);};
  const spacing=perimeter/count,minDistance=Math.min(8,spacing*0.65);
  for(let attempt=0;attempt<100;attempt++){
    const offset=random()*perimeter;
    const entries=Array.from({length:count},(_,i)=>at((offset+(i+0.30*(random()-0.5))*spacing+perimeter)%perimeter));
    if(entries.every((p,i)=>entries.slice(0,i).every(q=>distance(p,q)>=minDistance)))return entries;
  }
  throw Error('Could not fit spaced entrances on this boundary. Generate a larger shape or fewer entrances.');
}
export function initialSite(){const boundary=generateShape('4','park-lab-initial');return {boundary,entrances:generateEntrances(boundary,4,'park-lab-entrances')};}

function bounds(shape){const e=shape.getEnvelopeInternal();return [e.getMinX(),e.getMinY(),e.getMaxX(),e.getMaxY()];}
function areaCoordinates(g){return polygons(g).map(p=>write(p).coordinates);}

// Poisson sampling, clipped Voronoi cells, inset, subdivision/neighbor
// smoothing, and paths in the space between quarters (Vasiljevs §4.4).
function poisson(domain,spacing,random,limit=250){
  const [x,y,X,Y]=bounds(domain),sites=[];
  for(let failed=0;failed<700&&sites.length<limit;){
    const at=[x+random()*(X-x),y+random()*(Y-y)];
    if(domain.covers(point(at))&&sites.every(p=>distance(p,at)>=spacing)){sites.push(at);failed=0;}else failed++;
  }
  return sites;
}
function halfplane(vertices,a,b){
  const mid=mix(a,b,0.5),normal=b.map((v,i)=>v-a[i]),value=p=>(p[0]-mid[0])*normal[0]+(p[1]-mid[1])*normal[1];
  const result=[];
  for(let i=0;i<vertices.length;i++){
    const u=vertices[i],v=vertices[(i+1)%vertices.length],f=value(u),g=value(v);
    if(f<=0)result.push(u);
    if((f<=0)!==(g<=0))result.push(mix(u,v,f/(f-g)));
  }
  return result;
}
function smoothCell(shape){
  let coords=shape.getExteriorRing().getCoordinates().map(xy).slice(0,-1);
  for(let pass=0;pass<3;pass++){
    coords=coords.flatMap((p,i)=>[p,mix(p,coords[(i+1)%coords.length],0.5)]);
    coords=coords.map((p,i)=>mix(p,mix(coords[(i+coords.length-1)%coords.length],coords[(i+1)%coords.length],0.5),0.55));
  }
  return polygon(coords);
}
export function cellsPlan(shape,random,entrances=[]){
  const [x,y,X,Y]=bounds(shape),margin=35;
  const sites=poisson(shape,24,random);
  const box=[[x-margin,y-margin],[X+margin,y-margin],[X+margin,Y+margin],[x-margin,Y+margin]];
  const quarters=[];
  for(const site of sites){
    let vertices=box;
    for(const other of sites)if(other!==site&&vertices.length>=3)vertices=halfplane(vertices,site,other);
    if(vertices.length<3)continue;
    for(const part of polygons(polygon(vertices).buffer(-1.55))){
      const cell=cleanArea(intersection(shape,smoothCell(part)));
      quarters.push(...polygons(cell).filter(p=>p.getArea()>3));
    }
  }
  const grass=cleanArea(union(quarters));
  let paths=cleanArea(subtract(shape,grass));
  // Boundary access is a separate adaptation of the cell grammar; the cell
  // topology and smoothed paths are generated first.
  const links=[];
  if(!paths.isEmpty())for(const gate of entrances){
    if(paths.distance(point(gate))<0.45)continue;
    const target=nearPoint(point(gate),paths)[1],connection=line([gate,target]);
    if(shape.buffer(0.002).covers(connection))links.push(connection.buffer(1.35));
  }
  paths=cleanArea(intersection(shape,union([paths,...links])));
  // The thesis scattering rule supports Poisson distributions in quarters.
  const features=[];
  for(const quarter of quarters){
    const interior=quarter.buffer(-2.1);if(interior.isEmpty())continue;
    for(const at of poisson(interior,7.0,random,Math.ceil(quarter.getArea()/80)))features.push({type:'tree',at,radius:2+random()*1.2});
  }
  return {paths,features:features.filter(f=>!paths.buffer(0.3).covers(point(f.at))),regions:polygons(subtract(shape,paths))};
}
export async function nativePlan(engine,shape,entrances,seed){
  const domain=cleanArea(shape.buffer(-1.5)),raw=await engine.generateParkStreamlines(String(seed),[areaCoordinates(domain)],bounds(shape),NativeSettings);
  const traces=raw[0].flatMap(coords=>coords.length>1?lines(intersection(line(coords),domain)):[]);
  for(const entrance of entrances){
    if(domain.isEmpty()||!traces.length)break;
    const inside=nearPoint(point(entrance),domain)[1];
    const ranked=traces.map(trace=>nearPoint(point(inside),trace)[1]).sort((a,b)=>distance(inside,a)-distance(inside,b));
    let route=null;for(const at of ranked.slice(0,5)){route=routeInside(domain.buffer(0.002),inside,at);if(route)break;}
    if(route)traces.push(line([entrance,...route]));
  }
  const paths=cleanArea(intersection(shape,union(traces.map(trace=>trace.buffer(1.5)))));
  return {paths,features:[],regions:polygons(subtract(shape,paths))};
}
export async function generatePark(engine,site,seed,algorithm){
  const shape=read(site.boundary),random=seededRandom(String(seed));
  let plan;
  if(algorithm==='ProbableTrain')plan=await nativePlan(engine,shape,site.entrances,seed);
  else if(algorithm==='Cells')plan=cellsPlan(shape,random,site.entrances);
  else throw Error(algorithm+' upstream engine is not installed.');
  const sidewalk=cleanArea(subtract(shape.buffer(2.3),shape));
  return {algorithm,seed:String(seed),boundary:site.boundary,entrances:site.entrances,sidewalk:write(sidewalk),paths:write(plan.paths),regions:plan.regions.map(write),features:plan.features};
}
