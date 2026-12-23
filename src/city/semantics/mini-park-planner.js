import SimplexNoise from 'simplex-noise';
import { seededRandom } from '../../streets/geometry.js';
import { cleanArea, empty, edges, intersection, line, lines, nearPoint, point, polygon, polygons, spatialIndex, subtract, union, write, xy } from './geometry.js';
import { routeInside } from './plaza-design.js';
import { furnitureRectangle } from './furniture.js';
import { plazaFurnitureFootprint, retainRoutes } from './plaza-furniture.js';
import { plantVegetation, canopyTargets } from './vegetation.js';
import { canopyFootprint } from './tree-model.js';
import { robotDefaults, validRobot } from './robot.js';
import { vendorVariants } from './plaza-activity-settings.js';

const width = 2.6;

const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const offset = (a,u,d) => a.map((v,i)=>v+u[i]*d);
const mix = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);
const direction = (a,b) => a.map((v,i)=>(b[i]-v)/Math.max(distance(a,b),1e-9));
const normal = u => [-u[1],u[0]];
const center = shape => xy(shape.getInteriorPoint().getCoordinate());
const area = (a,b) => cleanArea(intersection(a,b));
const rect = (at,u,l,w) => furnitureRectangle(at,u,normal(u),l,w);

function sample(shape, spacing, random, limit=100) {
  const box=shape.getEnvelopeInternal(), sites=[];
  for(let failures=0; failures<200 && sites.length<limit;) {
    const at=[box.getMinX()+random()*box.getWidth(),box.getMinY()+random()*box.getHeight()];
    if(shape.covers(point(at))&&sites.every(p=>distance(p,at)>=spacing)){sites.push(at);failures=0;}
    else failures++;
  }
  return sites;
}

function broadCenter(shape) {
  const box=shape.getEnvelopeInternal();
  let at=center(shape), best=shape.getBoundary().distance(point(at));
  for(let x=box.getMinX()+2;x<box.getMaxX();x+=3)for(let y=box.getMinY()+2;y<box.getMaxY();y+=3){
    const p=point([x,y]); if(!shape.covers(p))continue;
    const d=shape.getBoundary().distance(p); if(d>best){best=d;at=[x,y];}
  }
  return {at,radius:best};
}

function perimeter(shape) {
  const segments=edges(shape.getExteriorRing()); let length=0;
  return {segments:segments.map(edge=>{const item={edge,a:xy(edge.getStartPoint().getCoordinate()),b:xy(edge.getEndPoint().getCoordinate()),start:length,length:edge.getLength()};length+=item.length;return item;}),length:segments.reduce((s,e)=>s+e.getLength(),0)};
}

function gatesFor(site,publicGround,random,contacts=null,crossings=[]) {
  const {shape}=site, ring=perimeter(shape);
  const sidewalk=area(publicGround,shape.buffer(6));
  const clear=sidewalk.buffer(-0.72);
  if(clear.isEmpty())return [];
  const candidates=[];
  for(const s of ring.segments){
    const u=direction(s.a,s.b); let inward=normal(u);
    if(!shape.covers(point(offset(mix(s.a,s.b,.5),inward,.2))))inward=inward.map(v=>-v);
    const positions=contacts?contacts.filter(at=>s.edge.distance(point(at))<.1).map(at=>({at,t:distance(s.a,at)/s.length})):
      Array.from({length:Math.max(1,Math.floor(s.length/3))},(_,i)=>{const t=(i+.5)/Math.max(1,Math.floor(s.length/3));return {at:mix(s.a,s.b,t),t};});
    for(const {at,t} of positions){
      const inside=offset(at,inward,1.5), ray=line([at,offset(at,inward,-6)]);
      const landing=intersection(ray,clear);
      if(!shape.buffer(.01).covers(point(inside))||landing.isEmpty()||landing.getLength()<.1)continue;
      const to=nearPoint(point(at),landing)[1], trace=line([inside,at,to]);
      const domain=union([shape,sidewalk]).buffer(.015);
      if(!domain.covers(trace)||!domain.covers(trace.buffer(.68)))continue;
      const nearby=crossings.flatMap(c=>c.ends.map(e=>({id:c.id,at:e.probe}))).filter(c=>distance(c.at,to)<4)
        .sort((a,b)=>Number(site.pairedCrossings?.has(b.id))-Number(site.pairedCrossings?.has(a.id))||distance(a.at,to)-distance(b.at,to))[0];
      candidates.push({threshold:at,pathProbe:inside,sidewalkProbe:to,centerline:[at,to],inward,arc:s.start+t*s.length,
        transition:area(trace.buffer(width/2),domain),preferredCrossing:nearby?.at,priority:(nearby?(site.pairedCrossings?.has(nearby.id)?100:10):0)+random()});
    }
  }
  const selected=[], target=Math.min(site.large?10:4,Math.max(2,Math.floor(ring.length/(site.large?45:24))));
  candidates.sort((a,b)=>b.priority-a.priority);
  for(const separation of [Math.min(10,ring.length/4),Math.min(6,ring.length/5),3])for(const g of candidates){
    if(selected.length>=target)break;
    if(selected.every(other=>distance(g.threshold,other.threshold)>=separation&&Math.min(Math.abs(g.arc-other.arc),ring.length-Math.abs(g.arc-other.arc))>=separation))selected.push(g);
  }
  return selected.map((g,i)=>({...g,id:site.id+'-gate-'+(i+1),kind:'direct',miniParkId:site.id}));
}

