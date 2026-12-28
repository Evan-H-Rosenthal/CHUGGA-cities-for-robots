import { exposedTail, redundantBranch } from './road-surface.js';
import { surfaceBand } from '../../city/semantics/geometry.js';
import { angle, delta, distance, dot, measureRoad, unit } from './road-topology.js';
import { intersection, line, nearPoint, point, spatialIndex, subtract, write } from '../../city/semantics/geometry.js';
import { intersectionLegs } from '../../city/semantics/links.js';
import { metricRoadWidths } from '../../city/mapgenerator-profiles.js';

const priorities={coastal:6,riverbank:6,main:5,major:4,minor:2,oneway:1};
const add=(a,b,scale=1)=>a.map((v,i)=>v+b[i]*scale);
const near=(a,b,t=.8)=>a.isWithinDistance(b,t);
const format=streets=>Object.fromEntries(Object.entries(streets).map(([kind,routes])=>[kind,routes.map(r=>r.getCoordinates())]));
const group=(routes,keys)=>Object.fromEntries(keys.map(kind=>[kind,routes.filter(r=>r.kind===kind).map(r=>r.shape)]));
const routeList=streets=>Object.entries(streets).flatMap(([kind,shapes])=>shapes.map((shape,index)=>({kind,index,shape,original:shape,key:kind+':'+index})));

function components(routes){
  const parents=routes.map((_,i)=>i),find=i=>parents[i]===i?i:(parents[i]=find(parents[i]));
  const indexed=routes.map((route,i)=>({...route,i})),nearby=spatialIndex(indexed,r=>r.shape);
  for(const r of indexed)for(const q of nearby(r.shape,.75))if(q.i>r.i&&near(r.shape,q.shape,.75))parents[find(q.i)]=find(r.i);
  const sizes=new Map(),lengths=new Map();parents.forEach((_,i)=>{const root=find(i);sizes.set(root,(sizes.get(root)??0)+1);lengths.set(root,(lengths.get(root)??0)+routes[i].shape.getLength());});
  return {components:sizes.size,largestComponentRoutes:Math.max(0,...sizes.values()),routeCount:routes.length,totalLength:[...lengths.values()].reduce((sum,n)=>sum+n,0),largestComponentLength:Math.max(0,...lengths.values())};
}

