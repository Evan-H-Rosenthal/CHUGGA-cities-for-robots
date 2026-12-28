import { cleanPoints, containsPoint, edges, intersection, lines, point, polygon, polygons,
  spatialIndex, subtract, surfaceBand, union, write, xy } from '../../city/semantics/geometry.js';

// Only remove a redundant connection if its two ends already lie on the
// same uninterrupted higher-priority receiver and no side street depends on it.
export function redundantBranch(branch,parent,width,parentWidth=width) {
  if(branch.isClosed()||branch.getLength()>width*5||!branch.isSimple())return false;
  const ends=branch.getCoordinates();
  if(![ends[0],ends.at(-1)].every(at=>parent.distance(point(xy(at)))<.05))return false;
  const patches=polygons(union([surfaceBand(branch,-width/2,width/2),surfaceBand(parent,-parentWidth/2,parentWidth/2)]));
  return patches.length===1&&patches[0].getNumInteriorRing()===0;
}

export function exposedTail(tail,parents){
  return subtract(tail,union(parents)).getLength();
}

export function validateSurface(profiles,pavement,bounds,lanes=[]){
  const inside=containsPoint(pavement),boundary=spatialIndex(edges(pavement.getBoundary()));
  const issues=[],loops=[],terminals=[],islands=[];
  for(const ring of lines(pavement.getBoundary())){
    const pts=cleanPoints(ring.getCoordinates()).slice(0,-1);
    for(const [i,at] of pts.entries()){
      const prev=pts[(i+pts.length-1)%pts.length],next=pts[(i+1)%pts.length];
      const u=prev.map((v,k)=>v-at[k]),v=next.map((x,k)=>x-at[k]);
      const reach=Math.min(Math.hypot(...u),Math.hypot(...v));
      if(reach<.15)continue;
      const angle=Math.atan2(Math.abs(u[0]*v[1]-u[1]*v[0]),u[0]*v[0]+u[1]*v[1])*180/Math.PI;
      if(angle<14)issues.push({kind:'spike-or-notch-review',at,angle,reach});
    }
  }
  const find=spatialIndex(profiles,p=>p.pavement);
  const margin=bounds.getBoundary();
  let probes=0;
  for(const p of profiles){
    const coords=cleanPoints(p.shape.getCoordinates()),closed=p.shape.isClosed();
    const expected=Math.min(-p.left,p.right);
    if(closed){
      const disk=intersection(point(coords[0]).buffer(.9*expected,32),bounds);
      const missing=subtract(disk,pavement);
      const record={road:p.id,at:coords[0],missingArea:missing.getArea()};
      loops.push(record);
      if(record.missingArea>.0001)issues.push({...record,kind:'seam',geometry:write(missing)});
    }
    // Sample long chords as well as original vertices so a clipped middle
    // cannot pass solely because both ends are supported.
    for(let i=1;i<coords.length;i++){
      const a=coords[i-1],b=coords[i];
      const steps=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/2);
      for(let k=1;k<steps;k++){
        const at=a.map((v,j)=>v+(b[j]-v)*k/steps),site=point(at);
        if(!bounds.covers(site))continue;
        probes++;
        if(!inside(site))issues.push({road:p.id,at,kind:'outside-segment'});
      }
    }
    for(const [i,at] of coords.entries()){
      const site=point(at);
      if(!closed&&(i===0||i===coords.length-1)){
        const parents=find(site,1).filter(q=>q!==p&&q.pavement.covers(site));
        if(!parents.length) {
          const masks=find(p.shape).filter(q=>q!==p&&p.shape.intersects(q.pavement)).map(q=>q.pavement);
          const pieces=exposedParts(p.shape,masks,site);
          terminals.push({road:p.id,at,exposed:pieces,boundary:margin.distance(site)<p.width});
        }
        continue;
      }
      if(i===coords.length-1||!bounds.covers(site))continue;
      probes++;
      const required=Math.min(expected*.9,margin.distance(site));
      const radius=boundary(site,required).reduce((d,e)=>Math.min(d,e.distance(site)),required);
      if(!inside(site)||radius+.03<required){
        const cap=!closed&&[coords[0],coords.at(-1)].some(end=>Math.hypot(end[0]-at[0],end[1]-at[1])<required);
        issues.push({road:p.id,at,kind:!inside(site)?'outside':cap?'terminal-cap-review':'narrow-join',radius,required});
      }
    }
  }
  for(const part of polygons(pavement))for(let i=0;i<part.getNumInteriorRing();i++){
    const ring=part.getInteriorRingN(i),area=polygon(cleanPoints(ring.getCoordinates()));
    if(area.getArea()>250&&area.getArea()*2/ring.getLength()>2)continue;
    const record={area:area.getArea(),at:xy(area.getInteriorPoint().getCoordinate()),geometry:write(area)};
    // Erosion checks whether any 3 m wide core remains. Keep large and
    // protected islands as review records, never patch their holes.
    if(area.buffer(-1.5).isEmpty()||record.area<18){
      islands.push(record);
      issues.push({...record,kind:'island-review'});
    }
  }
  for(const edge of edges(pavement.getBoundary())){
    const [a,b]=edge.getCoordinates().map(xy),at=a.map((x,i)=>(x+b[i])/2);
    const site=point(at);
    if(margin.distance(site)<.2)continue;
    if(!find(site,.01).some(p=>p.pavement.isWithinDistance(site,.01)))issues.push({kind:'unsupported-edge',at});
  }
  for(const lane of lanes)for(const part of lane.centerline.coordinates){
    for(const at of part)if(!inside(point(at))&&boundary(point(at),.02).every(e=>e.distance(point(at))>.02)){
      issues.push({kind:'lane-outside',lane:lane.id,at});break;
    }
  }
  const counts=issues.reduce((totals,issue)=>{
    totals[issue.kind]=(totals[issue.kind]??0)+1;
    return totals;
  },{});
  return {counts,probes,loops,seamFailures:loops.filter(l=>l.missingArea>.0001).length,terminals,islands,issues};
}
function exposedParts(shape,masks,site){
  if(!masks.length)return shape.getLength();
  const result=subtract(shape,union(masks));
  for(let i=0;i<result.getNumGeometries();i++){
    const part=result.getGeometryN(i);
    if(part.getDimension()===1&&part.isWithinDistance(site,.01))return part.getLength();
  }
  return 0;
}