function pathRoute(domain,a,b,random,organic) {
  const u=direction(a,b), n=normal(u), d=distance(a,b);
  const noise=new SimplexNoise(random);
  // A local line field combines the destination axis with a smoothly bent
  // grid direction. Integrate the signed dominant eigenvector along the axis.
  // Destination attraction and end taper enforce an exact connection.
  for(const rotation of [organic ? .85 : .22,.12,0]){
    const count=Math.max(6,Math.ceil(d/.8)), lateral=[0];
    for(let i=0;i<count;i++){
      const t=(i+.5)/count, p=offset(mix(a,b,t),n,lateral[i]);
      const angle=rotation*noise.noise2D(p[0]/12,p[1]/12);
      const fieldX=.45+.55*Math.cos(2*angle),fieldY=.55*Math.sin(2*angle);
      lateral.push(lateral[i]+d/count*Math.tan(Math.atan2(fieldY,fieldX)/2));
    }
    const coords=lateral.map((value,i)=>{
      const t=i/count;
      return offset(mix(a,b,t),n,(value-t*lateral.at(-1))*Math.sin(Math.PI*t));
    });
    const path=line(coords);
    if(domain.buffer(.015).covers(path))return path;
  }
  const route=routeInside(domain.buffer(.015),a,b);
  return route?.length>1?line(route):null;
}

// ParkManager-inspired hybrid roadmap: boundary approaches, interior
// samples, a minimum terminal-connecting tree, and optional coverage loops.
// This is a new planar implementation using CHUGGA's constrained router.
function neighborhoodPaths(core,gates,anchor,random) {
  if(core.isEmpty()||!gates.length)return [];
  const terminals=gates.map(g=>{const approach=offset(g.pathProbe,g.inward,1.3);return core.covers(point(approach))?approach:core.covers(point(g.pathProbe))?g.pathProbe:nearPoint(point(g.pathProbe),core)[1];});
  const nodes=[...terminals,anchor,...sample(core,9,random,6)], candidates=[];
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
    if(distance(nodes[i],nodes[j])<2)continue;
    const connection=pathRoute(core,nodes[i],nodes[j],random,false);
    if(connection)candidates.push({i,j,connection,cost:connection.getLength()+ (i>=terminals.length&&j>=terminals.length?3:0)});
  }
  candidates.sort((a,b)=>a.cost-b.cost);
  const groups=nodes.map((_,i)=>i), selected=[];
  for(const e of candidates){
    if(groups[e.i]===groups[e.j])continue;
    if(selected.some(p=>parallel(e.connection,p.connection)))continue;
    const old=groups[e.j],next=groups[e.i];groups.forEach((v,i)=>{if(v===old)groups[i]=next;});
    selected.push(e);
    if(terminals.every((_,i)=>groups[i]===groups[0])&&groups[terminals.length]===groups[0])break;
  }
  // Remove unused non-terminal branches, then add one scenic loop only if
  // it creates a meaningful island in the available lawn.
  let changed=true;
  while(changed){changed=false;for(let i=terminals.length+1;i<nodes.length;i++){
    const incident=selected.filter(e=>e.i===i||e.j===i);
    if(incident.length===1){selected.splice(selected.indexOf(incident[0]),1);changed=true;}
  }}
  if(core.getArea()>250&&random()<.65){
    const network=union(selected.map(e=>e.connection.buffer(width/2)));
    for(const e of candidates){
      if(selected.includes(e)||!selected.some(p=>p.i===e.i||p.j===e.i)||!selected.some(p=>p.i===e.j||p.j===e.j)||selected.some(p=>parallel(e.connection,p.connection)))continue;
      const joined=union([network,e.connection.buffer(width/2)]);
      if(polygons(joined).some(p=>Array.from({length:p.getNumInteriorRing()},(_,i)=>polygon(p.getInteriorRingN(i).getCoordinates().map(xy))).some(hole=>hole.getArea()>=20))){selected.push(e);break;}
    }
  }
  return [...selected.map(e=>e.connection),...gates.map((g,i)=>line([g.threshold,g.pathProbe,terminals[i]]))];
}
function parallel(a,b) {
  const segments=edges(b), near=[];
  for(const edge of edges(a)){
    const p=xy(edge.getStartPoint().getCoordinate()), q=xy(edge.getEndPoint().getCoordinate()),u=direction(p,q);
    if(segments.some(s=>{
      const v=direction(xy(s.getStartPoint().getCoordinate()),xy(s.getEndPoint().getCoordinate()));
      return Math.abs(u[0]*v[0]+u[1]*v[1])>.94&&s.distance(point(mix(p,q,.5)))<width+1;
    }))near.push(edge.getLength());
  }
  return near.reduce((s,v)=>s+v,0)>Math.max(6,a.getLength()*.5);
}

