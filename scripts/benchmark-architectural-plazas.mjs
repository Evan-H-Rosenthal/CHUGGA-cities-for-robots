import fs from 'node:fs';
import * as jstsModule from 'jsts';
import { cleanArea, intersection, polygons, point, union, write, subtract } from '../src/city/semantics/geometry.js';
import { placeComposedPlazaFurniture } from '../src/city/semantics/composed-plaza-furniture.js';

const jsts = jstsModule.default ?? jstsModule;
const reader = new jsts.io.GeoJSONReader();
const read = g => reader.read(g);
const filename=process.argv[2];
if(!filename)throw new Error('Usage: node scripts/benchmark-architectural-plazas.mjs <plazas.json> [output.json]');
const dataset=JSON.parse(fs.readFileSync(filename,'utf8'));
const seed=dataset.metadata.seed;
const result=[];
const quantile=(values,q)=>[...values].sort((a,b)=>a-b)[Math.min(values.length-1,Math.floor(values.length*q))]??0;

function fixture(input){
  const shape=read(input.boundary), plaza={...input.region,id:input.plazaId,use:'plaza',shape,streetSidewalk:read(input.streetSidewalk)};
  // Local export has separately classified ground layers. Reconstruct the
  // pre-furniture walk and use the same context for both planners.
  const before=input.beforeSurfaces;
  const pedestrian=cleanArea(union(['pedestrian','plaza','coastalSidewalk','parkSidewalk','drivewayCrossing'].filter(key=>before[key]).map(key=>read(before[key]))));
  const buildings=input.adjacentBuildings.map(building=>({...building,shape:read(building.geometry),doors:building.entrances}));
  const furniture=input.furniture.filter(item=>!item.belongsToPlaza&&item.context!=='plaza').map(item=>({...item,shape:read(item.physicalFootprint),
    ...(item.occupiedUseFootprint&&{occupiedShape:read(item.occupiedUseFootprint)}),
    ...(item.bypassGeometry&&{bypass:read(item.bypassGeometry)}),...(item.curbLaneGeometry&&{curbLane:read(item.curbLaneGeometry)})}));
  const crossings=input.crossings.filter(crossing=>crossing.transition).map(crossing=>({...crossing,strip:read(crossing.transition)}));
  const entrances=[...input.parkEntrances.filter(entrance=>entrance.transition).map(entrance=>({...entrance,transition:read(entrance.transition)})),
    ...(input.drivewayCrossings??[]).map(site=>({transition:read(site.geometry)}))];
  const bridges=input.pedestrianBridges.map(bridge=>({shape:read(bridge.geometry)}));
  return {seed,plazas:[plaza],plazaSurface:shape,pedestrian,buildings,curbs:input.curbs.map(read),streetFurniture:furniture,
    crossings,entrances,bridges,refinedOrdinary:true};
}
function metrics(output,config,input){
  const items=output.items,stats=output.stats[0],design=output.designs[0], occupied=union(items.map(item=>item.occupiedShape));
  // The production validator is used during every installation. Also compare
  // the exported local walk's full clearance components at both radii.
  const walk=subtract(intersection(config.pedestrian, config.plazas[0].shape.buffer(4)),union(config.streetFurniture.map(item=>item.occupiedShape??item.shape)));
  const final=subtract(walk,occupied);
  const radii=[0.75, dataset.metadata.robot.requiredClearanceMeters/2];
  const terminals=[...(input.design?.portals??[]),...(input.design?.entranceAnchors??[])];
  const components=radii.map(radius=>{
    const pre=polygons(walk.buffer(-radius)),post=polygons(final.buffer(-radius));
    const indices=parts=>terminals.map(at=>parts.findIndex(part=>part.covers(point(at))));
    const from=indices(pre),to=indices(post);
    let lostPairs=0,lostTerminals=0;
    for(let i=0;i<from.length;i++){
      if(from[i]>=0&&to[i]<0)lostTerminals++;
      for(let j=0;j<i;j++)if(from[i]>=0&&from[i]===from[j]&&(to[i]<0||to[i]!==to[j]))lostPairs++;
    }
    return {radius,before:pre.length,after:post.length,lostPairs,lostTerminals};
  });
  return {archetype:stats?.archetype,items:items.length,nonBollard:items.filter(item=>item.kind!=='bollard').length,
    trees:items.filter(item=>item.kind==='tree').length,benches:items.filter(item=>item.kind==='bench').length,
    coverage:stats?.coverage??0,score:stats?.compositionScore??0,components,roomDecisions:stats?.roomDecisions,
    morphology:stats?.morphology,routeLength:stats?.routeLength,unlinked:stats?.unlinkedTerminals,rooms:stats?.roomCount,
    installedBays:stats?.installedBays,plan:design?.architectural, furniture:items.map(item=>({kind:item.kind,center:item.center,bearing:item.bearingRadians,length:item.length,width:item.width,canopyDiameter:item.canopyDiameter,geometry:write(item.shape),occupiedGeometry:write(item.occupiedShape)}))};
}
for(const [i,input] of dataset.plazas.entries()){
  if(input.design?.civic)continue;
  const config=fixture(input);
  let start=performance.now();
  const baseline=placeComposedPlazaFurniture(config);
  const baselineTime=(performance.now()-start)/1000;
  start=performance.now();
  const architectural=placeComposedPlazaFurniture({...config,architecturalPlazas:true});
  const architecturalTime=(performance.now()-start)/1000;
  result.push({id:input.id,area:input.area,sourceArchetype:input.archetype,sourceCount:input.furniture.filter(item=>item.belongsToPlaza&&item.kind!=='bollard').length,
    baseline:{...metrics(baseline,config,input),seconds:baselineTime},architectural:{...metrics(architectural,config,input),seconds:architecturalTime}});
  if((i+1)%20===0)console.log('Processed',i+1,'/',dataset.plazas.length);
}
const summarize=which=>{
  const values=result.map(site=>site[which]);
  return {plazas:values.length,furnished:values.filter(site=>site.nonBollard).length,nonBollard:values.reduce((sum,site)=>sum+site.nonBollard,0),
    trees:values.reduce((sum,site)=>sum+site.trees,0),benches:values.reduce((sum,site)=>sum+site.benches,0),
    medianCoverage:quantile(values.map(site=>site.coverage),0.5),
    clearanceComponentChanges:values.filter(site=>site.components.some(component=>component.after!==component.before)).length,
    terminalPairLossSites:values.filter(site=>site.components.some(component=>component.lostPairs>0)).length,
    lostTerminalSites:values.filter(site=>site.components.some(component=>component.lostTerminals>0)).length,
    medianSeconds:quantile(values.map(site=>site.seconds),0.5),p95Seconds:quantile(values.map(site=>site.seconds),0.95)};
};
const summary={seed,method:'Paired local replay from identical exported pre-furniture spatial context; no city regeneration. Excludes civic plaza. Full-city adjacency and original mixed-precision masks may differ from local reconstruction.',
  sourceFurnished:result.filter(site=>site.sourceCount).length,sourceNonBollard:result.reduce((sum,site)=>sum+site.sourceCount,0),
  baseline:summarize('baseline'),architectural:summarize('architectural')};
console.log(JSON.stringify(summary,null,2));
if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify({summary,result}));
