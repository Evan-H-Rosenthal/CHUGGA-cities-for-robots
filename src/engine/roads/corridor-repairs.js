import {cleanPoints,intersection,line,nearPoint,point,subtract,surfaceBand,write} from '../../city/semantics/geometry.js';
import {measureRoad,distance,dot} from './road-topology.js';
import {sidewalkWidth} from '../../city/mapgenerator-profiles.js';

// JSTS returns different typed empty geometries for disjoint envelopes
// and disjoint lines with overlapping envelopes. Compare the contacts only.
function sameContacts(before,after,other){
  const contacts=shape=>intersection(shape,other).getCoordinates()
    .map(p=>[p.x,p.y]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const original=contacts(before),candidate=contacts(after);
  return original.length===candidate.length&&original.every((v,i)=>distance(v,candidate[i])<.01);
}

const priority={oneway:1,minor:2,major:3,main:4,riverbank:5,coastal:5};
const ends=shape=>[shape.getCoordinates()[0],shape.getCoordinates().at(-1)].map(c=>[c.x,c.y]);
const distanceTo=(r,at)=>r.shape.distance(point(at));
const within=(shape,other,limit)=>!other.isEmpty()&&shape.isWithinDistance(other,limit);

function movable(road){
  return priority[road.kind]<=3&&!road.radialConfiguration&&!road.shape.isClosed();
}

// Drop a whole secondary link only if the same traffic can already follow
// the receiving street. Check both attachment points and the intervening land.
function redundant(a,b,neighbors){
  if(a.kind!=='minor'||priority[b.kind]<=priority[a.kind]||b.kind==='oneway'||
    a.shape.getLength()>8*a.width||neighbors.some(q=>q!==b&&within(a.shape,q.shape,.8)))return false;
  const [first,last]=ends(a.shape);
  if(distance(first,last)<1||[first,last].some(at=>distanceTo(b,at)>.05))return false;
  const contacts=intersection(a.shape,b.shape);
  if(contacts.getDimension()!==0||contacts.getNumGeometries()!==2)return false;
  const receiver=measureRoad(b.shape.getCoordinates());
  const station=at=>Math.min(...receiver.points.slice(1).map((_,i)=>receiver.project(at,i+1))
    .filter(s=>distance(receiver.frame(s).at,at)<.05));
  if(Math.abs(station(first)-station(last))>a.shape.getLength()*1.12)return false;
  const residual=subtract(a.pavement,b.pavement);
  if(residual.getArea()>a.width*a.width*2)return false;
  return residual.buffer(-sidewalkWidth).isEmpty();
}

function redirected(a,b,interval,gap){
  const path=measureRoad(a.shape.getCoordinates()),mid=(interval[0]+interval[1])/2;
  const anchor=path.frame(mid).at,foot=nearPoint(point(anchor),b.shape)[1];
  const separation=distance(anchor,foot);
  if(separation<.1)return [];
  const normal=anchor.map((v,k)=>(v-foot[k])/separation);
  const candidates=[];
  for(const reach of [14,20,30,44]){
    const start=interval[0]-reach,end=interval[1]+reach;
    if(start<0||end>path.length)continue;
    const points=[...path.section(0,start).slice(0,-1)];
    for(let s=start;s<end;s+=2){
      const t=Math.min(1,(s-start)/reach,(end-s)/reach);
      const shift=(.5-.5*Math.cos(Math.PI*t))*gap;
      points.push(path.frame(s).at.map((v,k)=>v+normal[k]*shift));
    }
    candidates.push({shape:line([...points,...path.section(end,path.length)]),shift(at){
      const station=path.stations.slice(1).map((_,i)=>path.project(at,i+1))
        .find(s=>distance(path.frame(s).at,at)<.1);
      if(station==null||station<=start||station>=end)return at;
      const t=Math.min(1,(station-start)/reach,(end-station)/reach);
      return at.map((v,k)=>v+normal[k]*(.5-.5*Math.cos(Math.PI*t))*gap);
    }});
  }
  return candidates;
}

export function repairCorridors(profiles,report,{bounds,protectedArea}){
  const roads=profiles.map(r=>({...r})),byId=new Map(roads.map(r=>[r.id,r]));
  const repairs=[],removed=new Set(),locked=new Set();
  const find=(shape,padding)=>roads.filter(q=>q.pavement.getEnvelopeInternal().distance(shape.getEnvelopeInternal())<=padding);
  const gap=report.clearance;
  for(const c of [...report.conflicts].sort((a,b)=>b.overlapArea-a.overlapArea||b.area-a.area)){
    if(c.kind==='self'||c.roads.some(id=>locked.has(id)))continue;
    const pair=c.roads.map(id=>byId.get(id));
    const index=pair.findIndex((r,i)=>movable(r)&&
      (priority[r.kind]<=priority[pair[1-i].kind]||pair[1-i].radialConfiguration));
    if(index<0)continue;
    const a=pair[index],b=pair[1-index];
    if(!movable(a))continue;
    const neighbors=find(a.pavement,22).filter(q=>q!==a&&!removed.has(q.id));
    const before=write(a.shape);
    let method;
    if(bounds.covers(a.pavement)&&!within(a.pavement,protectedArea,.05)&&redundant(a,b,neighbors)){
      removed.add(a.id);
      method='remove-redundant-branch';
    }else{
      const [lo,hi]=c.intervals[index];
      const middle=measureRoad(a.shape.getCoordinates()).frame((lo+hi)/2).at;
      const reach=Math.max(-a.left,a.right)+Math.max(-b.left,b.right)+gap;
      const move=reach+.4-distanceTo(b,middle);
      const options=[];
      if(move>0&&move<15)for(const candidate of redirected(a,b,[lo,hi],move))options.push({...candidate,mode:'local-shift'});
      // A real T is appropriate only for a terminal already embedded in
      // the other pavement, meeting it frontally away from existing nodes.
      if(c.kind==='overlap'&&a.shape.getLength()>20)for(const [i,end] of ends(a.shape).entries()){
        if(!b.pavement.covers(point(end))||distanceTo(b,end)<.1||distanceTo(b,end)>6)continue;
        const at=nearPoint(point(end),b.shape)[1];
        if(neighbors.some(q=>q!==b&&distanceTo(q,at)<b.width+gap)||ends(b.shape).some(p=>distance(p,at)<b.width+gap))continue;
        const pts=cleanPoints(a.shape.getCoordinates());
        if(i===0)pts.reverse();
        const prev=pts.at(-2),normal=at.map((v,k)=>v-end[k]);
        if(dot(normal,at.map((v,k)=>v-prev[k]))<.93*distance(end,at)*distance(prev,at))continue;
        if(b.shape.distance(point(prev))<a.width/2)continue;
        pts[pts.length-1]=at;
        options.push({shape:line(i?pts:pts.reverse()),mode:'terminal-junction',at});
      }
      // Existing acute T: curve only the terminal portion into its own node.
      // Keep the original receiving road, junction station and every other contact.
      const path=measureRoad(a.shape.getCoordinates());
      for(const [i,at] of ends(a.shape).entries()){
        if(distanceTo(b,at)>.02||distance(at,c.at)>50||distance(at,c.at)<Math.max(a.width,b.width)/2+2)continue;
        for(const reach of [22,34,48,65,80]){
          if(reach>path.length-4||distance(at,c.at)>reach-3)continue;
          const anchor=path.frame(i?path.length-reach:reach,i?1:-1);
          const foot=nearPoint(point(anchor.at),b.shape)[1];
          if(distance(foot,anchor.at)<gap+Math.max(-a.left,a.right)+Math.max(-b.left,b.right))continue;
          const axis=anchor.at.map((v,k)=>(v-foot[k])/distance(foot,anchor.at));
          const control=anchor.at.map((v,k)=>v+anchor.direction[k]*reach*.31);
          const throat=at.map((v,k)=>v+axis[k]*Math.min(reach*.48,24));
          const arc=Array.from({length:Math.ceil(reach/2)+1},(_,n)=>{
            const t=n/Math.ceil(reach/2),s=1-t;
            return at.map((v,k)=>s*s*s*anchor.at[k]+3*s*s*t*control[k]+3*s*t*t*throat[k]+t*t*t*v);
          });
          const pts=i?[...path.section(0,path.length-reach).slice(0,-1),...arc]:[...arc.reverse(),...path.section(reach,path.length).slice(1)];
          options.push({shape:line(pts),mode:'bend-into-existing-junction',receiver:at});
        }
      }
      // Slide an existing T along its host, retaining its external connection.
      for(const [i,end] of ends(a.shape).entries()){
        if(distance(end,c.at)>45||distanceTo(b,end)<.8)continue;
        const hosts=neighbors.filter(q=>q!==b&&distanceTo(q,end)<Math.max(.75,a.width/2)&&
          (distanceTo(q,end)<.75||q.shape.intersects(a.shape)&&distanceTo({shape:intersection(q.shape,a.shape)},end)<a.width/2));
        if(hosts.length!==1)continue;
        const host=hosts[0],spine=measureRoad(host.shape.getCoordinates());
        const base=spine.stations.slice(1).map((_,n)=>spine.project(end,n+1))
          .sort((s,t)=>distance(spine.frame(s).at,end)-distance(spine.frame(t).at,end))[0];
        const fence=neighbors.filter(q=>q!==hosts[0]&&q!==b&&a.shape.intersects(q.shape))
          .flatMap(q=>cleanPoints(intersection(a.shape,q.shape).getCoordinates()).map(at=>distance(at,end)));
        const span=Math.min(path.length-1,Math.min(...fence)-2,Math.max(24,distance(end,c.at)+22));
        if(span<16||span<distance(end,c.at)+4)continue;
        for(const taper of [1,.76,.62])for(const amount of [4,7,10,13,16,19])for(const sign of [-1,1]){
          const station=base+sign*amount;
          if(station<a.width||station>spine.length-a.width)continue;
          const site=spine.frame(station).at;
          if(distanceTo(b,site)<distanceTo(b,end)+.5)continue;
          const sweep=line(spine.section(Math.min(base,station),Math.max(base,station)));
          if(neighbors.some(q=>q!==b&&q!==host&&within(sweep,q.shape,a.width+gap)))continue;
          const n=Math.ceil(span/2);
          const samples=Array.from({length:n+1},(_,j)=>{
            const t=j/n,u=path.frame(i?path.length-t*span:t*span).at;
            const fade=Math.max(0,(t-1+taper)/taper);
            return u.map((v,k)=>v+(site[k]-end[k])*(1-fade)*(1-fade)*(1+2*fade));
          });
          const points=i?[...path.section(0,path.length-span).slice(0,-1),...samples.reverse()]:[...samples,...path.section(span,path.length).slice(1)];
          const shape=line(points);
          if(shape.getLength()>a.shape.getLength()+amount*.8||!shape.isSimple())continue;
          const inward=measureRoad(shape.getCoordinates()).frame(i?shape.getLength()-3:3).direction;
          if(Math.abs(dot(inward,spine.frame(station).direction))>.68)continue;
          options.push({shape,mode:'slide-terminal',host,site});
        }
      }
      for(const {shape,mode,at,receiver,shift,host,site} of options){
        if(!shape.isSimple()||shape.getLength()>a.shape.getLength()+20)continue;
        const pavement=surfaceBand(shape,a.left,a.right);
        const change=subtract(pavement,surfaceBand(a.shape,a.left,a.right).buffer(.01));
        if(!bounds.covers(change)||within(change,protectedArea,.05))continue;
        if(at){
          if(a.shape.intersects(b.shape)||intersection(shape,b.shape).getNumGeometries()!==1||
            !subtract(intersection(pavement,b.pavement),point(at).buffer(Math.max(a.width,b.width)/2+2)).isEmpty())continue;
        }else{
          const local=point(c.at).buffer(Math.max(12,(hi-lo)/2+gap));
          const opening=receiver?point(receiver).buffer(Math.max(a.width,b.width)/2+2):null;
          if(receiver){
            if(!subtract(intersection(intersection(pavement,local),b.pavement),opening).isEmpty())continue;
          }else if(within(intersection(pavement,local),b.pavement,gap)||(!a.shape.intersects(b.shape)&&within(pavement,b.pavement,gap)))continue;
          if(!sameContacts(a.shape,shape,b.shape))continue;
          if(receiver?subtract(intersection(change,b.pavement),opening).getArea()>.001:within(change,b.pavement,gap))continue;
        }
        // A spoke terminating on the displaced section can follow its node
        // if its other contacts and every protected alignment remain intact.
        const stems=[];
        let blocked=false;
        if(shift)for(const q of neighbors){
          if(q===b||!q.shape.intersects(a.shape))continue;
          const contact=intersection(q.shape,a.shape);
          if(contact.getGeometryType()!=='Point')continue;
          const site=cleanPoints(contact.getCoordinates())[0],dest=shift(site);
          if(distance(site,dest)<.01)continue;
          if(!movable(q)||priority[q.kind]>priority[a.kind]||locked.has(q.id)||
            !ends(q.shape).some(e=>distance(e,site)<.05)||q.shape.getLength()<18){blocked=true;break;}
          const path=measureRoad(q.shape.getCoordinates()),first=distance(site,path.points[0])<.05;
          const reach=Math.min(26,path.length-4);
          const snap=nearPoint(point(dest),shape)[1];
          const points=Array.from({length:14},(_,i)=>{
            const t=i/13;
            const anchor=path.frame(first?t*reach:path.length-t*reach).at;
            return anchor.map((v,k)=>v+(snap[k]-site[k])*(1-t)*(1-t)*(1+2*t));
          });
          const stem=line(first?[...points,...path.section(reach,path.length).slice(1)]:[...path.section(0,path.length-reach).slice(0,-1),...points.reverse()]);
          if(!stem.isSimple()||intersection(stem,shape).getNumGeometries()!==1||stem.distance(shape)>.01){blocked=true;break;}
          const ground=surfaceBand(stem,q.left,q.right),added=subtract(ground,surfaceBand(q.shape,q.left,q.right).buffer(.01));
          if(!bounds.covers(added)||within(added,protectedArea,.05)||
            neighbors.some(other=>other!==q&&(within(added,other.pavement,gap)||
              !sameContacts(q.shape,stem,other.shape)))){
            blocked=true;break;
          }
          stems.push({q,stem,ground,snap});
        }
        if(blocked)continue;
        if(host){
          const core=point(site).buffer(Math.max(a.width,host.width)+1);
          if(distanceTo(host,site)>.01||!subtract(intersection(change,host.pavement),core).isEmpty())continue;
          if(!host.shape.isWithinDistance(shape,.05))continue;
        }
        const changed=change;
        if(neighbors.some(q=>q!==b&&q!==host&&!stems.some(x=>x.q===q)&&(
          (a.shape.intersects(q.shape)||shape.intersects(q.shape))&&
          !sameContacts(a.shape,shape,q.shape)||
          within(changed,q.pavement,gap)||within(a.shape,q.shape,.75)!==within(shape,q.shape,.75))))continue;
        for(const {q,stem,ground,snap} of stems){
          repairs.push({method:'follow-moved-junction',roads:[q.id,a.id],at:snap,before:write(q.shape),after:write(stem)});
          q.shape=stem;q.pavement=intersection(ground,bounds);locked.add(q.id);
        }
        a.shape=shape;a.pavement=intersection(pavement,bounds);method=mode;break;
      }
    }
    if(method){
      locked.add(a.id);locked.add(b.id);
      repairs.push({method,roads:[a.id,b.id],at:c.at,before,after:removed.has(a.id)?null:write(a.shape)});
    }
  }
  return {roads:roads.filter(r=>!removed.has(r.id)),repairs};
}