function halfplane(vertices,a,b) {
  const mid=mix(a,b,.5),v=direction(a,b), value=p=>(p[0]-mid[0])*v[0]+(p[1]-mid[1])*v[1];
  return vertices.flatMap((p,i)=>{const q=vertices[(i+1)%vertices.length],s=value(p),t=value(q);
    return [...(s<=0?[p]:[]),...((s<=0)!==(t<=0)?[mix(p,q,s/(s-t))]:[])];});
}
function smooth(shape) {
  let pts=shape.getExteriorRing().getCoordinates().map(xy).slice(0,-1);
  for(let i=0;i<2;i++)pts=pts.flatMap((p,j)=>[mix(p,pts[(j+1)%pts.length],.2),mix(p,pts[(j+1)%pts.length],.8)]);
  return polygon(pts);
}
function voronoi(shape,random,large=false) {
  const box=shape.getEnvelopeInternal(),m=20;
  const sites=sample(shape,Math.max(10,Math.sqrt(shape.getArea()/(large?18:5))),random,large?28:10);
  const cells=sites.flatMap((seed,i)=>{
    let vertices=[[box.getMinX()-m,box.getMinY()-m],[box.getMaxX()+m,box.getMinY()-m],[box.getMaxX()+m,box.getMaxY()+m],[box.getMinX()-m,box.getMaxY()+m]];
    for(const other of sites)if(other!==seed&&vertices.length>=3)vertices=halfplane(vertices,seed,other);
    if(vertices.length<3)return [];
    const base=polygon(vertices),original=area(base,shape);
    const contracted=area(shape,union(polygons(base.buffer(-1.5)).map(smooth)));
    return polygons(contracted).filter(c=>c.getArea()>12).map((island,j)=>({id:'cell-'+i+'-'+j,seed,original,island,use:'grass'}));
  });
  const shared=[];
  // The original clipped cell boundaries retain the Voronoi bisectors and their endpoints.
  for(let i=0;i<cells.length;i++)for(let j=i+1;j<cells.length;j++){
    if(cells[i].seed===cells[j].seed)continue;
    const a=cells[i].original.getBoundary(),b=cells[j].original.getBoundary();
    for(const e of edges(a))if(e.getLength()>.3&&b.distance(e.getStartPoint())<.02&&b.distance(e.getEndPoint())<.02&&b.distance(e.getInteriorPoint())<.02&&shape.getBoundary().distance(e.getInteriorPoint())>.05)shared.push(e);
  }
  const contacts=[],vertices=[];
  for(const e of shared)for(const at of [xy(e.getStartPoint().getCoordinate()),xy(e.getEndPoint().getCoordinate())]){
    if(shape.getBoundary().distance(point(at))<.05){if(contacts.every(p=>distance(p,at)>.1))contacts.push(at);}
    else if(vertices.every(p=>distance(p,at)>.1))vertices.push(at);
  }
  return {cells,shared,contacts,vertices:vertices.filter(at=>new Set(cells.filter(c=>c.original.getBoundary().distance(point(at))<.03).map(c=>c.seed)).size>=3)};
}