function contactsFor(routes,junctions){
  const measurements=routes.map(r=>measureRoad(r.shape.getCoordinates()));
  const contacts=routes.map(()=>[]);
  for(const junction of junctions){
    const events=junction.contacts??junction.legs,ids=[...new Set(events.map(e=>e.route))];
    for(const event of events){
      const station=measurements[event.route].project(event.at,event.step);
      if(!contacts[event.route].some(c=>c.junction===junction&&Math.abs(c.station-station)<.15))contacts[event.route].push({station,junction,others:ids.filter(id=>id!==event.route)});
    }
  }
  return {measurements,contacts};
}
const envelope=(junction,routes,widths)=>Math.max(2.5,...junction.legs.map(l=>(widths.get(routes[l.route].original)??metricRoadWidths[l.kind])/2+1.4));
export function inspectRoadNetwork(streets,junctions,widths=new Map()){
  const routes=routeList(streets),{measurements,contacts}=contactsFor(routes,junctions);
  const issues={closeJunctions:[],overlappingEnvelopes:[],acuteApproaches:[],duplicateApproaches:[],bearingInconsistencies:[],residualSegments:[]};
  const nodes=junctions.map((j,i)=>({id:i+1,j,shape:point(j.at),radius:envelope(j,routes,widths)}));
  const nearby=spatialIndex(nodes,n=>n.shape);
  let minimumSpacing=Infinity,minimumAngle=Infinity;
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++)minimumSpacing=Math.min(minimumSpacing,distance(nodes[i].j.at,nodes[j].j.at));
  for(const n of nodes){
    for(const other of nearby(n.shape,Math.max(40,n.radius+22))){
      if(other.id<=n.id)continue;
      const gap=distance(n.j.at,other.j.at),required=n.radius+other.radius;
      minimumSpacing=Math.min(minimumSpacing,gap);
      const record={junctions:[n.id,other.id],from:n.j.at,to:other.j.at,distance:gap,required};
      if(gap<required)issues.overlappingEnvelopes.push(record);
      if(gap<required+4&&n.j.legs.some(a=>other.j.legs.some(b=>a.route===b.route)))issues.closeJunctions.push(record);
    }
    const seen=new Set();
    for(const leg of n.j.legs){
      const key=leg.route+':'+leg.sign;
      if(seen.has(key))issues.duplicateApproaches.push({junction:n.id,at:n.j.at,route:leg.route,sign:leg.sign});
      seen.add(key);
      const route=measurements[leg.route],station=leg.station??route.project(leg.at,leg.step);
      const outward=route.frame(station+leg.sign*Math.min(3,leg.sign>0?route.length-station:station),leg.sign).direction;
      const difference=angle(leg.direction,outward);
      if(difference>30)issues.bearingInconsistencies.push({junction:n.id,at:n.j.at,route:leg.route,angle:difference});
    }
    for(let i=0;i<n.j.legs.length;i++)for(let j=i+1;j<n.j.legs.length;j++){
      const degrees=angle(n.j.legs[i].direction,n.j.legs[j].direction);
      minimumAngle=Math.min(minimumAngle,degrees);
      if(degrees<28)issues.acuteApproaches.push({junction:n.id,at:n.j.at,angle:degrees,routes:[n.j.legs[i].route,n.j.legs[j].route]});
    }
  }
  for(const [i,r] of routes.entries()){
    if(priorities[r.kind]>2||r.shape.isClosed())continue;
    const {length}=measurements[i],list=contacts[i];
    if(length<4&&list.length)issues.residualSegments.push({route:r.key,length,geometry:write(r.shape),reason:'short-route'});
    else for(const sign of [-1,1]){
      const tail=Math.min(...list.map(c=>sign>0?length-c.station:c.station));
      if(tail>.15&&tail<3.5)issues.residualSegments.push({route:r.key,length:tail,geometry:write(line(measurements[i].section(sign>0?length-tail:0,sign>0?length:tail))),reason:'terminal-tail'});
    }
  }
  return {junctionCount:junctions.length,minimumSpacing:Number.isFinite(minimumSpacing)?minimumSpacing:null,minimumApproachAngle:Number.isFinite(minimumAngle)?minimumAngle:null,
    ...components(routes),counts:Object.fromEntries(Object.entries(issues).map(([key,value])=>[key,value.length])),issues};
}

function bezier(a,b,c,d){
  const count=Math.max(6,Math.ceil((distance(a,b)+distance(b,c)+distance(c,d))/1.2));
  return Array.from({length:count+1},(_,i)=>{const t=i/count,s=1-t;return a.map((v,k)=>s*s*s*v+3*s*s*t*b[k]+3*s*t*t*c[k]+t*t*t*d[k]);});
}

