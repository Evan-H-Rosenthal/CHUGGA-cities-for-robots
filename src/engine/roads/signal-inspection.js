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
      const conflict=find(ray,.04).find(o=>!(o.kind==='trafficLight'&&o.id===post.poleId) &&
        (o.occupiedShape??o.shape).isWithinDistance(ray,.04));
      const occluder=nearby(ray,.35).find(p=>p!==post && (
        pathDistance(p.pole,head.at,head.target)<.16 ||
        p.pedestrianHeads.some(h=>h.height<=head.height && pathDistance(h.at,head.at,head.target)<.34)));
      if (conflict||occluder) issues.push({reason:'sightline-review',crossingId:head.crossingId,
        endIndex:head.endIndex,poleId:post.poleId,at:head.at,obstacle:conflict?.kind??'post',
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
      for(const h of p.pedestrianHeads) entries.set('end:'+h.crossingId+':'+h.endIndex,{point:h.curb,pole:p.pole});
    }
    return entries;
  }
  const a=byTarget(before), b=byTarget(after);
  const changes=[];
  for(const id of new Set([...a.keys(),...b.keys()])) {
    const from=a.get(id),to=b.get(id);
    if (!from||!to||gap(from.point,to.point)>.001) changes.push({id,reason:'input-or-coverage',from,to});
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
