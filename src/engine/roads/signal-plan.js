import {pedestrianSignalKey} from './signal-demand-key.js';
export {pedestrianSignalKey};
import {mounting} from './signal-dimensions.js';
import {bankFailure} from './pedestrian-signal-layout.js';
import { explainSignalDiagnostics } from './signal-inspection.js';
import { layOutPedestrianSignals } from './pedestrian-signal-layout.js';
// TASK-008 mounting dimensions, meters. Map coordinates are positive down.
const dot = (a,b) => a[0]*b[0]+a[1]*b[1];
const delta = (a,b) => [a[0]-b[0],a[1]-b[1]];
const add = (p,d,t) => [p[0]+d[0]*t,p[1]+d[1]*t];
const norm = v => Math.hypot(...v);
const distance = (a,b) => norm(delta(a,b));
const unit = v => v.map(x=>x/norm(v));
const normal = ([x,y]) => [-y,x];
const cross = (a,b) => a[0]*b[1]-a[1]*b[0];

const edgeEnds = edge => edge && [
  [edge.getStartPoint().getX(),edge.getStartPoint().getY()],
  [edge.getEndPoint().getX(),edge.getEndPoint().getY()]
];
const edgeKey = ends => ends.map(p=>p.join(',')).sort().join('/');

// Intersect equal setbacks at a real shared curb vertex. Keep the source
// edge and projection so the ordinary furniture installer can validate it.
export function cornerSites(first,second,curbs) {
  const edges=new Map();
  for (const s of curbs) {
    if (!s.edge) continue;
    const ends=edgeEnds(s.edge);
    edges.set(edgeKey(ends),{edge:s.edge,ends});
  }
  const list=[...edges.values()], result=[];
  for (let i=0;i<list.length;i++) for (let k=i+1;k<list.length;k++) {
    const a=list[i],b=list[k];
    if (!a.ends.some(p=>b.ends.some(q=>distance(p,q)<=.001))) continue;
    const da=delta(a.ends[1],a.ends[0]),db=delta(b.ends[1],b.ends[0]);
    const la=norm(da),lb=norm(db);
    if (la<.08||lb<.08) continue;
    const u=unit(da),v=unit(db),det=cross(u,v);
    if (Math.abs(det)<1e-8) continue;
    // Include the exact finite-edge endpoints as well as offset intersections.
    // A short curb segment can otherwise fall between the regular samples.
    for(const [edge,ends,axis] of [[a.edge,a.ends,u],[b.edge,b.ends,v]]) {
      for(const vertex of ends) {
        if(!a.ends.some(p=>distance(p,vertex)<=.001)||!b.ends.some(p=>distance(p,vertex)<=.001))continue;
        for(const setback of [.19,.30,.45,.65])for(const sign of [-1,1]) {
          const center=add(vertex,normal(axis),sign*setback);
          if(distance(center,first.curb)<=3.5&&distance(center,second.curb)<=3.5)
            result.push({center,edge,site:vertex,setback});
        }
      }
    }
    for (const setback of [.19,.30,.45,.65]) for (const sa of [-1,1]) for (const sb of [-1,1]) {
      const origin=add(a.ends[0],normal(u),sa*setback);
      const other=add(b.ends[0],normal(v),sb*setback);
      const t=cross(delta(other,origin),v)/det;
      const s=cross(delta(other,origin),u)/det;
      if (t<0||t>la||s<0||s>lb) continue;
      const center=add(origin,u,t);
      if (distance(center,first.curb)>3.5||distance(center,second.curb)>3.5) continue;
      result.push({center,edge:a.edge,site:add(a.ends[0],u,t),setback});
      result.push({center,edge:b.edge,site:add(b.ends[0],v,s),setback});
    }
  }
  return result;
}

function segmentGap(p,a,b) {
  const d=delta(b,a);
  const t=Math.min(1,Math.max(0,dot(delta(p,a),d)/(dot(d,d)||1)));
  return distance(p,add(a,d,t));
}

