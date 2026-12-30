import {pedestrianSignalKey} from './signal-demand-key.js';
import {mounting} from './signal-dimensions.js';

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const delta=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const unit=v=>v.map(x=>x/Math.hypot(...v));
const offset=(a,v,d)=>[a[0]+v[0]*d,a[1]+v[1]*d];
const order=(a,b)=>a.crossingId-b.crossingId||a.endIndex-b.endIndex;
const key=t=>pedestrianSignalKey(t.crossingId,t.endIndex,t.targetEndIndex);
const radius=3.5;
function gap(p,a,b) {
  const v=delta(b,a);
  return distance(p,offset(a,v,Math.max(0,Math.min(1,dot(delta(p,a),v)/(dot(v,v)||1)))));
}

export function bankFailure(t,p,opposite) {
  if(distance(p,t.curb)>radius)return 'landing-distance';
  if(dot(delta(p,t.curb),unit(delta(t.target,t.curb)))>.02)return 'waiting-bank';
  if(distance(p,t.curb)>=distance(p,opposite??t.target))return 'opposite-bank';
}

// Index fixed vehicle rays once and add each committed base to its own cell.
function supportIndex(posts) {
  const cells=new Map();
  const cell=p=>p.map(x=>Math.floor(x/4));
  function visit(a,b,fn) {
    const [x,y]=cell(a),[u,v]=cell(b);
    for(let i=Math.min(x,u);i<=Math.max(x,u);i++)
      for(let j=Math.min(y,v);j<=Math.max(y,v);j++){
        const id=i+','+j;
        if(!cells.has(id))cells.set(id,{bases:[],rays:[]});
        fn(cells.get(id));
      }
  }
  function insert(p) {
    visit(p.pole,p.pole,c=>c.bases.push(p));
    for(const h of p.heads??[])visit(h.at,h.target,c=>c.rays.push(h));
  }
  posts.forEach(insert);
  function collect(points) {
    const bases=new Set(),rays=new Set();
    for(const at of points)visit(offset(at,[1,1],-4),offset(at,[1,1],4),c=>{
      c.bases.forEach(p=>bases.add(p));
      c.rays.forEach(h=>rays.add(h));
    });
    return {bases:[...bases],rays:[...rays]};
  }
  return {insert,collect};
}

