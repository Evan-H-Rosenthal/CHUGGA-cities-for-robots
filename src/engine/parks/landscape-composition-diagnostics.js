import { containsPoint, point, polygons, readGeometry as read } from '../geometry/geometry.js';
import { parkLayoutDiagnostics } from './park-layout-diagnostics.js';
import { distance, mix } from './landscape-rooms.js';

const sum=values=>values.reduce((s,v)=>s+v,0);
const ratio=(a,b)=>b>0?a/b:0;
const largest=g=>Math.max(0,...polygons(g).map(p=>p.getArea()));

// Arc-length sampling of paths at a common 3 m resolution. Tangent agreement
// and an abreast neighbor 2.5-12m away distinguish parallel runs from crossings.
export function parallelPathMetrics(paths){
  const samples=[],buckets=new Map(),bucket=12;
  for(const [pathIndex,path] of paths.entries()){
    const coordinates=path.centerline.coordinates;
    let station=0,next=1.5;
    for(let i=1;i<coordinates.length;i++){
      const a=coordinates[i-1],b=coordinates[i],len=distance(a,b);if(len<0.001)continue;
      while(next<station+len){
        const at=mix(a,b,(next-station)/len),sample={at,pathIndex,station:next,direction:b.map((v,k)=>(v-a[k])/len)},key=at.map(v=>Math.floor(v/bucket)).join(',');
        if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(sample);samples.push(sample);next+=3;
      }
      station+=len;
    }
  }
  let parallel=0;
  for(const sample of samples){
    const [x,y]=sample.at.map(v=>Math.floor(v/bucket));
    let found=false;
    for(let u=x-1;u<=x+1&&!found;u++)for(let v=y-1;v<=y+1&&!found;v++)
      found=(buckets.get(u+','+v)??[]).some(other=>{
        if(sample.pathIndex===other.pathIndex&&Math.abs(sample.station-other.station)<22)return false;
        const d=distance(sample.at,other.at);if(d<2.5||d>12)return false;
        const tangent=Math.abs(sample.direction[0]*other.direction[0]+sample.direction[1]*other.direction[1]);
        const along=Math.abs((sample.at[0]-other.at[0])*sample.direction[0]+(sample.at[1]-other.at[1])*sample.direction[1])/d;
        return tangent>=Math.cos(Math.PI/9)&&along<0.5;
      });
    if(found)parallel++;
  }
  return {sampleSpacing:3,samples:samples.length,parallelSamples:parallel,parallelPathShare:ratio(parallel,samples.length)};
}