// Supports have finite thickness. Endpoint checks alone miss two arms
// crossing in their interiors. The lamp housings also extend past the beam.
const side = (a,b,p) => (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
function clashes([a,b],heads,post) {
  const [c,d]=post.arm;
  if (Math.abs(a[0]-c[0])+Math.abs(a[1]-c[1])>Math.SQRT2*(post.reach+12.7)) return false;
  if (side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0) return true;
  if (segmentGap(a,c,d)<.30 || segmentGap(c,a,b)<.30 || segmentGap(b,c,d)<=.16 || segmentGap(d,a,b)<=.16) return true;
  return heads.some(h=>post.heads.some(other=>distance(h.at,other.at)<.63));
}

function boundary(j,axis) {
  // Project the entire compound envelope, including its internal connectors.
  const points=[j.at];
  function collect(v) {
    if (!Array.isArray(v)) return;
    if (typeof v[0]==='number') points.push(v);
    else v.forEach(collect);
  }
  collect(j.envelope?.coordinates ?? j.envelope);
  for (const m of j.members??[]) collect(m.at??m);
  for (const leg of j.approaches) {
    const radius=Math.max(Math.abs(leg.left??0),Math.abs(leg.right??0));
    points.push(add(j.at,normal(leg.outward),radius),add(j.at,normal(leg.outward),-radius));
  }
  return Math.max(...points.map(p=>dot(delta(p,j.at),axis)));
}

function vehicleOptions(j,leg,sites,detailed=false,failures={},trace,local=[],landing) {
  const reject = (reason,site) => {
    failures[reason]=(failures[reason]??0)+1;
    trace?.({junctionId:j.id,approachId:leg.id,stage:detailed?'detailed':'coarse',at:site.center,reason});
  };
  const forward=leg.outward.map(v=>-v);
  const across=normal(forward);
  const limit=boundary(j,forward);
  const lanes=leg.incoming;
  // The receiving road may have fewer lanes. Project each upstream anchor
  // onto the common arm instead of indexing the receiving lane composition.
  const offsets=lanes.map(l=>dot(delta(l.at,j.at),across));
  const candidates=[];
  for (const site of sites(j.at,Math.max(18,limit+14),detailed)) {
    const rel=delta(site.center,j.at);
    const advance=dot(rel,forward);
    if (advance<limit+.15 || advance>limit+9) {reject('outside-far-side-range',site);continue;}
    const lateral=dot(rel,across);
    const gaps=offsets.map(x=>x-lateral);
    const sign=Math.sign(gaps[0]);
    const reach=Math.max(...gaps.map(Math.abs))+.30;
    if (reach>12) {reject('arm-exceeds-12m',site);continue;}
    if (gaps.some(g=>g*sign<.50)) {reject('pole-between-lanes',site);continue;}
    const direction=across.map(v=>v*sign);
    const heads=lanes.map((lane,i)=>({
      index:lane.index,laneIds:[lane.id],sourceLaneId:lane.laneId,
      at:add(site.center,across,gaps[i]),facing:leg.outward,target:lane.at,height:mounting.vehicleBottom
    }));
    if (heads.some((h,i)=>heads.slice(0,i).some(k=>distance(h.at,k.at)<.60))) {reject('lane-head-spacing',site);continue;}
    candidates.push({site,score:advance+reach*.22,direction,reach,heads});
  }
  for(const option of candidates) {
    const center=option.site.center;
    const fits=local.filter(t=>{
      return !bankFailure(t,center)&&(!landing||landing(t,center));
    });
    option.count=fits.length?1:0;
    if(fits.some(t=>t.direction==='diagonal'&&fits.filter(u=>
      u.crossingId===t.crossingId&&u.endIndex===t.endIndex).length===3))option.count=3;
    else if(fits.some(t=>fits.some(u=>u.crossingId!==t.crossingId&&
      Math.abs(dot(unit(delta(t.target,t.curb)),unit(delta(u.target,u.curb))))<=.94)))option.count=2;
  }
  return candidates.sort((a,b)=>b.count-a.count||a.score-b.score||
    a.site.center[0]-b.site.center[0]||a.site.center[1]-b.site.center[1]);
}

export const vehicleSignalKey = (junctionId,laneId) => [junctionId,laneId].join(':');

const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
function validRing(points) {
  const turn=(a,b,c)=>cross(delta(b,a),delta(c,a));
  const onSegment=(a,b,p)=>Math.abs(turn(a,b,p))<=1e-6&&
    p.every((v,i)=>v>=Math.min(a[i],b[i])-1e-6&&v<=Math.max(a[i],b[i])+1e-6);
  const intersects=(a,b,c,d)=>turn(a,b,c)*turn(a,b,d)<0&&turn(c,d,a)*turn(c,d,b)<0||
    onSegment(a,b,c)||onSegment(a,b,d)||onSegment(c,d,a)||onSegment(c,d,b);
  if(points.some((p,i)=>Math.abs(turn(p,points[(i+1)%4],points[(i+2)%4]))<=1e-6))return false;
  return !intersects(points[0],points[1],points[2],points[3])&&
    !intersects(points[1],points[2],points[3],points[0]);
}

// Demand comes from walking routes, even when no physical support can be placed.
export function pedestrianSignalTargets(crossings) {
  const targets=[],diagnostics=[];
  for(const crossing of crossings) {
    const {id,kind}=crossing,ends=Array.isArray(crossing.ends)?crossing.ends:[];
    let detail;
    if(kind==='scramble'&&ends.length!==4)detail='scramble-end-count';
    else if(kind!=='scramble'&&ends.length!==2)detail='unsupported-end-count';
    else if(ends.some(e=>!validPoint(e?.curb)))detail='missing-or-invalid-curb';
    else if(ends.some(e=>e.probe==null))detail='missing-probe';
    else if(ends.some(e=>!validPoint(e.probe)))detail='invalid-probe';
    else if(ends.some((e,i)=>ends.slice(i+1).some(other=>
      distance(e.curb,other.curb)<.3||distance(e.probe,other.probe)<.001)))detail='coincident-ends';
    else if(kind==='scramble'&&(!validRing(ends.map(e=>e.curb))||
      !validRing(ends.map(e=>e.probe))))detail='malformed-scramble-ring';
    if(detail) {
      diagnostics.push({reason:'ambiguous-crossing',detail,crossingId:id,endCount:ends.length,
        at:crossing.center??ends.find(e=>validPoint(e?.curb))?.curb});
      continue;
    }
    for(const [endIndex,end] of ends.entries()) {
      const destinations=kind==='scramble'
        ? [[(endIndex+1)%4,'lateral'],[(endIndex+3)%4,'lateral'],[(endIndex+2)%4,'diagonal']]
        : [[1-endIndex,'ordinary']];
      for(const [targetEndIndex,direction] of destinations) targets.push({
        crossingId:id,endIndex,targetEndIndex,direction,curb:end.curb,waiting:end.probe,
        target:ends[targetEndIndex].probe
      });
    }
  }
  return {targets,diagnostics};
}

// Compare directional demand with installed heads. Keep the two key spaces
// separate and report repeated assignments even when set coverage is complete.
export function compareSignalDemand(junctions,crossings,posts) {
  const pedestrian=pedestrianSignalTargets(crossings);
  const approaches=new Map();
  const requiredVehicles=[];
  for(const j of junctions)for(const a of j.approaches) {
    approaches.set(a.id,j.id);
    for(const lane of a.incoming)if(!lane.type||lane.type==='travel'||lane.type==='turn')
      requiredVehicles.push(vehicleSignalKey(j.id,lane.id));
  }
  const assignedVehicles=[],assignedPedestrians=[];
  for(const post of posts) {
    const junctionId=post.junctionId??approaches.get(post.approachId);
    for(const head of post.heads??[])for(const laneId of head.laneIds??[])
      assignedVehicles.push(vehicleSignalKey(junctionId,laneId));
    for(const head of post.pedestrianHeads??[])
      assignedPedestrians.push(pedestrianSignalKey(head.crossingId,head.endIndex,head.targetEndIndex));
  }
  function compare(required,assigned) {
    const counts=new Map();
    for(const key of assigned)counts.set(key,(counts.get(key)??0)+1);
    const expected=new Set(required),actual=new Set(counts.keys());
    return {required:[...expected],assigned:[...actual],
      missing:[...expected].filter(k=>!actual.has(k)),unexpected:[...actual].filter(k=>!expected.has(k)),
      duplicates:[...counts].filter(([,count])=>count>1).map(([key,count])=>({key,count}))};
  }
  return {
    vehicles:compare(requiredVehicles,assignedVehicles),
    pedestrians:compare(pedestrian.targets.map(t=>pedestrianSignalKey(t.crossingId,t.endIndex,t.targetEndIndex)),assignedPedestrians),
    diagnostics:pedestrian.diagnostics
  };
}

export function planSignals(junctions,crossings,{sites,install,probe,visible,trace,landing}) {
  const diagnostics=[],posts=[],trafficSignals=[];
  const crossingById=new Map(crossings.map(c=>[c.id,c]));
  const report=(reason,at,ids)=>diagnostics.push({reason,at,...ids});
  const {targets,diagnostics:invalid}=pedestrianSignalTargets(crossings);
  diagnostics.push(...invalid);
  function commit(site,junction,role) {
    const item=install(site,junction,role);
    if (!item) return;
    const post={poleId:item.id,pole:item.center,role,pedestrianHeads:[]};
    posts.push(post);
    return post;
  }

  const vehicleArms=[];
  for (const j of junctions) {
    const local=targets.filter(t=>distance(t.curb,j.at)<25);
    j.signals=[];
    for (const leg of j.approaches) {
      if (!leg.incoming.length) continue;
      let assigned=false;
      const failures={};
      for (const detailed of [false,true]) {
        const options=vehicleOptions(j,leg,sites,detailed,failures,trace,local,landing);
        if(!options.length&&!Object.keys(failures).length)failures['no-curb-sites']=1;
        for (const option of options) {
          const {site,heads,direction,reach}=option;
          const tip=add(site.center,direction,reach);
          if (vehicleArms.some(p=>clashes([site.center,tip],heads,p))) {
            failures['arm-conflict']=(failures['arm-conflict']??0)+1;
            trace?.({junctionId:j.id,approachId:leg.id,at:site.center,reason:'arm-conflict'});
            continue;
          }
          const post=commit(site,j.at,'vehicle');
          if (!post) {
            failures['ground-or-clearance']=(failures['ground-or-clearance']??0)+1;
            trace?.({junctionId:j.id,approachId:leg.id,at:site.center,reason:'ground-or-clearance'});
            continue;
          }
          Object.assign(post,{arm:[post.pole,tip],armDirection:direction,reach,
            status:'candidate',approachId:leg.id,placement:'far-side',heads});
          vehicleArms.push(post);
          j.signals.push(post);
          assigned=true;
          break;
        }
        if (assigned) break;
      }
      if (!assigned) report('no-safe-far-side',j.at,{junctionId:j.id,approachId:leg.id,laneIds:leg.incoming.map(l=>l.id),searchFailures:failures});
    }
    if (j.signals.length) trafficSignals.push({id:j.id,junction:j.at,poleIds:j.signals.map(s=>s.poleId)});
  }
  const pedestrianLayout=layOutPedestrianSignals({targets,crossingById,posts,sites,probe,install,landing,cornerSites,trace});
  const {pedestrianHeads,served,rejectedPoles,failures}=pedestrianLayout;
  for(const t of targets) if(!served.has(pedestrianSignalKey(t.crossingId,t.endIndex,t.targetEndIndex))) report('no-safe-landing',t.curb,{
    crossingId:t.crossingId,endIndex:t.endIndex,
    targetEndIndex:t.targetEndIndex,detail:failures.get(t)??"no-curb-sites",
    rejectedPoles:[...(rejectedPoles.get(t)??[])].map(([poleId,reason])=>({poleId,reason}))
  });
  const missing=targets.filter(t=>!served.has(pedestrianSignalKey(t.crossingId,t.endIndex,t.targetEndIndex)));
  const completeEnds=new Set(targets.map(t=>t.crossingId+":"+t.endIndex));
  for(const t of missing)completeEnds.delete(t.crossingId+":"+t.endIndex);
  const coverage = {
    requiredDirections:targets.length,assignedDirections:served.size,
    unservedDirections:missing.map(t=>pedestrianSignalKey(t.crossingId,t.endIndex,t.targetEndIndex)),
    supportsByRole:Object.fromEntries([...new Set(posts.map(p=>p.role))].map(role=>[role,posts.filter(p=>p.role===role).length])),
    vehicleLanes: junctions.reduce((n,j)=>n+j.approaches.reduce((k,a)=>k+a.incoming.length,0),0),
    assignedVehicleLanes: posts.reduce((n,p)=>n+(p.heads?.length??0),0),
    crossingEnds: crossings.reduce((n,c)=>n+c.ends.length,0),
    assignedCrossingEnds: completeEnds.size,
  };
  coverage.complete = coverage.vehicleLanes===coverage.assignedVehicleLanes &&
    coverage.crossingEnds===coverage.assignedCrossingEnds && diagnostics.length===0;
  const poleRejections=[...rejectedPoles].map(([t,poles])=>({
    crossingId:t.crossingId,endIndex:t.endIndex,targetEndIndex:t.targetEndIndex,
    poles:[...poles].map(([poleId,reason])=>({poleId,reason}))
  }));
  return {trafficSignals,signalPlan:explainSignalDiagnostics({
    version:2,posts,pedestrianHeads,diagnostics,coverage,poleRejections
  },junctions,crossings)};
}