export function refineRoadNetwork(streets,{surfaceIntegrity=false,bounds,water,protectedGround,radialConfigurations=new Map(),widths=new Map()}){
  const keys=Object.keys(streets),dry=subtract(bounds,water),original=routeList(streets);
  const beforeJunctions=intersectionLegs(format(streets),dry,.75).filter(j=>j.approaches.length>=3);
  const before=inspectRoadNetwork(streets,beforeJunctions,widths);
  let routes=original.map(r=>({...r})),repairs=[];
  const allowed=r=>priorities[r.kind]<=2&&!r.shape.isClosed()&&!radialConfigurations.has(r.original)&&intersection(r.shape,water).getLength()<.02;
  const inside=at=>bounds.getBoundary().distance(point(at))>2&&bounds.covers(point(at));
  const width=r=>widths.get(r.original)??metricRoadWidths[r.kind];
  function apply(r,next,reason,at,oldLocal,newLocal,target){
    if(!next||next.getLength()<4||!newLocal.isSimple())return false;
    if(intersection(newLocal,protectedGround).getLength()>intersection(oldLocal,protectedGround).getLength()+.04)return false;
    if(intersection(newLocal,water).getLength()>.04)return false;
    const old=r.shape;
    if(old.isSimple()&&!next.isSimple())return false;
    // Preserve local adjacency, and reject new connections or crossings of
    // already satisfactory streets outside the intended receiving road.
    for(const other of routes){
      if(other===r)continue;
      const was=near(old,other.shape),will=near(next,other.shape);
      if(was&&!will)return false;
      const sharedTarget=reason.startsWith("consolidate")&&near(other.shape,point(at),.75)&&subtract(intersection(newLocal,other.shape),point(at).buffer(.8)).isEmpty();
      if(!was&&will&&other!==target&&!sharedTarget)return false;
      if(other!==target&&!sharedTarget&&newLocal.intersects(other.shape)&&!oldLocal.intersects(other.shape))return false;
    }
    r.shape=next;
    repairs.push({reason,route:r.key,at,before:write(oldLocal),after:write(newLocal)});
    return true;
  }
  function snapshot(){
    const current=group(routes,keys),raw=intersectionLegs(format(current),dry,.75,'contacts');
    return {current,raw,...contactsFor(routes,raw)};
  }
  // Remove tiny residual routes that do not connect separate components.
  const initial=snapshot();
  for(const r of [...routes]){
    const i=original.findIndex(o=>o.key===r.key);
    if(!allowed(r)||r.shape.getLength()>3.5||!inside(initial.measurements[i].points[0])||!inside(initial.measurements[i].points.at(-1)))continue;
    const neighbors=routes.filter(q=>q!==r&&near(q.shape,r.shape));
    if(!neighbors.length)continue;
    const candidate=routes.filter(q=>q!==r);
    if(components(candidate).components>components(routes).components)continue;
    if(neighbors.length>1&&!neighbors.every(n=>neighbors.some(q=>q!==n&&near(q.shape,n.shape))))continue;
    routes=candidate;repairs.push({reason:'residual-short-route',route:r.key,at:initial.measurements[i].frame(r.shape.getLength()/2).at,before:write(r.shape),after:null});
  }
  if(surfaceIntegrity){
    for(const r of [...routes]){
      if(!allowed(r)||r.shape.getLength()>width(r)*5)continue;
      const others=routes.filter(q=>q!==r&&near(q.shape,r.shape));
      if(others.length!==1||priorities[others[0].kind]<=priorities[r.kind])continue;
      const receiver=others[0];
      if(!redundantBranch(r.shape,receiver.shape,width(r),width(receiver)))continue;
      const combined=surfaceBand(receiver.shape,-width(receiver)/2,width(receiver)/2);
      if(subtract(r.shape,combined).getLength()>width(r)*1.5)continue;
      routes=routes.filter(q=>q!==r);
      repairs.push({reason:'redundant-sliver',route:r.key,at:write(r.shape).coordinates[0],before:write(r.shape),after:null});
    }
  }
  // Trim overshoots and small return loops. Larger redundant tails are
  // considered first, so a straight receiving road is normally retained.
  for(let pass=0;pass<3;pass++){
    const {measurements,contacts}=snapshot(),proposals=[];
    for(const [i,r] of routes.entries()){
      if(!allowed(r))continue;
      const m=measurements[i];
      for(const sign of [-1,1]){
        const end=sign>0?m.points.at(-1):m.points[0];if(!inside(end))continue;
        if(surfaceIntegrity){
          const nearest=contacts[i].map(c=>({...c,tail:sign>0?m.length-c.station:c.station})).sort((a,b)=>a.tail-b.tail)[0];
          if(nearest&&nearest.tail>3.5&&nearest.tail<width(r)*2.5&&m.length-nearest.tail>width(r)){
            const targets=nearest.others.map(id=>routes[id]);
            const tail=line(m.section(sign>0?nearest.station:0,sign>0?m.length:nearest.station));
            const exposed=exposedTail(tail,targets.map(t=>surfaceBand(t.shape,-width(t)/2,width(t)/2)));
            if(exposed<width(r)*.85&&targets.every(t=>priorities[t.kind]>=priorities[r.kind])&&
              !near(tail,protectedGround,.3)&&!near(tail,water,.3)&&inside(end)&&bounds.getBoundary().distance(point(end))>width(r)){
              proposals.push({r,m,sign,first:nearest,repeats:false,score:nearest.tail,targets,exposed});
            }
          }
        }
        const nearEnd=contacts[i].map(c=>({...c,tail:sign>0?m.length-c.station:c.station})).filter(c=>c.tail<=Math.min(9,width(r)/2+4)).sort((a,b)=>b.tail-a.tail);
        const first=nearEnd[0];if(!first||first.tail<.15)continue;
        const repeats=nearEnd.some(c=>Math.abs(c.station-first.station)>.35&&c.others.some(id=>first.others.includes(id)));
        const residual=first.tail<=3.5&&!nearEnd.some(c=>c.tail<.15&&c.others.some(id=>!first.others.includes(id)));
        if(!repeats&&!residual)continue;
        if(nearEnd.some(c=>c.others.some(id=>!first.others.includes(id))))continue;
        proposals.push({r,m,sign,first,repeats,score:first.tail+(repeats?10:0),targets:first.others.map(id=>routes[id])});
      }
    }
    const changed=new Set();
    for(const {r,m,sign,first,targets,repeats,exposed} of proposals.sort((a,b)=>b.score-a.score||a.r.key.localeCompare(b.r.key))){
      if(changed.has(r))continue;
      const cut=m.frame(first.station).at,target=targets.find(t=>near(t.shape,point(cut),.8));
      if(!target)continue;
      const oldLocal=line(m.section(sign>0?first.station:0,sign>0?m.length:first.station));
      const points=sign>0?m.section(0,first.station):m.section(first.station,m.length);
      if(points.length<2)continue;
      const snapped=nearPoint(point(cut),target.shape)[1];points[sign>0?points.length-1:0]=snapped;
      if(apply(r,line(points),exposed!=null?'trim-exposed-tail':repeats?'trim-redundant-terminal-loop':'trim-residual-stub',cut,oldLocal,line([snapped,m.frame(first.station-sign*.05).at]),target))changed.add(r);
    }
    if(!changed.size)break;
  }

  // Realign a terminal over a short Hermite-like transition. Receiving axes,
  // bridges, coastlines and circumferential roads are protected.
  function adjust(r,m,sign,targetAt,receiver,receiverDirection,reason,maxMove){
    const end=sign>0?m.points.at(-1):m.points[0],reach=Math.min(16,m.length-4);
    if(reach<6||distance(end,targetAt)>maxMove)return false;
    const anchorStation=sign>0?m.length-reach:reach,anchor=m.frame(anchorStation,-sign);
    const approach=unit(delta(targetAt,anchor.at)),normal=[-receiverDirection[1],receiverDirection[0]];
    const tangent=dot(normal,approach)>0?normal:normal.map(v=>-v);
    const incoming=anchor.direction.map(v=>-v),scale=Math.min(reach,distance(anchor.at,targetAt))*.32;
    const curve=bezier(anchor.at,add(anchor.at,incoming,scale),add(targetAt,tangent,-scale),targetAt);
    const oldLocal=line(m.section(sign>0?anchorStation:0,sign>0?m.length:anchorStation));
    const newLocal=line(curve);
    if(!oldLocal.buffer(maxMove+1).covers(newLocal)||!newLocal.isSimple())return false;
    if(!subtract(intersection(newLocal,receiver.shape),point(targetAt).buffer(.25)).isEmpty())return false;
    const points=sign>0?[...m.section(0,anchorStation),...curve.slice(1)]:[...curve.reverse(),...m.section(anchorStation,m.length).slice(1)];
    return apply(r,line(points),reason,targetAt,oldLocal,newLocal,receiver);
  }
  for(let pass=0;pass<2;pass++){
    const {current,raw,measurements,contacts}=snapshot(),junctions=intersectionLegs(format(current),dry,.75,true);
    const changed=new Set(),proposals=[];
    for(const [i,r] of routes.entries()){
      if(!allowed(r))continue;
      const m=measurements[i];
      for(const sign of [-1,1]){
        const end=sign>0?m.points.at(-1):m.points[0];if(!inside(end))continue;
        const contact=contacts[i].filter(c=>(sign>0?m.length-c.station:c.station)<1.1).sort((a,b)=>distance(a.junction.at,end)-distance(b.junction.at,end))[0];
        if(!contact)continue;
        const receiverId=contact.others.sort((a,b)=>priorities[routes[b].kind]-priorities[routes[a].kind]||a-b)[0],receiver=routes[receiverId];
        if(!receiver||priorities[receiver.kind]<priorities[r.kind])continue;
        const actualJunction=junctions.find(j=>distance(j.at,contact.junction.at)<1.4&&j.legs.some(l=>l.route===i));
        // A split one-way route meeting its straight continuation is not a junction.
        // Only a receiving road with two real arms may steer a terminal approach.
        if(!actualJunction||![-1,1].every(sign=>actualJunction.legs.some(l=>l.route===receiverId&&l.sign===sign)))continue;
        const receiverContact=contacts[receiverId].find(c=>c.junction===contact.junction);
        if(!receiverContact)continue;
        const rm=measurements[receiverId],direction=rm.frame(receiverContact.station).direction;
        const incoming=m.frame(sign>0?m.length-1:1,sign).direction;
        const acute=Math.min(angle(incoming,direction),angle(incoming,direction.map(v=>-v)));
        // A nearby junction on the same receiver can absorb the lower-priority stem.
        const nearJunction=junctions.filter(j=>j.legs.some(l=>l.route===receiverId)&&!j.legs.some(l=>l.route===i)&&j.legs.length<=3&&distance(j.at,contact.junction.at)>1.5&&distance(j.at,contact.junction.at)<Math.min(8,width(receiver)/2+3))
          .sort((a,b)=>distance(a.at,end)-distance(b.at,end))[0];
        if(nearJunction&&actualJunction.legs.length===3){
          const leg=nearJunction.legs.find(l=>l.route===receiverId);
          const outward=unit(delta(m.frame(sign>0?m.length-Math.min(12,m.length):Math.min(12,m.length)).at,leg.at));
          const neighbors=nearJunction.legs.filter(l=>l.route!==receiverId);
          if(!neighbors.some(l=>angle(l.direction,outward)<35)){
            proposals.push({r,m,sign,at:leg.at,receiver,direction:rm.frame(leg.station).direction,reason:radialConfigurations.has(receiver.original)?'consolidate-radial-connection':'consolidate-close-junction',maxMove:8,lock:neighbors.map(l=>routes[l.route])});
            continue;
          }
        }
        // When a merged junction would have two stems entering on the same
        // side, slide a terminal along the unchanged receiving alignment only
        // if there is demonstrably more room at the new station.
        if(actualJunction.legs.length===3){
          const currentStation=receiverContact.station;
          const neighbors=junctions.filter(j=>j!==actualJunction).flatMap(j=>{
            const leg=j.legs.find(l=>l.route===receiverId);
            return leg?[{j,station:leg.station,radius:envelope(j,routes,widths)}]:[];
          });
          if(neighbors.length){
            const nearest=neighbors.reduce((best,n)=>Math.abs(n.station-currentStation)<Math.abs(best.station-currentStation)?n:best);
            const gap=Math.abs(nearest.station-currentStation),required=envelope(actualJunction,routes,widths)+nearest.radius;
            if(gap<required&&gap>1.5){
              const directionAway=Math.sign(currentStation-nearest.station),maxMove=8;
              const movement=Math.min(maxMove,Math.max(3,required+2-gap)),station=currentStation+directionAway*movement;
              if(station>2&&station<rm.length-2&&neighbors.every(n=>Math.abs(n.station-station)>=Math.min(required,Math.abs(n.station-currentStation)))&&
                Math.min(...neighbors.map(n=>Math.abs(n.station-station)))>=gap+2){
                const at=rm.frame(station).at;
                proposals.push({r,m,sign,at,receiver,direction:rm.frame(station).direction,reason:radialConfigurations.has(receiver.original)?'space-radial-connection':'separate-close-junction',maxMove,lock:nearest.j.legs.filter(l=>l.route!==receiverId).map(l=>routes[l.route])});
                continue;
              }
            }
          }
        }
        // Keep the same repair envelope for ordinary intersections. At a
        // very shallow terminal, consider only a physically overlapping throat.
        const shallowThroat=acute>=5&&acute<8&&
          Math.sin(acute*Math.PI/180)*Math.min(16,m.length-4)<width(receiver)/2;
        if((acute>=8||shallowThroat)&&acute<(radialConfigurations.has(receiver.original)?40:27)){
          proposals.push({r,m,sign,at:rm.frame(receiverContact.station).at,receiver,direction,reason:'improve-acute-approach',maxMove:4.5});
        }
      }
    }
    for(const p of proposals)if(!changed.has(p.r)&&!(p.lock??[]).some(r=>changed.has(r))&&near(p.receiver.shape,point(p.at),.1)&&adjust(p.r,p.m,p.sign,p.at,p.receiver,p.direction,p.reason,p.maxMove)){changed.add(p.r);for(const r of p.lock??[])changed.add(r);}
    if(!changed.size)break;
  }
  const afterStreets=group(routes,keys);
  const geometryWidths=new Map(routes.map(r=>[r.shape,width(r)]));
  const canonical=intersectionLegs(format(afterStreets),dry,.75,true);
  const after=inspectRoadNetwork(afterStreets,canonical,geometryWidths);
  const comparableBefore=inspectRoadNetwork(streets,intersectionLegs(format(streets),dry,.75,true),widths);
  // A disconnected graph is never accepted as an aesthetic improvement.
  if(after.components>before.components){
    return {streets,sourceShapes:new Map(original.map(r=>[r.shape,r.original])),diagnostics:{before,comparableBefore,after:inspectRoadNetwork(streets,intersectionLegs(format(streets),dry,.75,true),widths),repairs:[],repairCount:0,repairCounts:{},rejectedRepairs:repairs.length,reason:'connectivity-regression'}};
  }
  return {streets:afterStreets,sourceShapes:new Map(routes.map(r=>[r.shape,r.original])),diagnostics:{before,comparableBefore,after,repairs,repairCount:repairs.length,repairCounts:repairs.reduce((counts,r)=>{counts[r.reason]=(counts[r.reason]??0)+1;return counts;},{}),rejectedRepairs:0}};
}

