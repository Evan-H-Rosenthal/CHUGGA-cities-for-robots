// Conservative static review. Keep placement and review separate so that a
// later obstacle is reported against the original demand rather than erased.
import { spatialIndex, line, point } from '../geometry/geometry.js';

const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function pathDistance(p,start,end) {
  const x=end[0]-start[0],y=end[1]-start[1];
  const t=Math.max(0,Math.min(1,((p[0]-start[0])*x+(p[1]-start[1])*y)/(x*x+y*y||1)));
  return gap(p,[start[0]+t*x,start[1]+t*y]);
}

export function inspectMounts(plan,buildings=[],furniture=[]) {
  const issues=[];
  const obstacles=[...buildings,...furniture].filter(o=>o.shape);
  const find=spatialIndex(obstacles,o=>o.occupiedShape??o.shape);
  const nearby=spatialIndex(plan.posts,p=>p.arm?line(p.arm):point(p.pole));
  for(const post of plan.posts){
    for(const head of post.pedestrianHeads){
      const ray=line([head.at,head.target]);
      const conflict=find(ray,.04).find(o=>!(o.id===post.poleId) &&
        (o.occupiedShape??o.shape).isWithinDistance(ray,.04));
      const occluder=nearby(ray,.35).find(p=>p!==post && (
        pathDistance(p.pole,head.at,head.target)<.16 ||
        p.pedestrianHeads.some(h=>h.height<=head.height && pathDistance(h.at,head.at,head.target)<.34)));
      if (conflict||occluder) issues.push({reason:'sightline-review',advisory:true,crossingId:head.crossingId,
        endIndex:head.endIndex,targetEndIndex:head.targetEndIndex,poleId:post.poleId,at:head.at,obstacle:conflict?.kind??'post',
        obstructionId:conflict?.id??occluder?.poleId});
    }
    if (!post.arm) continue;
    const arm=line(post.arm);
    for (const h of post.heads) {
      const ray=line([h.at,h.target]);
      const blocker=nearby(ray,.15).find(other=>pathDistance(other.pole,h.at,h.target)<.15);
      if (blocker) issues.push({reason:'vehicle-sightline-review',poleId:post.poleId,at:h.at,
        laneIds:h.laneIds,obstructionId:blocker.poleId});
    }
    for (const other of nearby(arm,.45)) {
      if (!other.arm||other.poleId<=post.poleId) continue;
      const otherArm=line(other.arm);
      if (arm.isWithinDistance(otherArm,.16) ||
          post.heads.some(a=>other.heads.some(b=>gap(a.at,b.at)<.63))) {
        issues.push({reason:'arm-clearance-review',at:post.pole,poleId:post.poleId,
          otherPoleId:other.poleId,approachId:post.approachId});
      }
    }
  }
  return issues;
}

// IDs are local to a stage. Compare the same lane or landing only if its
// coordinates and target agree, even if the support numbering changed.
export function comparePlans(before,after) {
  function byTarget(plan) {
    const entries=new Map();
    for(const p of plan.posts) {
      for(const head of p.heads??[]) entries.set('lane:'+head.laneIds[0],{point:head.target,pole:p.pole});
      for(const h of p.pedestrianHeads) entries.set('end:'+h.crossingId+':'+h.endIndex+(h.targetEndIndex==null?'':':'+h.targetEndIndex),{point:h.curb,target:h.target,pole:p.pole,hostKind:p.hostKind??p.role,furnitureId:p.furnitureId??p.poleId});
    }
    return entries;
  }
  const a=byTarget(before), b=byTarget(after);
  const changes=[];
  for(const id of new Set([...a.keys(),...b.keys()])) {
    const from=a.get(id),to=b.get(id);
    if (!from||!to||gap(from.point,to.point)>.001 || (from.target&&to.target&&gap(from.target,to.target)>.001)) changes.push({id,reason:'input-or-coverage',from,to});
    else if(gap(from.pole,to.pole)>.001) changes.push({id,reason:'different-support',from,to});
  }
  return changes;
}


// Failed sites stay inspectable even when no physical support can be installed.
export function markSignalAnomalies(plan) {
  plan.anomalies = plan.diagnostics.map((diagnostic,index)=>({
    ...diagnostic, id:'signal-anomaly-'+(index+1), status:'anomalous',
    physicalSupport: diagnostic.poleId !== undefined,
  }));
  const flagged = new Set(plan.anomalies.map(a=>a.poleId).filter(id=>id!==undefined));
  for (const post of plan.posts) {
    if (flagged.has(post.poleId)) post.status='anomalous';
  }
  return plan;
}