function buildLayout(site,sidewalk,random,crossings) {
  const {shape,style}=site, core=shape.buffer(-width/2), paths=[], surfaces=[], facilities=[], destinations=[];
  const layout={site,paths,surfaces,facilities,destinations,items:[],reservations:[],recesses:[],omissions:[]};
  const {at,radius}=site.anchor;
  let plaza=empty, woodland=style==='ProbableTrain Modified', cellData;
  if(style==='Cells')cellData=site.cellData;
  let gates=gatesFor(site,sidewalk,random,cellData?.contacts,crossings);
  if(cellData&&gates.length<2){
    layout.omissions.push('Insufficient original Voronoi boundary contacts; using neighborhood-style circulation within this Cells site');
    cellData=null; gates=gatesFor(site,sidewalk,random,null,crossings);
  }
  if(woodland){
    const r=Math.min(radius-3,site.large?19:Infinity,Math.sqrt(shape.getArea()*.15/Math.PI));
    if(r>=3.8){plaza=random()<.3?rect(at,[1,0],r*1.4,r*1.4):point(at).buffer(r);surfaces.push(plaza);}
  }
  if(cellData){
    surfaces.push(subtract(shape,union(cellData.cells.map(c=>c.island))));
    paths.push(...cellData.shared);
    layout.cellData=cellData;
  }else if(!woodland){
    paths.push(...neighborhoodPaths(core,gates,at,random));
  }else for(const gate of gates){
    const target=plaza.isEmpty()?at:nearPoint(point(gate.pathProbe),plaza.getBoundary())[1];
    if(core.isEmpty()){gate.unrouted=true;continue;}
    const inside=core.covers(point(gate.pathProbe))?gate.pathProbe:nearPoint(point(gate.pathProbe),core)[1];
    const route=pathRoute(core,inside,target,random,woodland);
    if(!route){layout.omissions.push('Gate could not be routed');gate.unrouted=true;continue;}
    // If a new approach follows an existing path, connect to it rather than adding a parallel branch.
    if(paths.some(p=>parallel(route,p))){
      const nearest=paths.map(p=>nearPoint(point(inside),p)[1]).sort((a,b)=>distance(inside,a)-distance(inside,b))[0];
      const branch=pathRoute(core,inside,nearest,random,false);
      if(branch&&branch.getLength()>2){paths.push(line([gate.threshold,gate.pathProbe,...branch.getCoordinates().map(xy)]));continue;}
      gate.unrouted=true;layout.omissions.push('Redundant parallel approach omitted');continue;
    }
    paths.push(line([gate.threshold,gate.pathProbe,...route.getCoordinates().map(xy)]));
  }
  gates=gates.filter(g=>!g.unrouted);
  layout.plaza=plaza;
  layout.fenceKeepout=site.large&&!cellData?shape.getBoundary().buffer(.24):empty;
  layout.pathSurface=area(shape,union([...surfaces,...paths.map(p=>p.buffer(width/2)),...gates.map(g=>g.transition)]));
  const clearParts=polygons(layout.pathSurface.buffer(-.7));
  const main=clearParts.sort((a,b)=>gates.filter(g=>b.covers(point(g.pathProbe))).length-gates.filter(g=>a.covers(point(g.pathProbe))).length)[0];
  layout.gates=gates.filter(g=>main?.buffer(.025).covers(point(g.pathProbe)));
  layout.clearApproaches=union(layout.gates.map(g=>line([g.threshold,g.pathProbe,offset(g.pathProbe,g.inward,2)]).buffer(1.1)));
  return layout;
}

function addFixture(layout, item, allowed, access=null, occupied=item.occupiedShape??item.shape) {
  if(!allowed.buffer(.002).covers(item.reservation??item.shape)||layout.clearApproaches.intersects(item.shape)||layout.fenceKeepout.intersects(occupied))return false;
  const reservation=item.reservation??item.shape.buffer(.2);
  if(layout.reservations.some(other=>other.intersects(reservation))||layout.facilities.some(f=>!f.restricted.isEmpty()&&f.restricted.intersects(reservation)))return false;
  const before=union([layout.pathSurface,...layout.recesses]);
  const earlier=union([...layout.items.map(i=>i.occupiedShape??i.shape),...layout.facilities.map(f=>f.restricted)]);
  const available=cleanArea(subtract(before,earlier));
  if(!retainRoutes(layout.site.clearanceRadii.map(radius=>({radius,components:polygons(available.buffer(-radius)).filter(p=>p.getArea()>.05)})),occupied))return false;
  const blocked=union([earlier,occupied]);
  const clear=polygons(subtract(before,blocked).buffer(-Math.max(...layout.site.clearanceRadii)));
  const anchors=[...layout.gates.map(g=>g.pathProbe),...layout.destinations.map(d=>d.at),...(access?[access]:[])];
  if(anchors.length&&!clear.some(p=>anchors.every(a=>p.buffer(.025).covers(point(a)))))return false;
  layout.reservations.push(reservation);
  const {service,...record}=item;
  layout.items.push({...record,occupiedShape:occupied,miniParkId:layout.site.id,operatingGeometry:write(reservation),...(service&&{serviceGeometry:write(service)})});
  if(access)layout.destinations.push({id:layout.site.id+'-destination-'+layout.destinations.length,kind:item.kind,at:access});
  return true;
}

function fixture(kind,at,u,random,variant) {
  return plazaFurnitureFootprint(kind,{at,tangent:u,inward:normal(u),role:'activity'},'public',random,undefined,variant);
}
function simpleFixture(kind,at,u,l,w,round=false){
  const shape=round?point(at).buffer(w/2):rect(at,u,l,w);
  return {kind,center:at,length:l,width:w,bearingRadians:Math.atan2(u[1],u[0]),shape,reservation:shape.buffer(.15)};
}
function positions(route,spacing) {
  const pts=route.getCoordinates().map(xy),result=[];
  let next=spacing/2,offsetMeters=0;
  for(let i=1;i<pts.length;i++){
    const d=distance(pts[i-1],pts[i]);while(next<offsetMeters+d){result.push({at:mix(pts[i-1],pts[i],(next-offsetMeters)/d),u:direction(pts[i-1],pts[i])});next+=spacing;}offsetMeters+=d;
  }
  return result;
}

