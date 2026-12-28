import { seededRandom } from '../geometry/street-vectors.js';
import { cleanArea, containsPoint, edges, empty, intersection, line, lines, nearPoint, point, polygon, polygons, subtract, union, write, xy } from '../geometry/geometry.js';
import { routeInside } from '../plazas/plaza-design.js';
import { parkPathDefaults, validParkWidths } from './large-park-settings.js';
import { robotDefaults } from '../pedestrian/robot.js';

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const add=(a,v,n)=>a.map((x,i)=>x+v[i]*n);
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const center=shape=>xy(shape.getInteriorPoint().getCoordinate());
const pathLength=coords=>coords.slice(1).reduce((sum,p,i)=>sum+distance(p,coords[i]),0);
const rectangle=(at,u,v,w,h)=>polygon([add(add(at,u,-w/2),v,-h/2),add(add(at,u,w/2),v,-h/2),add(add(at,u,w/2),v,h/2),add(add(at,u,-w/2),v,h/2)]);

// Physical dimensions describe the activity footprint, with separate aprons and access.
const catalogue={
  kioskCourt:{variants:[[24,18],[14,11]],minArea:1100,type:'court'},
  restaurantCourt:{variants:[[42,30],[32,24]],minArea:6500,type:'court'},
  basketball:{variants:[[29,16]],minArea:2700,type:'sports'},
  tennis:{variants:[[24,11]],minArea:2200,type:'sports'},
  multipurpose:{variants:[[32,22],[25,17]],minArea:3500,type:'sports'},
  playground:{variants:[[24,20],[15,12]],minArea:2400,type:'playground'},
  restroom:{variants:[[10,7],[7,5]],minArea:1100,type:'service'},
  maintenance:{variants:[[12,8],[8,6]],minArea:4500,type:'service'},
  cultural:{variants:[[36,25],[25,18],[15,12]],minArea:4800,type:'cultural'},
  pond:{variants:[[38,27],[25,19],[17,13]],minArea:2600,type:'water'},
};
const programs={
  recreational:['basketball','tennis','playground','restroom','multipurpose','kioskCourt','pond'],
  cultural:['cultural','restaurantCourt','pond','restroom','kioskCourt'],
  landscape:['pond','kioskCourt','playground','restroom','cultural'],
  gathering:['restaurantCourt','kioskCourt','playground','restroom','pond','maintenance'],
  balanced:['kioskCourt','playground','basketball','pond','restroom','cultural','maintenance'],
};

function parkFrame(shape) {
  const longest=edges(shape.getBoundary()).sort((a,b)=>b.getLength()-a.getLength())[0];
  const a=xy(longest.getStartPoint().getCoordinate()), b=xy(longest.getEndPoint().getCoordinate()), length=distance(a,b);
  const u=[(b[0]-a[0])/length,(b[1]-a[1])/length];return {u,v:[-u[1],u[0]]};
}
function organicPond(at,u,v,w,h,phase) {
  return polygon(Array.from({length:96},(_,i)=>{
    const t=i*Math.PI*2/96,mod=1+0.085*Math.sin(t*3+phase)+0.045*Math.cos(t*5-phase);
    return add(add(at,u,Math.cos(t)*w/2*mod),v,Math.sin(t)*h/2*mod);
  }));
}
function chooseProgram(shape,roadExposure,random) {
  const area=shape.getArea(), options=area<4000?['balanced','landscape','recreational']:
    ['balanced','landscape','recreational','cultural',...(roadExposure>0.25?['gathering','gathering']:['gathering'])];
  return options[Math.floor(random()*options.length)];
}

