import { intersection, line, point, polygons, spatialIndex, subtract, surfaceBand, union, write, readGeometry } from '../../city/semantics/geometry.js';
import {measureRoad} from './road-topology.js';
import {sidewalkWidth} from '../../city/mapgenerator-profiles.js';


export function detectCorridors(profiles,junctions,exceptions=[],clearance=2*sidewalkWidth){
  // Offsets are signed relative to the input direction. A single average
  // width would put the wrong parking strip on asymmetric streets.
  const roads=profiles.map((p,index)=>({...p,index,path:measureRoad(p.shape.getCoordinates())}));
  const nearby=spatialIndex(roads,r=>r.pavement);
  const masks=new Map(),conflicts=[];
  const key=(a,b)=>[a.id,b.id].sort().join('|');
  function allow(pair,area){
    if(!masks.has(pair))masks.set(pair,[]);
    masks.get(pair).push(area);
  }
  for(const j of junctions){
    const ids=[...new Set([...j.legs,...(j.internalConnectors??[])].map(l=>l.route))];
    const area=j.envelope?readGeometry(j.envelope):point(j.at).buffer(Math.max(...ids.map(i=>Math.max(-roads[i].left,roads[i].right)))+2);
    for(const a of ids)for(const b of ids){
      if(a>b)continue;
      if(a===b&&!j.legs.some(l=>l.route===a&&j.legs.some(t=>t.route===a&&Math.abs(t.station-l.station)>2)))continue;
      const pair=key(roads[a],roads[b]);
      allow(pair,area);
      // Same bounded physical overlap used by finalizeExpandedStreets.
      if(!j.envelope&&a!==b){
        const width=Math.max(...ids.map(i=>2*Math.max(-roads[i].left,roads[i].right)));
        const window=point(j.at).buffer(width*1.6);
        const shared=intersection(intersection(roads[a].pavement,window),roads[b].pavement);
        for(const part of polygons(shared))if(part.distance(point(j.at))<.8)allow(pair,part.buffer(.5));
      }
    }
  }
  for(const item of exceptions)if(['merge','shared'].includes(item.kind))allow([...item.roads].sort().join('|'),readGeometry(item.geometry));

  function portions(road){
    const {points,stations}=road.path;
    return points.slice(1).map((b,i)=>{
      const a=points[i],shape=line([a,b]),length=stations[i+1]-stations[i];
      return {shape,start:stations[i],end:stations[i+1],i,
        direction:b.map((v,k)=>(v-a[k])/length),a,b};
    });
  }
  for(const r of roads)r.parts=portions(r);

  function interval(r,region,parts=r.parts){
    const samples=[];
    for(const s of parts){
      if(!s.shape.getEnvelopeInternal().intersects(region.getEnvelopeInternal())&&
        !s.shape.isWithinDistance(region,Math.max(-r.left,r.right)+clearance))continue;
      for(const c of region.getCoordinates()){
        const at=[c.x,c.y],length=s.end-s.start;
        const t=Math.max(0,Math.min(length,(c.x-s.a[0])*s.direction[0]+(c.y-s.a[1])*s.direction[1]));
        const error=Math.hypot(...at.map((v,k)=>v-s.a[k]-t*s.direction[k]));
        if(error<=Math.max(-r.left,r.right)+clearance+.1)samples.push(s.start+t);
      }
    }
    return [Math.min(...samples),Math.max(...samples)];
  }
  function record(a,b,region,kind,parts){
    for(const patch of polygons(region)){
      if(patch.getArea()<.005)continue;
      const intervals=[interval(a,patch,parts?.[0]),interval(b,patch,parts?.[1])];
      if(!intervals.flat().every(Number.isFinite))continue;
      const at=patch.getInteriorPoint().getCoordinate();
      conflicts.push({kind,roads:[a.id,b.id],intervals,at:[at.x,at.y],geometry:write(patch),
        overlapArea:kind==='clearance'?0:patch.getArea(),area:patch.getArea()});
    }
  }
  for(const a of roads){
    for(const b of nearby(a.pavement,clearance)){
      if(b.index<=a.index||!a.pavement.isWithinDistance(b.pavement,clearance))continue;
      const allowed=union(masks.get(key(a,b))??[]);
      const shared=intersection(a.pavement,b.pavement);
      if(!shared.isEmpty())record(a,b,subtract(shared,allowed),'overlap');
      // A separate passing stretch can be too close even if these routes
      // intersect elsewhere. Only compare facing, nearly parallel portions.
      for(const s of a.parts){
        const reach=Math.max(-a.left,a.right)+Math.max(-b.left,b.right)+clearance;
        if(!s.shape.isWithinDistance(b.shape,reach))continue;
        for(const t of b.parts){
          if(Math.abs(s.direction[0]*t.direction[0]+s.direction[1]*t.direction[1])<.955||
            !s.shape.isWithinDistance(t.shape,reach))continue;
          const sa=surfaceBand(s.shape,a.left,a.right),sb=surfaceBand(t.shape,b.left,b.right);
          if(sa.intersects(sb)||!sa.isWithinDistance(sb,clearance))continue;
          const gap=subtract(intersection(sa.buffer(clearance/2),sb.buffer(clearance/2)),union([a.pavement,b.pavement]));
          if(gap.isEmpty())continue;
          record(a,b,subtract(gap,allowed),'clearance',[[s],[t]]);
        }
      }
    }
    const reach=Math.max(-a.left,a.right)*2,local=spatialIndex(a.parts,s=>s.shape);
    for(const s of a.parts)for(const t of local(s.shape,reach)){
      if(t.i<=s.i+1||a.shape.isClosed()&&s.i===0&&t.i===a.parts.length-1)continue;
      const detour=Math.min(t.start-s.end,a.shape.isClosed()?a.path.length-t.end+s.start:Infinity);
      const returning=s.direction[0]*t.direction[0]+s.direction[1]*t.direction[1]<-.75;
      if(detour<reach&&!returning)continue;
      if(!s.shape.isWithinDistance(t.shape,reach))continue;
      const patch=intersection(surfaceBand(s.shape,a.left,a.right),surfaceBand(t.shape,a.left,a.right));
      if(!patch.isEmpty())record(a,a,subtract(intersection(patch,a.pavement),union(masks.get(key(a,a))??[])),'self',[[s],[t]]);
    }
  }
  return {corridors:roads.map(r=>({id:r.id,left:r.left,right:r.right,geometry:write(r.pavement)})),conflicts,clearance,counts:conflicts.reduce((counts,c)=>{counts[c.kind]=(counts[c.kind]??0)+1;return counts;},{})};
}
