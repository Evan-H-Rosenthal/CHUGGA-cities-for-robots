import { cleanArea, intersection, line, point, polygon, polygons, subtract, union, write, xy } from '../geometry/geometry.js';
import { parkFrame } from './large-park-planner.js';

export const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export const add=(a,v,n)=>a.map((x,i)=>x+v[i]*n);
export const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
export const center=shape=>xy(shape.getInteriorPoint().getCoordinate());
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];

const programRoles={
  recreational:['recreational','meadow','woodland','waterfront','commercial','civic'],
  cultural:['civic','meadow','woodland','waterfront','commercial','recreational'],
  gathering:['commercial','meadow','woodland','waterfront','recreational','civic'],
  landscape:['meadow','woodland','waterfront','civic','commercial','recreational'],
  balanced:['meadow','recreational','woodland','commercial','waterfront','civic'],
};

function extent(shape,axis){const values=shape.getCoordinates().map(p=>dot(xy(p),axis));return [Math.min(...values),Math.max(...values)];}

// A gently bowed split creates shared landscape edges. Both children are
// derived from the same cutter, so the partition has neither gaps nor overlap.
function splitRoom(shape,random) {
  const frame=parkFrame(shape),axes=[frame.u,frame.v].sort((a,b)=>{
    const x=extent(shape,a),y=extent(shape,b);return (y[1]-y[0])-(x[1]-x[0]);
  });
  for(const u of axes){
    const v=[-u[1],u[0]],a=extent(shape,u),b=extent(shape,v),span=a[1]-a[0],cross=b[1]-b[0];
    if(span<25||cross<10)continue;
    for(const fraction of [0.46+random()*0.08,0.5,0.38,0.62]){
      const at=(x,y)=>add(add([0,0],u,x),v,y),station=a[0]+span*fraction;
      const bend=(random()<0.5?-1:1)*Math.min(7,cross*0.1,span*0.10);
      const edge=Array.from({length:17},(_,i)=>{const t=i/16;return at(station+bend*Math.sin(Math.PI*t),b[0]-3+(cross+6)*t);});
      const cutter=polygon([at(a[0]-3,b[0]-3),...edge,at(a[0]-3,b[1]+3)]);
      const left=polygons(cleanArea(intersection(shape,cutter))),right=polygons(cleanArea(subtract(shape,cutter)));
      if(left.length!==1||right.length!==1||left[0].getArea()<shape.getArea()*0.22||right[0].getArea()<shape.getArea()*0.22)continue;
      if(left[0].buffer(-3).isEmpty()||right[0].buffer(-3).isEmpty())continue;
      return [left[0],right[0]];
    }
  }
  return null;
}

export function partitionLandscapeRooms(shape,program,gates,random){
  const area=shape.getArea(),target=area<1800?1:area<5000?2:area<10000?3:area<18000?4:area<30000?5:area<48000?6:7;
  const cells=[shape],unsplittable=new Set();
  while(cells.length<target){
    const next=[...cells].filter(cell=>!unsplittable.has(cell)&&cell.getArea()>1500).sort((a,b)=>b.getArea()-a.getArea())[0];
    if(!next)break;
    const split=splitRoom(next,random);
    if(!split){unsplittable.add(next);continue;}
    cells.splice(cells.indexOf(next),1,...split);
  }
  const rooms=cells.map((cell,index)=>({id:'room-'+(index+1),shape:cell,area:cell.getArea(),center:center(cell),frame:parkFrame(cell)}));
  const available=new Set(rooms);
  const roles=programRoles[program]??programRoles.balanced;
  const gateDistance=room=>Math.min(60,...gates.map(g=>distance(room.center,g.inside)));
  const suitability=(room,role)=>{
    const width=2*room.shape.getBoundary().distance(point(room.center)),interior=shape.getBoundary().distance(point(room.center));
    if(role==='meadow')return room.area*0.001+width*0.15+interior*0.1;
    if(role==='woodland')return gateDistance(room)*0.25+width*0.1;
    if(role==='commercial')return -gateDistance(room)*0.4+Math.min(3,room.area/1000);
    if(role==='recreational')return width*0.3+room.area*0.0006-gateDistance(room)*0.05;
    if(role==='waterfront')return width*0.3+room.area*0.0004;
    return -distance(room.center,center(shape))*0.13+Math.min(5,room.area/800);
  };
  for(const role of roles){if(!available.size)break;
    const ranked=[...available].sort((a,b)=>suitability(b,role)-suitability(a,role));
    const room=ranked[0];room.role=role;available.delete(room);
  }
  for(const room of available)room.role=room.area>2500?'meadow':'woodland';
  for(const room of rooms){
    const depth=Math.min(10,Math.max(4,Math.sqrt(room.area)*0.13));
    room.core=['meadow','woodland'].includes(room.role)?cleanArea(room.shape.buffer(-depth).buffer(-1.2).buffer(1.2)):polygon([]);
    room.neighbors=rooms.filter(other=>other!==room&&room.shape.getBoundary().isWithinDistance(other.shape.getBoundary(),0.03)).map(other=>other.id);
  }
  return rooms;
}

export function chooseRoomAnchor(room,domain,park){
  const usable=cleanArea(intersection(room.shape,domain));
  if(usable.isEmpty())return null;
  const candidates=polygons(usable.buffer(-0.35)).map(center);
  const env=usable.getEnvelopeInternal(),step=Math.max(3,Math.sqrt(room.area/180));
  for(let x=env.getMinX()+step/2;x<env.getMaxX();x+=step)for(let y=env.getMinY()+step/2;y<env.getMaxY();y+=step){const at=[x,y];if(usable.covers(point(at)))candidates.push(at);}
  const score=at=>Math.min(room.shape.getBoundary().distance(point(at)),10)*0.35+Math.min(park.getBoundary().distance(point(at)),30)*0.65-distance(at,room.center)*0.12;
  return candidates.sort((a,b)=>score(b)-score(a))[0]??center(usable);
}

export function describeLandscapeRooms(rooms,landscapeGround){
  return rooms.map(room=>({id:room.id,role:room.role,area:room.area,geometry:write(room.shape),center:room.center,anchor:room.anchor??null,
    neighbors:room.neighbors,protectedCore:write(room.core),landscapeGeometry:write(intersection(room.shape,landscapeGround))}));
}