function gateCandidates(shape,land,pavement,clear,width,streetProfiles,junctions) {
  const candidates=[];
  const boundary=shape.getBoundary();
  for(const edge of edges(boundary)) {
    const len=edge.getLength();if(len<2)continue;
    const a=xy(edge.getStartPoint().getCoordinate()),b=xy(edge.getEndPoint().getCoordinate());
    const tangent=[(b[0]-a[0])/len,(b[1]-a[1])/len],normal=[-tangent[1],tangent[0]];
    const count=Math.max(1,Math.floor(len/8));
    for(let i=0;i<count;i++) {
      const threshold=mix(a,b,(i+0.5)/count);
      const inward=shape.covers(point(add(threshold,normal,0.25)))?normal:normal.map(x=>-x);
      const inside=add(threshold,inward,width/2+0.4),outside=add(threshold,inward,-1.2);
      if(!clear.covers(point(inside))||!land.covers(point(outside))||pavement.distance(point(outside))>12)continue;
      const connection=line([inside,threshold,outside]);
      // The land-side ring is narrow; use its longitudinal clearance rather than extending into the roadway.
      if(!land.buffer(0.015).covers(connection)||pavement.distance(point(outside))<0.85)continue;
      const front=streetProfiles.map(profile=>({kind:profile.kind,distance:profile.pavement.distance(point(outside))})).sort((a,b)=>a.distance-b.distance)[0];
      const junctionDistance=Math.min(100,...junctions.map(junction=>distance(junction.at,outside)));
      candidates.push({threshold,inside,outside,inward,roadDistance:pavement.distance(point(outside)),width,roadHierarchy:front?.kind??null,junctionDistance});
    }
  }
  const goal=Math.min(9,Math.max(2,Math.round(shape.getLength()/85))), selected=[];
  while(selected.length<goal) {
    const eligible=candidates.filter(gate=>selected.every(other=>distance(gate.threshold,other.threshold)>=Math.min(24,shape.getLength()/5)));
    const score=gate=>Math.min(75,...selected.map(other=>distance(gate.threshold,other.threshold)))-gate.roadDistance*2+
      Math.max(0,12-Math.abs(gate.junctionDistance-10))*0.65+(gate.roadHierarchy==='major'?2:0);
    eligible.sort((a,b)=>score(b)-score(a));
    if(!eligible.length)break;
    selected.push(eligible[0]);
  }
  return {selected,candidates:candidates.length};
}

function candidatesFor(shape,frame,random) {
  const bounds=shape.getEnvelopeInternal(),spacing=Math.max(7,Math.sqrt(shape.getArea()/320)), sites=[];
  const has=containsPoint(shape);
  for(let x=bounds.getMinX()+spacing/2;x<bounds.getMaxX();x+=spacing)for(let y=bounds.getMinY()+spacing/2;y<bounds.getMaxY();y+=spacing) {
    const at=[x,y];if(has(point(at)))sites.push({at,tie:random()});
  }
  sites.push({at:center(shape),tie:random()});
  return sites;
}

function facilityCandidate(kind,dimensions,at,frame,phase) {
  const {u,v}=frame,[w,h]=dimensions,category=catalogue[kind].type;
  const shape=kind==='pond'?organicPond(at,u,v,w,h,phase):rectangle(at,u,v,w,h);
  const apron=category==='court'?shape:shape.buffer(2.8);
  const building=kind==='restaurantCourt'?rectangle(add(at,v,-h/2+5.5),u,v,w*0.7,9):null;
  const restricted=category==='court'?(building??empty):shape;
  const access=category==='water'?add(at,v,h/2+3.2):category==='court'?add(at,v,h/2-3):add(at,v,h/2+2.2);
  const threshold=category==='court'&&building?add(at,v,-h/2+10):category==='court'?access:add(at,v,h/2);
  return {kind,category,shape,apron,restricted,building,access,threshold,orientation:Math.atan2(u[1],u[0]),dimensions};
}

function smoothing(coords,clear) {
  if(coords.length<3)return coords;
  for(const fraction of [0.35,0.18]) {
    const result=[coords[0]];
    for(let i=1;i<coords.length-1;i++) {
      const a=mix(coords[i],coords[i-1],fraction),b=mix(coords[i],coords[i+1],fraction);
      result.push(a);
      for(let j=1;j<=6;j++){const t=j/6;result.push(mix(mix(a,coords[i],t),mix(coords[i],b,t),t));}
    }
    result.push(coords.at(-1));
    if(clear.covers(line(result)))return result;
  }
  return coords;
}

function route(clear,from,to,bend=0) {
  if(distance(from,to)<0.1)return null;
  if(clear.covers(line([from,to]))) {
    if(bend) {
      const delta=to.map((n,i)=>n-from[i]),len=distance(from,to),normal=[-delta[1]/len,delta[0]/len];
      for(const sign of [1,-1]) {
        const curve=Array.from({length:17},(_,i)=>add(mix(from,to,i/16),normal,sign*Math.min(4,len*bend)*Math.sin(i/16*Math.PI)));
        if(clear.covers(line(curve)))return curve;
      }
    }
    return [from,to];
  }
  const path=routeInside(clear,from,to);
  return path?smoothing(path,clear):null;
}