// Resolve a diagnostic against the actual demand, keeping isolated crossings
// independent of nearby junctions. Only missing-demand messages can go stale.
export function explainSignalDiagnostics(plan, junctions, crossings) {
  const junctionById = new Map(junctions.map(j=>[j.id,j]));
  const approachJunction = new Map(junctions.flatMap(j=>j.approaches.map(a=>[a.id,j])));
  const crossingById = new Map(crossings.map(c=>[c.id,c]));
  const postById = new Map(plan.posts.map(p=>[p.poleId,p]));
  const lanePosts = new Map();
  const endPosts = new Map();
  for (const post of plan.posts) {
    for (const head of post.heads??[]) for (const id of head.laneIds) lanePosts.set(id,post.poleId);
    for (const head of post.pedestrianHeads??[]) endPosts.set(head.crossingId+':'+head.endIndex,post.poleId);
  }
  const issues=plan.diagnostics;
  const isMissing=d=>d.reason==='no-safe-far-side'||d.reason==='no-safe-landing';
  function served(d) {
    if (d.reason==='no-safe-far-side') {
      const approach=junctionById.get(d.junctionId)?.approaches.find(a=>a.id===d.approachId);
      return !!approach?.incoming.length && approach.incoming.every(l=>d.laneIds?.includes(l.id)&&lanePosts.has(l.id));
    }
    if (d.reason==='no-safe-landing') {
      if(d.targetEndIndex!=null)return plan.pedestrianHeads?.some(h=>h.crossingId===d.crossingId&&
        h.endIndex===d.endIndex&&h.targetEndIndex===d.targetEndIndex);
      const end=crossingById.get(d.crossingId)?.ends?.[d.endIndex];
      return !!end && endPosts.has(d.crossingId+':'+d.endIndex);
    }
    return false;
  }
  function overlaps(a,b) {
    const assignedPoles=new Set([
      ...(a.laneIds??[]).map(id=>lanePosts.get(id)),
      endPosts.get(a.crossingId+':'+a.endIndex)
    ].filter(id=>id!=null));
    return (a.poleId!=null && a.poleId===b.poleId) ||
      assignedPoles.has(b.poleId) || assignedPoles.has(b.otherPoleId) ||
      (a.approachId!=null && a.approachId===b.approachId) ||
      (a.laneIds??[]).some(id=>(b.laneIds??[]).includes(id)) ||
      (a.crossingId!=null && a.crossingId===b.crossingId &&
        (a.endIndex==null||b.endIndex==null||a.endIndex===b.endIndex));
  }
  const warnings=issues.filter(d=>!isMissing(d));
  plan.diagnostics=issues.filter(d=>!isMissing(d)||!served(d)||warnings.some(w=>overlaps(d,w)));
  for (const d of plan.diagnostics) {
    const crossing=crossingById.get(d.crossingId);
    const coord=crossing?.junction;
    const matches=Array.isArray(coord) ? junctions.filter(j=>gap(j.at,coord)<=.001) : [];
    const post=postById.get(d.poleId);
    const junction=junctionById.get(d.junctionId) ?? approachJunction.get(d.approachId??post?.approachId) ??
      (matches.length===1?matches[0]:undefined);
    const approach=junction?.approaches.find(a=>a.id===(d.approachId??post?.approachId));
    const laneIds=d.laneIds??(approach?.incoming.map(l=>l.id)??[]);
    const end=crossing?.ends?.[d.endIndex];
    const target=crossing?.ends?.[d.targetEndIndex ?? (1-d.endIndex)]?.probe;
    const installed=d.poleId!=null ? !!post : d.reason==='no-safe-far-side'
      ? laneIds.length>0 && laneIds.every(id=>lanePosts.has(id))
      : d.reason==='no-safe-landing' ? (d.targetEndIndex==null ? endPosts.has(d.crossingId+':'+d.endIndex) : served(d)) : false;
    d.context={
      junctionId:junction?.id, approachId:approach?.id, crossingId:crossing?.id,
      endIndex:d.endIndex, targetEndIndex:d.targetEndIndex, installed, laneIds,
      lanePaths:(approach?.incoming??[]).filter(l=>laneIds.includes(l.id))
        .map(l=>({id:l.id,from:l.arrowAt??l.at,to:l.at,installed:lanePosts.has(l.id),poleId:lanePosts.get(l.id)})),
      ...(end&&{curb:end.curb,waiting:end.probe,target}),
      ...(post&&{pole:post.pole})
    };
  }
  if (plan.coverage) plan.coverage.complete=plan.coverage.vehicleLanes===plan.coverage.assignedVehicleLanes &&
    plan.coverage.crossingEnds===plan.coverage.assignedCrossingEnds && plan.diagnostics.length===0;
  return markSignalAnomalies(plan);
}
