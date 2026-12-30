// Plan against temporary supports first. The installer owns the actual ground,
// bypass and obstacle checks, and no trial changes its registered furniture.
const delta=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const distance=(a,b)=>Math.hypot(...delta(a,b));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const unit=v=>v.map(x=>x/Math.hypot(...v));
const add=(a,b,t)=>[a[0]+b[0]*t,a[1]+b[1]*t];
const order=(a,b)=>a.crossingId-b.crossingId || a.endIndex-b.endIndex;
function segmentGap(p,a,b) {
  const d=delta(b,a), t=Math.max(0,Math.min(1,dot(delta(p,a),d)/(dot(d,d)||1)));
  return distance(p,add(a,d,t));
}

export function layOutPedestrianSignals({targets,crossingById,posts,sites,probe,install,visible,cornerSites,trace,reconsider=true}) {
  const pedestrianHeads=[],served=new Set(),rejectedPoles=new Map();
  const sameCorner=(a,b)=>{
    if(a.crossingId===b.crossingId||distance(a.curb,b.curb)>4.9)return false;
    const ja=crossingById.get(a.crossingId)?.junction,jb=crossingById.get(b.crossingId)?.junction;
    if(ja&&jb&&distance(ja,jb)>.001)return false;
    return Math.abs(dot(unit(delta(a.target,a.curb)),unit(delta(b.target,b.curb))))<=.94;
  };
  const groups=new Map();
  for(const t of targets) {
    const key=crossingById.get(t.crossingId)?.junction?.join(',')??'isolated';
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(t);
  }
  for(const group of groups.values()) {
    const nearby=posts.filter(p=>group.some(t=>distance(p.pole,t.curb)<=2.45));
    const blockers=posts.filter(p=>group.some(t=>segmentGap(p.pole,t.curb,t.target)<3));
    // A pedestrian base must not obstruct a fixed vehicle display's view.
    // Restrict the check to rays passing near this group's candidate landings.
    const vehicleRays=posts.flatMap(p=>p.heads??[])
      .filter(h=>group.some(t=>segmentGap(t.curb,h.at,h.target)<2.61));
    const mountCache=new Map();
    function mount(t,p,heads,state) {
      let cache=mountCache.get(t);
      if(!cache)mountCache.set(t,cache=new Map());
      const key=p.join(',');
      let base=cache.get(key);
      if(!base) {
        const toward=delta(t.target,t.curb),offset=delta(p,t.curb),depth=-dot(offset,unit(toward));
        const facing=unit(delta(t.target,p)),at=add(p,facing,.55);
        let reason;
        if(depth<-.02||depth>1.65)reason='landing-depth';
        else if(Math.hypot(...offset)>2.45||Math.hypot(...offset)>=Math.hypot(...toward)/2)reason='landing-distance';
        else if(dot(facing,unit(toward))<.94)reason='facing';
        else if(distance(at,t.target)<.65||!visible(at,t.target)||
          blockers.some(q=>q.pole!==p&&segmentGap(q.pole,at,t.target)<.16))reason='visibility';
        base=reason?{reason}:{at,facing};
        cache.set(key,base);
      }
      if(base.reason)return [null,base.reason];
      if(state.fresh.some(q=>q.pole!==p&&segmentGap(q.pole,base.at,t.target)<.16))return [null,'visibility'];
      if(heads.some(h=>dot(h.facing,base.facing)>.94))return [null,'head-separation'];
      return [{...t,...base,height:heads.length?2.55:1.85,eyeHeight:.64}];
    }
    const samples=new Map(),pairCache=new Map();
    function sampled(t) {
      if(!samples.has(t))samples.set(t,[...sites(t.curb,2.45,false),...sites(t.curb,2.45,true)]);
      return samples.get(t);
    }
    function pairSites(a,b) {
      const key=[a,b].sort(order).map(t=>t.crossingId+':'+t.endIndex).join('/');
      if(pairCache.has(key))return pairCache.get(key);
      const both=[...sampled(a),...sampled(b)],seen=new Set(),options=[];
      for(const site of [...both,...cornerSites(a,b,both)]) {
        const d1=distance(site.center,a.curb),d2=distance(site.center,b.curb);
        if(d1>2.45||d2>2.45)continue;
        const key=site.center.map(v=>v.toFixed(3)).join(',')+'/'+(site.edge?
          [site.edge.getStartPoint().getCoordinate(),site.edge.getEndPoint().getCoordinate()].map(p=>p.x+','+p.y).sort().join('/'):'');
        if(seen.has(key))continue;
        seen.add(key);
        options.push({site,max:Math.max(d1,d2),sum:d1+d2});
      }
      options.sort((a,b)=>a.max-b.max||a.sum-b.sum||a.site.center[0]-b.site.center[0]||a.site.center[1]-b.site.center[1]);
      pairCache.set(key,options);
      return options;
    }
    function initial() {
      return {existing:nearby.map(p=>({...p,original:p,pedestrianHeads:[...p.pedestrianHeads]})),
        fresh:[],assigned:new Map(),rejected:new Map()};
    }
    function put(s,p,t,h) {
      p.pedestrianHeads.push(h);
      s.assigned.set(t,{p,h});
    }
    function fresh(s,site) {
      if(vehicleRays.some(h=>segmentGap(site.center,h.at,h.target)<.15))return;
      const item=probe(site,s.fresh.map(p=>p.item));
      if(!item)return;
      const p={pole:item.center,pedestrianHeads:[],site,item};
      s.fresh.push(p);
      return p;
    }
    function share(s,pool) {
      const pairs=[];
      for(const t of group)if(!s.assigned.has(t))for(const p of pool) {
        const gap=distance(p.pole,t.curb);
        if(gap<=2.45)pairs.push({t,p,gap});
      }
      for(const {t,p} of pairs.sort((a,b)=>a.gap-b.gap||order(a.t,b.t))) {
        if(s.assigned.has(t))continue;
        let reason=p.pedestrianHeads.length>=2?'capacity':
          p.pedestrianHeads.some(h=>!sameCorner(t,h))?'different-corner':undefined;
        let h;
        if(!reason)[h,reason]=mount(t,p.pole,p.pedestrianHeads,s);
        if(h)put(s,p,t,h);
        else {
          if(!s.rejected.has(t))s.rejected.set(t,new Map());
          if(p.original)s.rejected.get(t).set(p.original.poleId,reason);
        }
      }
    }
    function pairHeads(s,a,b,p) {
      if(p.pedestrianHeads.length)return;
      for(const [x,y] of [[a,b],[b,a]]) {
        const [first]=mount(x,p.pole,[],s);
        const [second]=first?mount(y,p.pole,[first],s):[];
        if(second) {put(s,p,x,first);put(s,p,y,second);return true;}
      }
    }
    function pairSite(s,a,b,site) {
      // Check both mounting orders before probing or reserving ground.
      for(const [x,y] of [[a,b],[b,a]]) {
        const [first]=mount(x,site.center,[],s);
        const [second]=first?mount(y,site.center,[first],s):[];
        if(!second)continue;
        const p=fresh(s,site);
        if(!p)return false;
        put(s,p,x,first);put(s,p,y,second);
        return true;
      }
      return false;
    }
    function finish(s) {
      share(s,s.existing);
      for(const t of group) {
        if(s.assigned.has(t))continue;
        const choices=group.filter(b=>!s.assigned.has(b)&&sameCorner(t,b))
          .flatMap(other=>pairSites(t,other).map(o=>({...o,other})));
        choices.sort((a,b)=>a.max-b.max||a.sum-b.sum||a.site.center[0]-b.site.center[0]||
          a.site.center[1]-b.site.center[1]||order(a.other,b.other));
        for(const {site,other} of choices)if(pairSite(s,t,other,site))break;
      }
      for(const t of group) {
        if(s.assigned.has(t))continue;
        let done=false;
        for(const detailed of [false,true]) {
          for(const site of sites(t.curb,2.45,detailed)) {
            const [h]=mount(t,site.center,[],s);
            if(!h)continue;
            const p=fresh(s,site);
            if(!p)continue;
            put(s,p,t,h);share(s,[p]);done=true;break;
          }
          if(done)break;
        }
      }
      return s;
    }
    const score=s=>{
      const used=[...s.existing,...s.fresh].filter(p=>p.pedestrianHeads.length);
      const offset=[...s.assigned].reduce((n,[t,{p}])=>n+distance(t.curb,p.pole),0);
      const signature=[...s.assigned].sort(([a],[b])=>order(a,b))
        .map(([t,{p}])=>[t.crossingId,t.endIndex,...p.pole,p.original?.poleId??0].join(',')).join('/');
      return [group.length-s.assigned.size,s.fresh.length,-used.filter(p=>p.pedestrianHeads.length===2).length,offset,signature];
    };
    const better=(a,b)=>{
      const x=score(a),y=score(b);
      for(let i=0;i<x.length;i++)if(x[i]!==y[i])return x[i]<y[i];
      return false;
    };
    const baseline=finish(initial());
    let winner=baseline;
    // Reconsider all ends, including those the first pass gave to a mast.
    if(reconsider)for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++) {
      const a=group[i],b=group[j];
      if(!sameCorner(a,b))continue;
      function consider(s) {
        finish(s);
        if([...baseline.assigned.keys()].every(t=>s.assigned.has(t))&&better(s,winner))winner=s;
      }
      for(const p of nearby) {
        const s=initial(),copy=s.existing.find(q=>q.original===p);
        if(copy.pedestrianHeads.length)continue;
        if(pairHeads(s,a,b,copy))consider(s);
      }
      // Try sites in distance order until a layout preserves the original ends.
      for(const {site} of pairSites(a,b)) {
        const s=initial();
        if(!pairSite(s,a,b,site))continue;
        finish(s);
        if(![...baseline.assigned.keys()].every(t=>s.assigned.has(t)))continue;
        if(better(s,winner))winner=s;
        break;
      }
    }
    const actual=new Map();
    for(const p of winner.fresh) {
      const item=install(p.site,undefined,'pedestrian');
      if(!item)throw Error('Validated pedestrian support could not be installed at '+p.pole);
      const post={poleId:item.id,pole:item.center,role:'pedestrian',pedestrianHeads:[]};
      if(item.kind) item.reservation=post;
      posts.push(post);actual.set(p,post);
    }
    for(const [t,{p,h}] of winner.assigned) {
      const post=p.original??actual.get(p);
      const head={...h,poleId:post.poleId};
      post.pedestrianHeads.push(head);pedestrianHeads.push(head);served.add(t);
    }
    for(const [t,reasons] of winner.rejected) {
      rejectedPoles.set(t,reasons);
      for(const [poleId,reason] of reasons)trace?.({crossingId:t.crossingId,endIndex:t.endIndex,poleId,reason});
    }
  }
  return {pedestrianHeads,served,rejectedPoles};
}