function pathSlice(coords,stations,start,end) {
  function at(s){const i=stations.findIndex(value=>value>=s);if(i<=0)return coords[0];return mix(coords[i-1],coords[i],(s-stations[i-1])/(stations[i]-stations[i-1]));}
  return [at(start),...coords.filter((_,i)=>stations[i]>start+0.001&&stations[i]<end-0.001),at(end)];
}

function upgradePromenade(paths,free,width) {
  const clear=free.buffer(-width/2-0.08),choices=[];
  for(const path of paths.filter(path=>path.kind==='primary')) {
    const coords=path.centerline.getCoordinates().map(xy),stations=[0];
    for(let i=1;i<coords.length;i++)stations.push(stations.at(-1)+distance(coords[i-1],coords[i]));
    const length=stations.at(-1);if(length<18)continue;
    let start=null;
    for(let s=1;s<=length-1;s+=1.5){
      const probe=pathSlice(coords,stations,s,s)[0],valid=clear.covers(point(probe));
      if(valid&&start===null)start=s;
      if(start!==null&&(!valid||s+1.5>length-1)){
        const end=valid?s:s-1.5;
        if(end-start>=12){const segment=line(pathSlice(coords,stations,start,end));if(free.covers(segment.buffer(width/2)))choices.push({path,coords,stations,start,end,length:end-start,segment});}
        start=null;
      }
    }
  }
  const choice=choices.sort((a,b)=>b.length-a.length)[0];if(!choice)return;
  const {path,coords,stations,start,end,segment}=choice;
  const from=path.id+'-promenade-start',to=path.id+'-promenade-end';
  const make=(centerline,kind,w,source,destination,suffix)=>({...path,id:path.id+'-'+suffix,kind,width:w,from:source,to:destination,centerline,surface:centerline.buffer(w/2)});
  const pieces=[make(line(pathSlice(coords,stations,0,start)),'primary',path.width,path.from,from,'approach-a'),
    make(segment,'promenade',width,from,to,'promenade'),make(line(pathSlice(coords,stations,end,stations.at(-1))),'primary',path.width,to,path.to,'approach-b')];
  paths.splice(paths.indexOf(path),1,...pieces);
}

function connectivityGraph(paths) {
  const pieces=lines(union(paths.map(path=>path.centerline)));
  const nodes=[];
  function node(at){let existing=nodes.find(entry=>distance(entry.at,at)<0.003);if(!existing){existing={id:nodes.length+1,at};nodes.push(existing);}return existing;}
  const records=pieces.map(piece=>({piece,from:node(xy(piece.getStartPoint().getCoordinate())),to:node(xy(piece.getEndPoint().getCoordinate()))}));
  const graphEdges=[];
  // Floating point projection can miss a mathematical T-junction in the
  // line union by a fraction of a millimeter. Explicitly node such endpoints
  // on the receiving polyline using the same metric tolerance as overlays.
  for(const {piece,from,to}of records){
    const coords=piece.getCoordinates().map(xy),stations=[0];
    for(let i=1;i<coords.length;i++)stations.push(stations.at(-1)+distance(coords[i-1],coords[i]));
    const end=stations.at(-1),cuts=[{node:from,station:0},{node:to,station:end}];
    for(const candidate of nodes){
      if(candidate===from||candidate===to||!piece.isWithinDistance(point(candidate.at),0.003))continue;
      let best={distance:Infinity,station:0};
      for(let i=1;i<coords.length;i++){
        const a=coords[i-1],b=coords[i],length=distance(a,b);if(length<1e-8)continue;
        const delta=[b[0]-a[0],b[1]-a[1]],t=Math.max(0,Math.min(1,((candidate.at[0]-a[0])*delta[0]+(candidate.at[1]-a[1])*delta[1])/(length*length)));
        const d=distance(candidate.at,mix(a,b,t));if(d<best.distance)best={distance:d,station:stations[i-1]+length*t};
      }
      if(best.distance<0.003&&best.station>0.003&&best.station<end-0.003)cuts.push({node:candidate,station:best.station});
    }
    cuts.sort((a,b)=>a.station-b.station);
    for(let i=1;i<cuts.length;i++){
      const a=cuts[i-1],b=cuts[i];if(b.station-a.station<0.001)continue;
      const points=pathSlice(coords,stations,a.station,b.station);points[0]=a.node.at;points[points.length-1]=b.node.at;
      const geometry=line(points);graphEdges.push({from:a.node.id,to:b.node.id,length:geometry.getLength(),geometry:write(geometry)});
    }
  }
  return {nodes,edges:graphEdges};
}