export function compositionDiagnostics(record){
  const base=parkLayoutDiagnostics(record),area=base.area,water=read(record.water),lawn=read(record.landscape?.openLawn??record.actualLawns??record.lawns);
  const canopy=record.landscape?read(record.landscape.canopyMass):null,clearings=record.landscape?read(record.landscape.clearing):null;
  const offsets=[];
  for(const loop of record.loops??[]){
    const room=record.rooms?.find(r=>r.id===loop.roomId);
    const path=record.paths.find(p=>p.id===loop.pathIds?.[0]);
    if(!room||!path||!['meadow','woodland'].includes(room.role))continue;
    const boundary=read(room.geometry).getBoundary(),values=path.centerline.coordinates.map(p=>boundary.distance(point(p))).sort((a,b)=>a-b);
    const range=values[Math.floor(values.length*0.75)]-values[Math.floor(values.length*0.25)];
    offsets.push({roomId:room.id,pathId:path.id,medianOffset:values[Math.floor(values.length*0.5)],interquartileSpread:range,constantOffset:range<1});
  }
  const lengths=Object.values(base.pathLengths),counts=(record.activityCenters??[]).map(c=>c.facilityIds.length);
  const core=record.landscape?read(record.landscape.meadowCore):null;
  const inCanopy=canopy&&!canopy.isEmpty()?containsPoint(canopy):()=>false;
  const inCore=core&&!core.isEmpty()?containsPoint(core):()=>false;
  let lengthInCanopy=0,lengthInMeadowCore=0;
  for(const path of record.paths){
    const coords=path.centerline.coordinates;
    for(let i=1;i<coords.length;i++){
      const length=distance(coords[i-1],coords[i]),count=Math.max(1,Math.ceil(length/3));
      for(let j=0;j<count;j++){const at=point(mix(coords[i-1],coords[i],(j+0.5)/count));if(inCanopy(at))lengthInCanopy+=length/count;if(inCore(at))lengthInMeadowCore+=length/count;}
    }
  }
  const sample=record.paths.flatMap(path=>path.centerline.coordinates.filter((_,i)=>i%4===0));
  let canopySamples=0,openSamples=0,transitions=0;
  if(canopy)for(const path of record.paths){
    let prior=null;for(const at of path.centerline.coordinates){const current=canopy.covers(point(at));if(prior!==null&&current!==prior)transitions++;prior=current;}
  }
  if(canopy)for(const at of sample){if(canopy.covers(point(at)))canopySamples++;else openSamples++;}
  const occupied=record.facilities.filter(f=>f.category!=='water');
  return {...base,pathDensityPerHectare:ratio(sum(lengths)*10000,area),pathDensityByHierarchy:Object.fromEntries(Object.entries(base.pathLengths).map(([kind,value])=>[kind,ratio(value*10000,area)])),
    ...parallelPathMetrics(record.paths),offsetLoops:offsets,constantOffsetLoops:offsets.filter(p=>p.constantOffset).length,waterArea:water.getArea(),waterShare:ratio(water.getArea(),area),
    largestWater:largest(water),canopyArea:canopy?.getArea()??null,canopyShare:canopy?ratio(canopy.getArea(),area):null,largestCanopy:canopy?largest(canopy):null,openLawnArea:lawn.getArea(),largestOpenLawn:largest(lawn),
    clearingArea:clearings?.getArea()??null,activityCenterCount:record.activityCenters?.length??null,activityCenterSizes:counts,
    clusteredFacilities:sum(counts.filter(c=>c>1)),clusteredFacilityShare:record.activityCenters?ratio(sum(counts.filter(c=>c>1)),occupied.length):null,
    lengthInCanopy:canopy?lengthInCanopy:null,lengthInMeadowCore:core?lengthInMeadowCore:null,canopyPathDensity:canopy?ratio(lengthInCanopy*10000,canopy.getArea()):null,meadowCorePathDensity:core?ratio(lengthInMeadowCore*10000,core.getArea()):null,
    pathCanopySamples:canopy?canopySamples:null,pathOpenSamples:canopy?openSamples:null,canopyTransitions:canopy?transitions:null,
    pathSurfaceShare:base.pathCoverageShare,unconnectedGateCount:base.entrances-base.accessibleEntrances,unconnectedDestinationCount:base.destinations-base.accessibleDestinations};
}

// Score the installed plan. All candidates have already passed geometry and
// clearance checks. Concept-specific mass continuity is combined with soft
// circulation, program and experience measures; none of the review targets
// alone is an acceptance criterion.
export function compositionScore(record){
  const d=record.layoutDiagnostics,c=record.concept,area=d.area;
  const dominant=c==='lake-centered'?d.largestWater:c==='woodland-ramble'?d.largestCanopy:d.largestOpenLawn;
  const preferred=c==='lake-centered'?0.15:c==='woodland-ramble'?0.45:0.38;
  const legibility=Math.min(1,ratio(dominant,area*preferred));
  const openLandscape=Math.min(1,(d.openLawnArea+(d.canopyArea??0)+d.waterArea)/area);
  const density=d.pathDensityPerHectare,desired=area<4300?340:area<12000?380:430;
  const circulation=Math.max(0,1-Math.max(0,density-desired)*0.0012-d.parallelPathShare*1.35-d.majorNearBoundaryShare*0.14);
  const experience=Math.min(1,0.35+(d.canopyTransitions??0)*0.035+Math.min(0.28,d.interiorCycleRank*0.12)+(1-d.straightPathLengthShare)*0.20);
  const program=area<4300?0.8:Math.min(1,0.48+0.12*d.activityCenterCount+0.26*(d.clusteredFacilityShare??0)+Math.min(0.17,d.facilityCount*0.04));
  const components={legibility,openLandscape,circulation,experience,program};
  return {...components,total:legibility*0.32+openLandscape*0.13+circulation*0.27+experience*0.13+program*0.15};
}