// Lane IDs may legitimately be shared by opposite endpoints of one physical
// lane. Repeated use in the same role at a single junction is the defect.
export function inspectTrafficApproaches(traffic, lanes){
  let emptyApproaches=0,laneLessJunctions=0,unroutableJunctions=0,validMovements=0,compoundJunctions=0;
  const emptyApproachDetails=[],unroutableJunctionIds=[];

  let duplicateDirections=0,duplicateLaneRoles=0,bearingInconsistencies=0,shortApproaches=0;
  for(const junction of traffic){
    const roles=new Set();
    if(junction.members)compoundJunctions++;
    if(junction.approaches.every(a=>!a.incoming.length&&!a.outgoing.length))laneLessJunctions++;
    const valid=junction.movements?.filter(m=>m.status==='candidate').length??0;
    validMovements+=valid;
    if(!valid){unroutableJunctions++;unroutableJunctionIds.push(junction.id);}

    for(const [i,approach] of junction.approaches.entries()){
      if(!approach.incoming.length&&!approach.outgoing.length){
        emptyApproaches++;
        emptyApproachDetails.push({junction:junction.id,approach:approach.id,reason:approach.laneAssociation??'unavailable-in-export'});
      }
      if(approach.short)shortApproaches++;
      if(angle([Math.cos(approach.bearing),Math.sin(approach.bearing)],approach.outward)>15)bearingInconsistencies++;
      for(const other of junction.approaches.slice(i+1))if(angle(approach.outward,other.outward)<8)duplicateDirections++;
      for(const kind of ['incoming','outgoing'])for(const lane of approach[kind])if(lane.laneId){
        const key=kind+':'+lane.laneId;if(roles.has(key))duplicateLaneRoles++;roles.add(key);
      }
    }
  }
  return {junctions:traffic.length,duplicateDirections,duplicateLaneRoles,bearingInconsistencies,shortApproaches,
    emptyApproaches,emptyApproachDetails,laneLessJunctions,unroutableJunctions,unroutableJunctionIds,validMovements,compoundJunctions,
    ...(lanes&&{directedLaneNetwork:directedLaneNetwork(traffic,lanes)})};
}