export function tryParkBridge({shape,pond,otherObstacles,from,to,width,detour,id}) {
  const length=distance(from,to);
  if(length<0.1||detour<length*1.75)return null;
  const centerline=line([from,to]),spans=lines(intersection(centerline,pond));
  if(spans.length!==1||spans[0].getLength()<4||spans[0].getLength()>20)return null;
  const surface=centerline.buffer(width/2);
  if(!shape.covers(surface)||intersection(surface,otherObstacles).getArea()>0.001)return null;
  const span=spans[0],ends=[xy(span.getStartPoint().getCoordinate()),xy(span.getEndPoint().getCoordinate())].sort((a,b)=>distance(a,from)-distance(b,from));
  const direction=to.map((value,i)=>(value-from[i])/length),setback=width/2+0.5;
  if(distance(from,ends[0])<setback||distance(to,ends[1])<setback)return null;
  const landings=[add(ends[0],direction,-setback),add(ends[1],direction,setback)];
  const dry=subtract(shape,union([pond,otherObstacles]));
  if(landings.some(at=>!dry.covers(point(at).buffer(width/2))))return null;
  const deck=cleanArea(intersection(surface,pond));
  if(deck.isEmpty())return null;
  return {centerline,surface,record:{id,geometry:write(deck),centerline:write(span),width,landings,level:'above-water'}};
}