function furnish(layout,random) {
  const {site,plaza}=layout, shape=site.shape;

  const occupied=()=>union(layout.items.map(i=>i.occupiedShape??i.shape));
  const addFacility=(kind,region,restricted,walkable,access,extra={})=>{
    if((!restricted.isEmpty()&&!region.covers(restricted))||layout.clearApproaches.intersects(restricted))return false;
    const path=union([layout.pathSurface,walkable]);
    const clear=polygons(subtract(path,union([restricted,...layout.facilities.map(f=>f.restricted),occupied()])).buffer(-Math.max(...layout.site.clearanceRadii)));
    if(!clear.some(p=>[...layout.gates.map(g=>g.pathProbe),...layout.destinations.map(d=>d.at),...(access?[access]:[])].every(a=>p.buffer(.025).covers(point(a)))))return false;
    layout.pathSurface=cleanArea(subtract(path,restricted));
    layout.facilities.push({id:site.id+'-'+kind,kind,shape:region,restricted,walkable,access,...extra});
    if(access)layout.destinations.push({id:site.id+'-'+kind+'-access',kind,at:access});
    return true;
  };
  if(site.style==='ParkManager'&&site.anchor.radius>7&&shape.getArea()>220&&random()<.35){
    const lawn=subtract(shape,layout.pathSurface.buffer(2));
    for(const region of polygons(lawn).sort((a,b)=>b.getArea()-a.getArea())){
      const anchor=broadCenter(region);
      if(anchor.radius<2.5)continue;
      const pond=point(anchor.at).buffer(Math.min(anchor.radius*.8,4.5));
      if(pond.distance(layout.pathSurface)>5)continue;
      if(addFacility('water',pond,pond,empty,null))break;
    }
  }
  // Cell programs are assigned before furniture. Each activity must fit a complete island.
  if(layout.cellData){
    const used=new Set();
    const ranked=[...layout.cellData.cells].sort((a,b)=>b.island.getArea()-a.island.getArea());
    for(const cell of ranked){
      const island=cell.island, {at,radius}=broadCenter(island);
      const edge=nearPoint(point(at),island.getBoundary())[1],u=direction(at,edge),t=normal(u);
      // The arrival point must be on the existing paved network, outside the island.
      const access=offset(edge,u,.85);
      if(radius>=5&&island.getArea()>130&&!used.has('restaurant')&&random()<.65){
        const length=Math.min(10,radius*1.22),depth=Math.min(6,radius*.83);
        const building=rect(offset(at,u,-depth*.3),t,length,depth), door=offset(at,u,depth*.2),pickup=offset(door,u,1.1);
        if(island.covers(building)&&addFacility('restaurant',island,building,subtract(island,building),pickup,{building:write(building),entrance:door,pickup})){cell.use='restaurant';used.add('restaurant');}
      }
      if(cell.use==='grass'&&radius>=4.2&&island.getArea()>85&&!used.has('playground')&&random()<.65){
        const play=cleanArea(island.buffer(-.4));
        if(addFacility('playground',island,play,empty,access)){cell.use='playground';used.add('playground');}
      }
      if(cell.use==='grass'&&radius>=4&&island.getArea()>65&&!used.has('foodCourt')&&random()<.7){
        if(addFacility('foodCourt',island,empty,island,access)){cell.use='foodCourt';used.add('foodCourt');}
      }
      if(cell.use==='grass'&&radius>=2.8&&random()<.2){
        const focal=point(island.covers(point(cell.seed))&&island.getBoundary().distance(point(cell.seed))>=2.2?cell.seed:at).buffer(Math.min(1.4,radius*.35));
        if(addFacility('decorative',island,focal,subtract(island,focal),access)){cell.use='decorative';layout.items.push({kind:'fountain',center:center(focal),length:focal.getEnvelopeInternal().getWidth(),width:focal.getEnvelopeInternal().getHeight(),shape:focal,miniParkId:site.id});}
      }
      if(cell.use==='grass'&&random()<.72)cell.use='trees';
    }
  }
  if(!plaza.isEmpty()){
    const at=site.anchor.at,r=plaza.getBoundary().distance(point(at));
    if(!addFixture(layout,fixture(random()<.65?'fountain':'sculpture',at,[1,0],random),plaza))addFixture(layout,simpleFixture('sculpture',at,[1,0],1.5,1.5,true),plaza);
    const square=plaza.getNumPoints()===5;
    const count=Math.max(4,Math.floor(2*Math.PI*(r-.9)/4.5));
    const seats=square?edges(plaza.getBoundary()).flatMap(edge=>positions(edge,4.5).map(({at:edgeAt,u})=>{
      const inward=direction(edgeAt,at);
      return {at:offset(edgeAt,inward,.9),u:normal(inward).map(v=>-v)};
    })):Array.from({length:count},(_,i)=>{
      const angle=2*Math.PI*i/count,u=[Math.cos(angle),Math.sin(angle)];
      return {at:offset(at,u,r-.9),u:normal(u)};
    });
    for(const [i,seat] of seats.entries()){
      const bench=fixture('bench',seat.at,seat.u,random);
      if(addFixture(layout,bench,plaza)&&i%3===0)addFixture(layout,simpleFixture('trashBin',offset(seat.at,seat.u,1.5),seat.u,.5,.5),plaza);
      if(i%2===0)addFixture(layout,simpleFixture('streetlight',offset(seat.at,seat.u,-1.6),seat.u,.36,.36,true),plaza);
    }
    if(r>=6.5)for(let i=0;i<3;i++){
      const angle=2*Math.PI*(i+.5)/3,u=[Math.cos(angle),Math.sin(angle)];
      const a=offset(at,u,r*.55),table=fixture('tableSet',a,normal(u),random,'bistro');
      addFixture(layout,table,plaza,null,table.reservation);
    }
    if(r>=5.5&&random()<.45)for(const seat of seats){
      const kiosk=fixture('kiosk',seat.at,seat.u,random,'cart');
      const facing=kiosk.facing,pickup=offset(offset(seat.at,facing,1.15),seat.u,1.8);
      const queue=rect(offset(seat.at,facing,1.15),seat.u,1.4,1.2);
      kiosk.queueGeometry=write(queue);kiosk.pickup=pickup;kiosk.reservation=union([kiosk.reservation,queue,point(pickup).buffer(.75)]);
      if(addFixture(layout,kiosk,plaza,pickup,union([kiosk.shape,queue])))break;
    }
  }
  // Formal dining arrays follow the cell's longest edge and leave an aisle between rows.
  for(const facility of layout.facilities.filter(f=>['restaurant','foodCourt'].includes(f.kind))){
    const region=facility.walkable,edge=edges(facility.shape.getBoundary()).sort((a,b)=>b.getLength()-a.getLength())[0],u=direction(xy(edge.getStartPoint().getCoordinate()),xy(edge.getEndPoint().getCoordinate())),v=normal(u),at=center(facility.shape);
    for(let row=-3;row<=3;row++)for(let col=-3;col<=3;col++){
      const p=offset(offset(at,u,col*3.8),v,row*4);
      if(!region.covers(point(p)))continue;
      const table=fixture('tableSet',p,u,random,'bistro');addFixture(layout,table,region,null,table.reservation);
    }
  }
  for(const facility of layout.facilities.filter(f=>['restaurant','foodCourt'].includes(f.kind))){
    const edgeSites=positions(facility.shape.getBoundary(),10);
    for(const {at,u} of edgeSites){
      const p=offset(at,direction(at,center(facility.shape)),.6);
      if(addFixture(layout,simpleFixture('trashBin',p,u,.5,.5),facility.walkable))break;
    }
  }
  // Path-edge furniture, including recessed seats in lawns; keep the main corridor clear.
  const rails=layout.cellData?layout.cellData.cells.flatMap(c=>lines(c.island.getBoundary())):layout.paths;
  for(const route of rails){
    for(const {at,u} of positions(route,18+random()*5)){
      const n=normal(u);
      for(const sign of [1,-1]){
        const axis=n.map(v=>v*sign),p=offset(at,axis,width/2+1.05);
        const rear=layout.cellData?offset(at,axis,.55):p;
        const approach=offset(rear,axis,layout.cellData?1.75:-1.75);
        const tangent=layout.cellData?(sign===1?u:u.map(v=>-v)):(sign===1?u.map(v=>-v):u);
        const bench=fixture('bench',rear,tangent,random);
        bench.occupiedShape=union([bench.shape,rect(offset(rear,normal(tangent),.45),tangent,bench.length,.45)]);
        if(layout.cellData){
          if(!layout.pathSurface.covers(bench.shape)||!layout.pathSurface.covers(point(approach)))continue;
          if(addFixture(layout,bench,layout.pathSurface,approach)){
            addFixture(layout,simpleFixture('trashBin',offset(rear,u,1.35),u,.5,.5),layout.pathSurface);break;
          }
        }else{
          const recess=rect(offset(at,axis,width/2+.65),u,2.8,2.0);
          if(!shape.covers(recess)||layout.clearApproaches.intersects(recess)||layout.facilities.some(f=>f.restricted.intersects(recess)))continue;
          layout.recesses.push(recess);
          if(addFixture(layout,bench,union([layout.pathSurface,recess]),approach)){
            addFixture(layout,simpleFixture('trashBin',offset(rear,u,1.1),u,.5,.5),shape);
            break;
          }
          layout.recesses.pop();
        }
      }
    }
    for(const {at,u} of positions(route,15)){
      const n=normal(u),p=offset(at,n,layout.cellData?0.55:width/2+.55);
      addFixture(layout,simpleFixture('streetlight',p,u,.36,.36,true),shape);
    }
  }
  // Candidate vending sites come exclusively from original Voronoi vertices and cell edges.
  if(layout.cellData&&shape.getArea()>220&&random()<.7){
    const candidates=layout.cellData.vertices.flatMap(vertex=>{
      const nearby=layout.cellData.cells.map(c=>nearPoint(point(vertex),c.island.getBoundary())[1]).sort((a,b)=>distance(a,vertex)-distance(b,vertex));
      return [{at:vertex,u:[1,0],strategy:'vertex-centered'},...nearby.slice(0,3).map(edge=>{
        const front=direction(edge,vertex);return {at:offset(edge,front,.85),u:normal(front).map(v=>-v),strategy:'vertex-offset'};
      })];
    });
    candidates.push(...layout.cellData.cells.flatMap(c=>positions(c.island.getBoundary(),8).map(({at,u})=>{
      const n=normal(u),front=c.island.covers(point(offset(at,n,.2)))?n.map(v=>-v):n;
      return {at:offset(at,front,.85),u:normal(front).map(v=>-v),strategy:'cell-edge'};
    })));
    vendor: for(const c of candidates)for(const variant of ['kiosk','newsstand','cart']){
      const kiosk=fixture('kiosk',c.at,c.u,random,variant),dimensions=vendorVariants[variant];
      const facing=kiosk.facing??normal(c.u);
      const depth=dimensions.serviceDepth+dimensions.queueDepth;
      const queue=rect(offset(c.at,facing,dimensions.width/2+depth/2),c.u,dimensions.length,depth);
      const pickup=offset(offset(c.at,facing,dimensions.width/2+1),c.u,dimensions.length/2+1);
      kiosk.reservation=union([kiosk.reservation,queue,point(pickup).buffer(.75)]);
      kiosk.queueGeometry=write(queue);kiosk.pickup=pickup;kiosk.placementStrategy=c.strategy;
      if(addFixture(layout,kiosk,layout.pathSurface,pickup,union([kiosk.shape,queue])))break vendor;
    }
  }
  layout.pathSurface=cleanArea(union([layout.pathSurface,...layout.recesses]));
  // Plant only unprogrammed landscape and keep trunks clear of routes and reservations.
  const woodland=site.style==='ProbableTrain Modified';
  const planting=layout.cellData?union(layout.cellData.cells.filter(c=>c.use==='trees').map(c=>c.island)):subtract(shape,layout.pathSurface);
  const keepouts=union([layout.pathSurface,...layout.facilities.map(f=>f.restricted),occupied(),layout.clearApproaches,layout.fenceKeepout,...layout.reservations]);
  const landscape=cleanArea(subtract(planting,keepouts));
  const installed=[], diagnostics=[];
  for(const region of polygons(planting)){
    const domain=cleanArea(intersection(region,landscape)), large=region.getArea()>120;
    const palette=woodland?['broadCanopy','coniferous']:layout.cellData?(large?['broadCanopy','ornamental']:['ornamental']):['broadCanopy','broadCanopy','ornamental'];
    const result=plantVegetation({region,domain,random,seed:site.id+':'+diagnostics.length,palette,
      target:woodland?canopyTargets.woodland:layout.cellData?canopyTargets.ornamental:canopyTargets.neighborhood,
      method:woodland||!layout.cellData&&large?'grove':'scatter',density:woodland ? .35 : layout.cellData ? .65 : .72,
      maturityRange:layout.cellData&&!large?[0,.55]:woodland?[.35,1]:[.2,.8],protectedGround:union([keepouts,site.sidewalk]),road:site.road,crownKeepout:woodland?layout.plaza:null,existing:installed});
    installed.push(...result.trees);diagnostics.push(result.statistics);
  }
  for(const tree of installed){
    const shape=point(tree.position).buffer(tree.trunkDiameter/2);
    layout.items.push({kind:'tree',center:tree.position,length:tree.trunkDiameter,width:tree.trunkDiameter,shape,tree,canopyDiameter:tree.canopy.dimensions[0],miniParkId:site.id});
  }
  const counts={},rejections={outside:0,spacing:0,clearance:0};
  for(const tree of installed)counts[tree.archetype]=(counts[tree.archetype]??0)+1;
  for(const summary of diagnostics)for(const key of Object.keys(rejections))rejections[key]+=summary.rejections[key];
  const sizes=installed.map(t=>t.trunkDiameter);
  layout.vegetation={count:installed.length,archetypes:counts,rejections,trunkDiameterRange:sizes.length?[Math.min(...sizes),Math.max(...sizes)]:[],
    coverage:planting.isEmpty()?0:intersection(planting,union(installed.map(canopyFootprint))).getArea()/planting.getArea(),
    parkCoverage:intersection(shape,union(installed.map(canopyFootprint))).getArea()/shape.getArea(),regions:diagnostics};
}