export function layOutPedestrianSignals({targets,crossingById,posts,sites,probe,install,cornerSites,trace,landing=()=>true}) {
  const pedestrianHeads=[],served=new Set(),rejectedPoles=new Map(),failures=new Map();
  const index=supportIndex(posts),groups=new Map();
  const junction=t=>crossingById.get(t.crossingId)?.junction;
  function sameCorner(a,b) {
    if(a.crossingId===b.crossingId||distance(a.curb,b.curb)>4.9)return false;
    if(junction(a)&&junction(b)&&distance(junction(a),junction(b))>.001)return false;
    return Math.abs(dot(unit(delta(a.target,a.curb)),unit(delta(b.target,b.curb))))<=.94;
  }
  for(const t of targets) {
    const id=junction(t)?.join(',')??'isolated';
    if(!groups.has(id))groups.set(id,new Map());
    const ends=groups.get(id),bank=t.crossingId+':'+t.endIndex;
    if(!ends.has(bank))ends.set(bank,[]);
    ends.get(bank).push(t);
  }
  for(const ends of groups.values()) {
    const pending=new Set([...ends.values()].sort((a,b)=>order(a[0],b[0])));
    for(const first of pending) {
      pending.delete(first);
      const a=first[0],scramble=first.length===3;
      const partner=!scramble&&[...pending].filter(b=>b.length===1&&sameCorner(a,b[0]))
        .sort(([x],[y])=>distance(a.curb,x.curb)-distance(a.curb,y.curb)||order(x,y))[0];
      if(partner)pending.delete(partner);
      const group=first.concat(partner||[]);
      const {bases,rays}=index.collect(group.map(t=>t.curb));
      const cache=new Map();
      function reject(t,reason,p) {
        failures.set(t,reason);
        if(p) {
          if(!rejectedPoles.has(t))rejectedPoles.set(t,new Map());
          rejectedPoles.get(t).set(p.poleId,reason);
        }
        trace?.({crossingId:t.crossingId,endIndex:t.endIndex,targetEndIndex:t.targetEndIndex,
          poleId:p?.poleId,reason});
      }
      function compatible(ts,center,post) {
        const existing=post?.pedestrianHeads??[];
        if(existing.some(h=>ts.some(t=>!sameCorner(h,t))))return "different-corner";
        if(existing.length+ts.length>(scramble?3:2))return 'capacity';
        for(const t of ts) {
          const opposite=crossingById.get(t.crossingId)?.ends?.[t.targetEndIndex]?.curb;
          const reason=bankFailure(t,center,opposite);
          if(reason)return reason;
          if(!landing(t,center))return 'different-landing';
        }
        const top=mounting.bottoms[existing.length+ts.length-1]+mounting.housing;
        if(post?.arm && top>mounting.armBottom)return 'arm-clearance';
        if(post?.height!=null&&post.role!=='pedestrian'&&top>post.height)return 'collar-height';
        for(const [i,t] of ts.entries()) {
          const at=offset(center,unit(delta(t.target,t.curb)),mounting.projection);
          const bottom=mounting.bottoms[existing.length+i];
          for(const other of bases) {
            if(other===post)continue;
            if(distance(at,other.pole)<mounting.diameter/2+mounting.housing/2)return 'housing-to-pole';
            if(other.pedestrianHeads.some(h=>Math.abs(h.height-bottom)<mounting.housing&&
              distance(h.at,at)<mounting.housing))return 'housing-conflict';
          }
        }
        return undefined;
      }
      function commit(ts,p) {
        for(const t of ts) {
          const facing=unit(delta(t.target,t.curb));
          const height=mounting.bottoms[p.pedestrianHeads.length];
          const head={...t,poleId:p.poleId,facing,at:offset(p.pole,facing,mounting.projection),height,eyeHeight:.64};
          p.pedestrianHeads.push(head);
          pedestrianHeads.push(head);
          served.add(key(t));
          if(p.role==='pedestrian')p.height=height+mounting.housing+.1;
        }
      }
      function rank(ts,center,role,id) {
        const gaps=ts.map(t=>distance(t.curb,center));
        return [role==='vehicle'?0:role==='streetlight'?1:2,Math.max(...gaps),
          gaps.reduce((x,y)=>x+y,0),id??center[0],center[1]];
      }
      function compare(x,y) {
        for(let i=0;i<x.rank.length;i++)if(x.rank[i]!==y.rank[i])return x.rank[i]-y.rank[i];
        return 0;
      }
      function reuse(ts) {
        const options=[];
        for(const p of bases) {
          if(!ts.some(t=>distance(t.curb,p.pole)<=radius))continue;
          const reason=compatible(ts,p.pole,p);
          if(reason)for(const t of ts)reject(t,reason,p);
          else options.push({p,rank:rank(ts,p.pole,p.role,p.poleId)});
        }
        if(!options.length)return false;
        commit(ts,options.sort(compare)[0].p);
        return true;
      }
      function create(ts) {
        const tried=new Set();
        for(const detailed of [false,true]) {
          const samples=ts.flatMap(t=>{
            const id=t.curb.join(',')+'/'+detailed;
            if(!cache.has(id))cache.set(id,sites(t.curb,radius,detailed));
            return cache.get(id);
          });
          const options=ts.length===2?[...samples,...cornerSites(...ts,samples)]:samples;
          const ranked=options.map(site=>({site,rank:rank(ts,site.center)})).sort(compare);
          for(const {site} of ranked) {
            const id=[...site.center,...(site.site??[]),site.setback].join(',');
            if(tried.has(id))continue;
            tried.add(id);
            let reason=compatible(ts,site.center);
            if(!reason&&rays.some(h=>gap(site.center,h.at,h.target)<.15))reason='vehicle-sightline';
            if(!reason&&bases.some(p=>distance(p.pole,site.center)<mounting.diameter||p.pedestrianHeads.some(h=>distance(h.at,site.center)<mounting.diameter/2+mounting.housing/2)))reason='base-conflict';
            if(!reason&&!probe(site,[]))reason='ground-or-bypass';
            if(reason){for(const t of ts)reject(t,reason);continue;}
            const item=install(site,undefined,'pedestrian');
            if(!item){for(const t of ts)reject(t,'installation');continue;}
            const post={poleId:item.id,pole:item.center,role:'pedestrian',pedestrianHeads:[]};
            commit(ts,post);
            if(item.kind)item.reservation=post;
            posts.push(post);
            index.insert(post);
            bases.push(post);
            return true;
          }
        }
        return false;
      }
      if(reuse(group))continue;
      if(partner)for(const t of group)reuse([t]);
      const remaining=group.filter(t=>!served.has(key(t)));
      if(remaining.length&&!create(remaining)&&remaining.length===2)
        for(const t of remaining)create([t]);
    }
  }
  return {pedestrianHeads,served,rejectedPoles,failures};
}