/** Destination-first planning within one dry, fenced large park component. */
export function planLargePark({id,shape,land,pavement,seed,settings=parkPathDefaults,robot=robotDefaults,streetProfiles=[],junctions=[]}) {
  if(!validParkWidths(settings))throw new RangeError('Invalid large park path widths');
  const random=seededRandom(seed+':large-park:'+id),radius=Math.hypot(robot.width,robot.length)/2+robot.margin;
  const minimumWidth=Math.max(1.8,2*radius+0.15),primaryWidth=Math.max(minimumWidth,settings.primary);
  const frame=parkFrame(shape),area=shape.getArea(),roadExposure=intersection(shape,pavement.buffer(12)).getArea()/area;
  const program=chooseProgram(shape,roadExposure,random),omissions=[],rejections=[],facilities=[],paths=[];
  const core=shape.buffer(-primaryWidth/2-0.12);
  const components=polygons(core).sort((a,b)=>b.getArea()-a.getArea());
  const baseClear=components[0]??empty;
  const gates=gateCandidates(shape,land,pavement,baseClear,primaryWidth,streetProfiles,junctions);
  let clear=baseClear;
  const terminals=gates.selected.map((gate,index)=>({id:'gate-'+(index+1),kind:'entrance',at:gate.inside,gate}));
  if(baseClear.isEmpty()||!terminals.length)omissions.push({kind:'public-network',reason:'no-roadside-gate-with-clear-interior'});
  const sites=candidatesFor(shape,frame,random);
  const programKinds=[...programs[program],...(area>=14000?['maintenance','restroom','tennis']:[])];
  const maxFacilities=Math.min(9,Math.max(1,Math.floor(area/1800)));
  let allocatedArea=0;
  for(const kind of programKinds) {
    if(facilities.length>=maxFacilities||!terminals.length){omissions.push({kind,reason:'program-capacity-or-no-public-access'});continue;}
    const spec=catalogue[kind];if(area<spec.minArea){omissions.push({kind,reason:'park-area-too-small'});continue;}
    const reference=kind==='pond'||kind==='cultural'?center(shape):kind==='restroom'||kind==='playground'?facilities.find(f=>f.category==='sports'||f.category==='court')?.access:undefined;
    const focus=reference??gates.selected[Math.floor(gates.selected.length/2)].inside;
    const ranked=[...sites].sort((a,b)=>(distance(a.at,focus)+a.tie*12)-(distance(b.at,focus)+b.tie*12));
    let installed=null,reason='no-fitting-candidate',attempts=0;
    const rejectionCounts={},samples=[];
    function reject(candidate,why){reason=why;rejectionCounts[why]=(rejectionCounts[why]??0)+1;
      if(samples.length<3)samples.push({reason:why,geometry:write(candidate.shape)});}
    for(const dims of spec.variants) {
      for(const site of ranked.slice(0,100)) {
        const candidate=facilityCandidate(kind,dims,site.at,frame,site.tie*6.28);
        const footprint=candidate.apron.buffer(0.4);
        attempts++;
        if(!shape.covers(footprint)){reject(candidate,'boundary-fit');continue;}
        if(facilities.some(other=>other.apron.isWithinDistance(footprint,2.5))){reject(candidate,'facility-spacing');continue;}
        if(terminals.some(terminal=>footprint.distance(point(terminal.at))<primaryWidth/2+1)){reject(candidate,'entrance-or-destination-clearance');continue;}
        if(allocatedArea+candidate.apron.getArea()>area*0.36){reject(candidate,'landscape-budget');continue;}
        const obstacles=union([...facilities.map(f=>f.restricted),candidate.restricted]);
        const remaining=cleanArea(subtract(baseClear,obstacles.buffer(primaryWidth/2+0.06)));
        const component=polygons(remaining).find(part=>terminals.every(terminal=>part.covers(point(terminal.at)))&&part.covers(point(candidate.access)));
        if(!component){reject(candidate,'would-disconnect-destinations');continue;}
        installed=candidate;clear=component;break;
      }
      if(installed)break;
    }
    rejections.push({kind,attempts,rejectionCounts,samples,accepted:!!installed,...(!installed&&{reason})});
    if(!installed){omissions.push({kind,reason});continue;}
    installed.id=id+'-facility-'+(facilities.length+1);facilities.push(installed);allocatedArea+=installed.apron.getArea();
    terminals.push({id:installed.id,kind:'facility',at:installed.access});
  }
  // Incrementally attach the nearest feasible pair to a shared spanning backbone.
  let gathering=null;
  if(terminals.length&&area>=1200&&!clear.isEmpty()) {
    const hub=center(clear);
    if(terminals.every(terminal=>distance(hub,terminal.at)>8)) {
      gathering=point(hub).buffer(Math.max(2.5,minimumWidth));
      terminals.push({id:id+'-hub',kind:'gathering',at:hub});
    }
  }
  const obstacles=cleanArea(union(facilities.map(f=>f.restricted)));
  const free=cleanArea(subtract(shape,obstacles));
  const connected=terminals.length?[terminals[0]]:[],remaining=terminals.slice(1),failed=[];
  function installPath(from,to,kind,width,domain,scenic=false){
    const coords=route(domain,from.at,to.at,scenic?0.08:kind==='primary'?0.028:0);if(!coords)return false;
    const centerline=line(coords),surface=centerline.buffer(width/2);
    if(!free.buffer(0.001).covers(surface))return false;
    paths.push({id:id+'-path-'+(paths.length+1),kind,width,from:from.id,to:to.id,centerline,surface,robotAccessible:width>=minimumWidth});return true;
  }
  while(remaining.length&&connected.length) {
    const nextGates=remaining.filter(terminal=>terminal.kind!=='facility');
    const destinations=nextGates.length?nextGates:remaining;
    const pairs=destinations.flatMap(to=>{
      const sources=connected.slice();
      if(!nextGates.length)for(const path of paths){
        const at=nearPoint(point(to.at),path.centerline)[1];
        if(distance(at,to.at)>0.15&&clear.covers(point(at)))sources.push({id:path.id+'-junction-'+at.map(x=>Math.round(x*1000)).join('-'),kind:'junction',at});
      }
      return sources.map(from=>({from,to,length:distance(from.at,to.at)}));
    }).sort((a,b)=>a.length-b.length);
    let found=null;
    for(const pair of pairs) {
      const connector=pair.to.kind==='facility';
      const width=connector?Math.max(minimumWidth,settings.connector):primaryWidth;
      if(installPath(pair.from,pair.to,connector?'connector':'primary',width,clear)){found=pair;break;}
    }
    if(!found){failed.push(...remaining.map(t=>t.id));break;}
    connected.push(found.to);remaining.splice(remaining.indexOf(found.to),1);
  }
  // Upgrade a suitable major axis and add a limited number of long, nonredundant loops.
  if(area>5000&&primaryWidth<=settings.promenade)upgradePromenade(paths,free,settings.promenade);
  const existingPairs=new Set(paths.map(path=>[path.from,path.to].sort().join('|')));
  // Compare detours on the actual noded network. Only a meaningful shortcut
  // justifies cutting through another coherent lawn.
  const mainPaths=paths.filter(path=>path.kind==='primary'||path.kind==='promenade');
  const backboneGraph=connectivityGraph(mainPaths),adjacent=new Map(backboneGraph.nodes.map(node=>[node.id,[]]));
  for(const edge of backboneGraph.edges){adjacent.get(edge.from).push([edge.to,edge.length]);adjacent.get(edge.to).push([edge.from,edge.length]);}
  function detour(a,b){
    const start=backboneGraph.nodes.find(node=>distance(node.at,a.at)<0.01),end=backboneGraph.nodes.find(node=>distance(node.at,b.at)<0.01);
    if(!start||!end)return 0;
    const costs=new Map([[start.id,0]]),unvisited=new Set(backboneGraph.nodes.map(node=>node.id));
    while(unvisited.size){const id=[...unvisited].sort((x,y)=>(costs.get(x)??Infinity)-(costs.get(y)??Infinity))[0];const cost=costs.get(id)??Infinity;
      if(id===end.id)return cost;if(!Number.isFinite(cost))return 0;unvisited.delete(id);
      for(const [other,length]of adjacent.get(id))if(cost+length<(costs.get(other)??Infinity))costs.set(other,cost+length);
    }return 0;
  }
  const gateNodes=connected.filter(terminal=>terminal.kind==='entrance');
  const loops=gateNodes.flatMap((a,i)=>gateNodes.slice(i+1).map(b=>({a,b,length:distance(a.at,b.at),detour:detour(a,b)})))
    .filter(pair=>pair.length>25&&pair.detour>pair.length*1.45+12&&!existingPairs.has([pair.a.id,pair.b.id].sort().join('|')))
    .sort((a,b)=>(b.detour-b.length)-(a.detour-a.length));
  const width=Math.max(minimumWidth,settings.secondary),secondaryClear=free.buffer(-width/2-0.08);
  const bridges=[];
  const pond=facilities.find(f=>f.category==='water');
  // A bridge is an explicit deck only where a long detour between established
  // gate routes can be shortened over a modest water span.
  if(pond&&random()<0.06)for(const pair of loops.slice(0,6)) {
    const bridgeId=id+'-bridge-1',other=union(facilities.filter(f=>f!==pond).map(f=>f.restricted));
    const bridge=tryParkBridge({shape,pond:pond.shape,otherObstacles:other,from:pair.a.at,to:pair.b.at,width,detour:pair.detour,id:bridgeId});
    if(!bridge)continue;
    bridges.push(bridge.record);
    paths.push({id:id+'-path-'+(paths.length+1),kind:'secondary',width,from:pair.a.id,to:pair.b.id,bridgeId,centerline:bridge.centerline,surface:bridge.surface,robotAccessible:true});break;
  }
  for(const pair of loops.slice(0,12)) {
    if(paths.filter(path=>path.kind==='secondary').length>=Math.min(2,Math.floor(area/5000)))break;
    const before=paths.length;
    if(!installPath(pair.a,pair.b,'secondary',width,secondaryClear,true))continue;
    const newPath=paths.at(-1),overlap=intersection(newPath.surface,union(paths.slice(0,before).map(path=>path.surface))).getArea()/newPath.surface.getArea();
    if(overlap>0.4)paths.pop();
  }
  if(pond&&random()<0.45&&connected.some(terminal=>terminal.id===pond.id)) {
    const ring=lines(pond.shape.buffer(1.8).getBoundary())[0];
    if(ring) {
      const shoreline=line(ring.getCoordinates().map(xy));
      const at=nearPoint(point(pond.access),shoreline)[1],link=line([pond.access,at]);
      const trail=union([shoreline.buffer(settings.scenic/2),link.buffer(settings.scenic/2)]);
      if(free.buffer(0.001).covers(trail)) {
        for(const [centerline,kind] of [[shoreline,'scenic'],[link,'scenic']])paths.push({id:id+'-path-'+(paths.length+1),kind,width:settings.scenic,from:pond.id,to:pond.id+'-shore',centerline,surface:centerline.buffer(settings.scenic/2),robotAccessible:settings.scenic>=minimumWidth});
      }
    }
  }
  // Approvals are not advertised for disconnected or omitted destinations.
  const reached=new Set(connected.map(t=>t.id));
  const entrances=[];
  for(const terminal of terminals.filter(t=>t.kind==='entrance'&&reached.has(t.id))) {
    const gate=terminal.gate,centerline=line([gate.inside,gate.threshold,gate.outside]);
    const transition=cleanArea(intersection(centerline.buffer(primaryWidth/2),land));
    entrances.push({id:terminal.id,kind:'direct',threshold:gate.threshold,centerline:[gate.inside,gate.threshold,gate.outside],pathProbe:gate.inside,sidewalkProbe:gate.outside,transition,roadHierarchy:gate.roadHierarchy,junctionDistance:gate.junctionDistance});
    const stub=line([gate.inside,gate.threshold]);
    paths.push({id:id+'-'+terminal.id,kind:'primary',width:primaryWidth,from:terminal.id,to:terminal.id+'-threshold',centerline:stub,
      surface:cleanArea(intersection(stub.buffer(primaryWidth/2),free)),robotAccessible:true});
  }
  const installed=facilities.filter(f=>reached.has(f.id));
  for(const facility of facilities.filter(f=>!reached.has(f.id)))omissions.push({kind:facility.kind,reason:'no-validated-backbone-route'});
  // A spectator/guardian promenade around restricted recreational surfaces
  // uses the already allocated apron and leaves the actual court/play area fenced.
  const apronWidth=Math.max(minimumWidth,settings.connector);
  if(apronWidth<=2.5)for(const f of installed.filter(f=>f.category==='sports'||f.category==='playground')) {
    const boundary=lines(f.shape.buffer(apronWidth/2+0.15).getBoundary())[0];
    if(!boundary)continue;
    const perimeter=line(boundary.getCoordinates().map(xy)),at=nearPoint(point(f.access),perimeter)[1],accessLink=line([f.access,at]);
    const surfaces=[perimeter.buffer(apronWidth/2),accessLink.buffer(apronWidth/2)];
    if(!free.buffer(0.001).covers(union(surfaces)))continue;
    const junction=f.id+'-apron';
    [perimeter,accessLink].forEach((centerline,i)=>paths.push({id:id+'-path-'+(paths.length+1),kind:'connector',width:apronWidth,
      from:i?f.id:junction,to:junction,centerline,surface:surfaces[i],robotAccessible:true,facilityId:f.id}));
  }
  const gatheringGround=gathering&&reached.has(id+'-hub')?cleanArea(intersection(gathering,free)):empty;
  const gardenPaths=cleanArea(union([...paths.map(path=>path.surface),gatheringGround,...installed.filter(f=>f.category==='court').map(f=>subtract(f.shape,f.restricted)),
    ...installed.filter(f=>f.category!=='water').map(f=>subtract(intersection(f.apron,point(f.access).buffer(Math.max(radius+0.8,2))),f.restricted))]));
  const pedestrianOnly=cleanArea(subtract(union(paths.filter(path=>!path.robotAccessible).map(path=>path.surface)),union(paths.filter(path=>path.robotAccessible).map(path=>path.surface))));
  const restricted=cleanArea(union(installed.map(f=>f.restricted))),lawns=cleanArea(subtract(shape,union([gardenPaths,restricted])));
  const shade=empty; // Reserved data model only; no tree or furniture distribution.
  const clearGround=cleanArea(subtract(union([gardenPaths,...entrances.map(gate=>gate.transition)]),pedestrianOnly)).buffer(-Math.max(radius,0.75));
  const clearParts=polygons(clearGround);
  const publicComponent=clearParts.find(part=>entrances.some(gate=>part.covers(point(gate.pathProbe))));
  const bridgeDeck=union(paths.filter(path=>path.bridgeId).flatMap(path=>[intersection(path.surface,restricted)]));
  const graph=connectivityGraph(paths),adjacentNodes=new Map(graph.nodes.map(node=>[node.id,[]]));
  for(const edge of graph.edges){adjacentNodes.get(edge.from).push(edge.to);adjacentNodes.get(edge.to).push(edge.from);}
  const unseen=new Set(graph.nodes.map(node=>node.id));let graphComponents=0;
  while(unseen.size){const start=unseen.values().next().value,pending=[start];unseen.delete(start);graphComponents++;
    while(pending.length)for(const target of adjacentNodes.get(pending.shift()))if(unseen.delete(target))pending.push(target);}
  const graphDomain=gardenPaths.buffer(0.005);
  const graphCoverage=graph.edges.filter(edge=>!graphDomain.covers(line(edge.geometry.coordinates))).length;
  const validation={unconnectedEntrances:entrances.filter(gate=>!publicComponent?.covers(point(gate.pathProbe))).map(gate=>gate.id),
    unconnectedDestinations:installed.filter(f=>!publicComponent?.covers(point(f.access))).map(f=>f.id),failedRoutes:failed,
    graphComponents,uncoveredGraphEdges:graphCoverage,overlaps:subtract(intersection(gardenPaths,restricted),bridgeDeck).getArea(),outside:subtract(gardenPaths,shape).getArea()};
  const record={id,program,boundary:write(shape),perimeterSidewalk:write(intersection(subtract(land,shape),shape.buffer(2.5))),analysis:{area,perimeter:shape.getLength(),roadExposure,localWidth:area*2/shape.getLength(),usableInterior:write(baseClear),gateCandidates:gates.candidates},
    facilities:installed.map(f=>({id:f.id,kind:f.kind,category:f.category,geometry:write(f.shape),restrictedGeometry:write(f.restricted),allocationRegion:write(f.apron),dimensions:f.dimensions,orientation:f.orientation,
      ...(f.building&&{building:{geometry:write(f.building),use:'commercial',entrance:f.threshold,deliveryPoint:add(f.threshold,frame.v,1.5)}}),
      ...(['service','cultural'].includes(f.category)&&{building:{geometry:write(f.shape),use:f.category==='cultural'?'cultural':f.kind,entrance:f.threshold,deliveryPoint:f.access}}),
      access:f.access,entrance:f.threshold,interaction:{kind:f.kind==='maintenance'?'future-maintenance-charging':f.category==='court'?'future-vendor-pickup':f.category==='water'?'scenic-view':'delivery',at:f.access,geometry:write(intersection(gardenPaths,point(f.access).buffer(radius+0.8))),robotAccessible:publicComponent?.covers(point(f.access))??false},
      ...(f.category==='sports'||f.category==='playground'?{potentialFence:{type:'MultiLineString',coordinates:lines(f.shape.getBoundary()).map(ring=>ring.getCoordinates().map(xy))}}:{} )})),
    entrances:entrances.map(({transition,...gate})=>({...gate,transition:write(transition)})),paths:paths.map(({centerline,surface,...path})=>({...path,centerline:write(centerline),geometry:write(surface),length:centerline.getLength()})),
    graph,bridges,terminals:connected.map(({id,kind,at})=>({id,kind,at})),gatheringAreas:write(gatheringGround),lawns:write(lawns),water:write(union(installed.filter(f=>f.category==='water').map(f=>f.shape))),
    pedestrianSurface:write(gardenPaths),pedestrianOnlySurface:write(pedestrianOnly),robotCenterSurface:write(clearGround),restrictedSurface:write(restricted),reservedLandscaping:write(shade),
    omissions,rejections,validation,statistics:{facilityCount:installed.length,pathLengths:Object.fromEntries(Object.keys(settings).map(kind=>[kind,paths.filter(path=>path.kind===kind).reduce((sum,path)=>sum+path.centerline.getLength(),0)])),lawnArea:lawns.getArea(),largestLawn:Math.max(0,...polygons(lawns).map(part=>part.getArea())),restrictedArea:restricted.getArea()}};
  return {record,shape,paths:gardenPaths,pedestrianOnly,restricted,entrances,centerlines:paths.map(path=>path.centerline),facilities:installed};
}

// Metric catalogue and topology utilities shared with the landscape-room checkpoint.
export { catalogue, chooseProgram, parkFrame, gateCandidates, candidatesFor, facilityCandidate, connectivityGraph, upgradePromenade };