// Connect shared paved frontages across the millimetre-scale display seam without opening grass.
export function openCellsFrontage(plans,publicGround){
  return cleanArea(union(plans.filter(plan=>plan.cellData).map(plan=>intersection(plan.pathSurface.buffer(.08),publicGround.buffer(.08)))));
}
export function planMiniParks(reserve,{seed,sidewalk,road,streetLines,crossings=[],robot=robotDefaults,large=false,parkProbabilities={ParkManager:1,"ProbableTrain Modified":1,Cells:1}}){
  const dimensions=validRobot(robot)?robot:robotDefaults;
  const clearanceRadii=[0.75,Math.hypot(dimensions.width,dimensions.length)/2+dimensions.margin];
  const sites=polygons(reserve).filter(shape=>shape.getArea()>5).map((shape,i)=>({id:(large?'large-park-':'mini-park-')+(i+1),large,shape,anchor:broadCenter(shape),group:i,neighbors:[],pairedCrossings:new Set(),clearanceRadii,road:intersection(road,shape.buffer(15)),sidewalk:intersection(sidewalk,shape.buffer(15))}));
  const find=spatialIndex(sites,s=>s.shape), centerlines=Object.values(streetLines).flat(),findRoad=spatialIndex(centerlines);
  for(const site of sites)for(const other of find(site.shape,27)){
    if(site===other||site.neighbors.includes(other.id))continue;
    const [a,b]=nearPoint(site.shape,other.shape),gap=line([a,b]);
    const roads=findRoad(gap).filter(r=>r.intersects(gap));
    if(gap.getLength()>27||gap.getLength()<2||intersection(gap,road).getLength()<2||roads.length!==1)continue;
    const crossingDirection=direction(a,b);
    if(!edges(roads[0]).filter(edge=>edge.distance(gap)<.05).some(edge=>{
      const u=direction(xy(edge.getStartPoint().getCoordinate()),xy(edge.getEndPoint().getCoordinate()));
      return Math.abs(u[0]*crossingDirection[0]+u[1]*crossingDirection[1])<.65;
    }))continue;
    site.neighbors.push(other.id);other.neighbors.push(site.id);
    for(const crossing of crossings){
      const aEnds=crossing.ends.filter(end=>site.shape.distance(point(end.probe))<6);
      const bEnds=crossing.ends.filter(end=>other.shape.distance(point(end.probe))<6);
      if(aEnds.some(a=>bEnds.some(b=>a!==b))){
        site.pairedCrossings.add(crossing.id);other.pairedCrossings.add(crossing.id);
      }
    }
    const group=other.group;for(const member of sites)if(member.group===group)member.group=site.group;
  }
  const groups=new Map();
  for(const site of sites){if(!groups.has(site.group))groups.set(site.group,[]);groups.get(site.group).push(site);}
  for(const members of groups.values()){
    const eligible=['ParkManager',...(members.every(s=>s.anchor.radius>=7&&s.shape.getArea()>=170)?['ProbableTrain Modified']:[])];
    if(members.every(s=>s.anchor.radius>=6&&s.shape.getArea()>=190)){
      for(const site of members){
        site.cellData=voronoi(site.shape,seededRandom(seed+':'+site.id+':cells'),large);
      }
      if(members.every(site=>site.cellData.cells.length>=2&&gatesFor(site,sidewalk,seededRandom(seed+':'+site.id),site.cellData.contacts,crossings).length>=2))eligible.push('Cells');
    }
    const random=seededRandom(seed+':mini-style:'+members[0].id);
    const weights=eligible.map(style=>Math.max(0,Number(parkProbabilities[style])||0));
    const total=weights.reduce((sum,w)=>sum+w,0);
    let choice=random()*total;
    const style=total>0?eligible[weights.findIndex(w=>(choice-=w)<0)]??eligible.at(-1):'ParkManager';
    for(const site of members)site.style=style;
  }
  return sites.map(site=>{const random=seededRandom(seed+':'+site.id);const layout=buildLayout(site,sidewalk,random,crossings);furnish(layout,random);layout.items.forEach((item,i)=>{item.id=site.id+'-fixture-'+(i+1);});return layout;});
}