// Lane sections remain distinct at a junction. Direct continuation is only
// allowed where the exposed centerlines actually meet at a section cut.
function directedLaneNetwork(traffic, lanes){
  const travel=lanes.filter(l=>l.direction&&(l.type==='travel'||l.type==='turn')).flatMap(lane=>
    lane.centerline.coordinates.map((part,index)=>({...lane,laneId:lane.id,id:lane.id+'@'+index,part,shape:line(part)})));
  const partsByLane=new Map();
  for(const lane of travel){
    if(!partsByLane.has(lane.laneId))partsByLane.set(lane.laneId,[]);
    partsByLane.get(lane.laneId).push(lane);
  }
  function associate(lane){
    const site=point(lane.at);
    const ranked=(partsByLane.get(lane.laneId)??[]).map(part=>({part,gap:part.shape.distance(site)}))
      .sort((a,b)=>a.gap-b.gap);
    return ranked[0]?.gap<=Math.min(.75,lane.width/2)?ranked[0].part.id:undefined;
  }
  const graph=new Map(travel.map(l=>[l.id,new Set()]));
  const reverse=new Map(travel.map(l=>[l.id,new Set()]));
  function connect(a,b){
    if(!graph.has(a)||!graph.has(b))return;
    graph.get(a).add(b);reverse.get(b).add(a);
  }
  const sections=new Map();
  for(const lane of travel){
    const key=lane.roadId+':'+lane.direction+':'+lane.start.toFixed(4);
    if(!sections.has(key))sections.set(key,[]);
    sections.get(key).push(lane);
  }
  const endpoints=l=>[l.part[0],l.part.at(-1)];
  for(const lane of travel)for(const next of sections.get(lane.roadId+':'+lane.direction+':'+lane.end.toFixed(4))??[]){
    if(next.key!==lane.key)continue;
    if(endpoints(lane).some(a=>endpoints(next).some(b=>distance(a,b)<.35))){
      if(lane.direction>0)connect(lane.id,next.id); else connect(next.id,lane.id);
    }
  }
  for(const j of traffic){
    const associations=new Map(j.approaches.flatMap(a=>[...a.incoming,...a.outgoing]).map(l=>[l.id,associate(l)]));
    for(const m of j.movements??[])if(m.status==='candidate')connect(associations.get(m.fromLaneId),associations.get(m.toLaneId));
  }
  const seen=new Set(),order=[];
  for(const id of graph.keys()){
    if(seen.has(id))continue;
    const stack=[[id,false]];
    while(stack.length){
      const [node,done]=stack.pop();
      if(done){order.push(node);continue;}
      if(seen.has(node))continue;
      seen.add(node);stack.push([node,true]);
      for(const out of graph.get(node))if(!seen.has(out))stack.push([out,false]);
    }
  }
  seen.clear();
  let strongComponents=0,largestStrongComponent=0;
  for(const id of order.reverse()){
    if(seen.has(id))continue;
    const stack=[id];let size=0;
    while(stack.length){
      const node=stack.pop();if(seen.has(node))continue;
      seen.add(node);size++;
      for(const previous of reverse.get(node))if(!seen.has(previous))stack.push(previous);
    }
    strongComponents++;largestStrongComponent=Math.max(size,largestStrongComponent);
  }
  return {lanes:partsByLane.size,laneComponents:travel.length,edges:[...graph.values()].reduce((sum,out)=>sum+out.size,0),
    isolatedLanes:[...graph.keys()].filter(id=>!graph.get(id).size&&!reverse.get(id).size).length,
    strongComponents,largestStrongComponent};
}
