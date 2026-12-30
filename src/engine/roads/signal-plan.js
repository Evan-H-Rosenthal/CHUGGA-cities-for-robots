import { explainSignalDiagnostics } from './signal-inspection.js';
// TASK-008 mounting dimensions, meters. Map coordinates are positive down.
const dot = (a,b) => a[0]*b[0]+a[1]*b[1];
const delta = (a,b) => [a[0]-b[0],a[1]-b[1]];
const add = (p,d,t) => [p[0]+d[0]*t,p[1]+d[1]*t];
const norm = v => Math.hypot(...v);
const distance = (a,b) => norm(delta(a,b));
const unit = v => v.map(x=>x/norm(v));
const normal = ([x,y]) => [-y,x];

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

function vehicleOptions(j,leg,sites,detailed=false,failures={},trace) {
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
      at:add(site.center,across,gaps[i]),facing:leg.outward,target:lane.at,height:4.87
    }));
    if (heads.some((h,i)=>heads.slice(0,i).some(k=>distance(h.at,k.at)<.60))) {reject('lane-head-spacing',site);continue;}
    candidates.push({site,score:advance+reach*.22,direction,reach,heads});
  }
  return candidates.sort((a,b)=>a.score-b.score);
}

export function planSignals(junctions,crossings,{sites,install,visible,trace}) {
  const diagnostics=[],posts=[],trafficSignals=[],pedestrianHeads=[];
  const report=(reason,at,ids)=>diagnostics.push({reason,at,...ids});
  const targets=[];
  for (const crossing of crossings) {
    const {id,ends,kind}=crossing;
    if (kind==='scramble'||ends.length!==2||ends.some(e=>!e.curb||!e.probe)||distance(ends[0].curb,ends[1].curb)<.3) {
      report('ambiguous-crossing',crossing.center,{crossingId:id,endCount:ends.length});
      continue;
    }
    for (const [endIndex,end] of ends.entries()) {
      const other=ends[1-endIndex];
      targets.push({crossingId:id,endIndex,curb:end.curb,waiting:end.probe,target:other.probe});
    }
  }
  function commit(site,junction,role) {
    const item=install(site,junction,role);
    if (!item) return;
    const post={poleId:item.id,pole:item.center,role,pedestrianHeads:[]};
    posts.push(post);
    return post;
  }
  const vehicleArms=[];
  for (const j of junctions) {
    j.signals=[];
    for (const leg of j.approaches) {
      if (!leg.incoming.length) continue;
      let assigned=false;
      const failures={};
      for (const detailed of [false,true]) {
        const options=vehicleOptions(j,leg,sites,detailed,failures,trace);
        // Prefer a corner that also has a crossing demand.
        const nearby=targets.filter(t=>distance(t.curb,j.at)<25);
        for (const option of options) {
          if (nearby.some(t=>distance(t.curb,option.site.center)<2.45)) option.score-=1;
        }
        for (const option of options.sort((a,b)=>a.score-b.score)) {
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
  function mount(t,pole,others,reportFailure=false) {
    const reject=reason=>{
      if (reportFailure) trace?.({crossingId:t.crossingId,endIndex:t.endIndex,at:pole,reason});
    };
    const toward=delta(t.target,t.curb);
    const offset=delta(pole,t.curb);
    const depth=-dot(offset,unit(toward));
    if (depth<-.02 || depth>1.65 || norm(offset)>2.45 || norm(offset)>=norm(toward)/2) return reject('landing-depth-or-distance');
    const facing=unit(delta(t.target,pole));
    if (dot(facing,unit(toward))<.94) return reject('facing');
    const at=add(pole,facing,.55);
    if (distance(at,t.target)<.65 || !visible(at,t.target) || posts.some(p=>p.pole!==pole && segmentGap(p.pole,at,t.target)<.16)) return reject('visibility');
    // Vertical separation exceeds the .666 housing height. A lower
    // display can obscure a stacked head when both look down the same road.
    if (others.some(h=>dot(h.facing,facing)>.94)) return reject('head-separation');
    const height=others.length?2.55:1.85;
    return {...t,at,height,facing,eyeHeight:.64};
  }
  // Allocate shared sockets in nearest-pair order, then serve remaining ends.
  const served=new Set();
  function share(pool) {
    const pairs=[];
    for (const t of targets) {
      if (served.has(t)) continue;
      for (const p of pool) {
        const gap=distance(p.pole,t.curb);
        if (gap<=2.45) pairs.push({p,t,gap});
      }
    }
    for (const {p,t} of pairs.sort((a,b)=>a.gap-b.gap)) {
      if (served.has(t)||p.pedestrianHeads.length>=2) continue;
      const head=mount(t,p.pole,p.pedestrianHeads);
      if (head) assign(p,t,head);
    }
  }
  function assign(p,t,head) {
    head.poleId=p.poleId;
    p.pedestrianHeads.push(head);
    pedestrianHeads.push(head);
    served.add(t);
  }
  share(posts);
  for (const t of targets) {
    if (served.has(t)) continue;
    for (const detailed of [false,true]) {
    for (const site of sites(t.curb,2.45,detailed)) {
      const head=mount(t,site.center,[],true);
      if (!head) continue;
      const p=commit(site,undefined,'pedestrian');
      if (!p) { trace?.({crossingId:t.crossingId,endIndex:t.endIndex,at:site.center,reason:'ground-or-clearance'}); continue; }
      assign(p,t,head);
      share([p]);
      break;
    }
    if (served.has(t)) break;
    }
    if (!served.has(t)) report('no-safe-landing',t.curb,{crossingId:t.crossingId,endIndex:t.endIndex});
  }
  const coverage = {
    vehicleLanes: junctions.reduce((n,j)=>n+j.approaches.reduce((k,a)=>k+a.incoming.length,0),0),
    assignedVehicleLanes: posts.reduce((n,p)=>n+(p.heads?.length??0),0),
    crossingEnds: crossings.reduce((n,c)=>n+c.ends.length,0),
    assignedCrossingEnds: pedestrianHeads.length,
  };
  coverage.complete = coverage.vehicleLanes===coverage.assignedVehicleLanes &&
    coverage.crossingEnds===coverage.assignedCrossingEnds && diagnostics.length===0;
  return {trafficSignals,signalPlan:explainSignalDiagnostics({version:1,posts,pedestrianHeads,diagnostics,coverage},junctions,crossings)};
}