export function describeMiniPark(layout, furnished=false){
  const {site,cellData,facilities}=layout;
  return {id:site.id,kind:site.large?"large":"mini",algorithm:site.style,group:site.group,neighbors:site.neighbors,pairedCrossingCandidates:[...site.pairedCrossings],area:site.shape.getArea(),geometry:write(site.shape),clearanceRadii:site.clearanceRadii,
    paths:write(layout.pathSurface),centerlines:layout.paths.map(write),entrances:layout.gates.map(({transition,...g})=>({...g,transition:write(transition)})),
    plaza:write(layout.plaza),seatingRecesses:layout.recesses.map(write),facilities:facilities.map(({shape,restricted,walkable,...f})=>({...f,geometry:write(shape),restricted:write(restricted),walkable:write(walkable)})),
    vegetation:layout.vegetation,destinations:layout.destinations,omissions:layout.omissions,...(cellData&&{voronoi:{cells:cellData.cells.map(({original,island,...c})=>({...c,original:write(original),island:write(island)})),edges:cellData.shared.map(write),vertices:cellData.vertices,boundaryIntersections:cellData.contacts}}),
    ...(furnished&&{furnitureCount:layout.items.length}), pathArea:layout.pathSurface.getArea(),pathLength:lines(union(layout.paths)).reduce((sum,p)=>sum+p.getLength(),0),parallelPairs:layout.paths.flatMap((path,i)=>layout.paths.slice(i+1).filter(other=>parallel(path,other))).length};
}
