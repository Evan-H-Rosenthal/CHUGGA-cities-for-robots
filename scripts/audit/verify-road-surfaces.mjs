import fs from 'node:fs';
import { readGeometry, polygon, intersection, point, subtract, localPolygons, union, spatialIndex } from '../../src/engine/geometry/geometry.js';
import { validateSurface } from '../../src/engine/roads/road-surface.js';
import { createRoadSvg } from '../../src/exporters/roads/road-export.js';
import { surfaceBand } from '../../src/engine/geometry/geometry.js';

const root=process.argv[2];
for(const seed of fs.readdirSync(root)){
  const path=root+'/'+seed+'/';
  if(!fs.existsSync(path+'road-refinement-diagnostics.json'))continue;
  const info=JSON.parse(fs.readFileSync(path+'road-refinement-diagnostics.json'));
  const road=JSON.parse(fs.readFileSync(path+'roads.json'));
  const original=JSON.parse(fs.readFileSync('Workspace/'+info.baselineSource+'/roads.json'));
  const bounds=polygon([[0,0],[road.width,0],[road.width,road.height],[0,road.height]]);
  const profiles=road.laneLayout.configurations.map(({id,left,right,width,centerline})=>{
    const shape=readGeometry(centerline);
    return {id,left,right,width,shape,pavement:intersection(surfaceBand(shape,left,right),bounds)};
  });
  const surface=validateSurface(profiles,readGeometry(road.pavement),bounds,road.laneLayout.lanes);
  const findOriginal=localPolygons(readGeometry(original.pavement),24);
  for(const loop of surface.loops){
    const profile=profiles.find(p=>p.id===loop.road);
    const disk=intersection(point(loop.at).buffer(.9*Math.min(-profile.left,profile.right),32),bounds);
    loop.previousMissingArea=subtract(disk,union(findOriginal(loop.at))).getArea();
  }
  const counts=surface.issues.reduce((counts,item)=>{counts[item.kind]=(counts[item.kind]??0)+1;return counts;},{});
  surface.counts=counts;
  const summary={seed,loops:surface.loops.map(loop=>[loop.previousMissingArea,loop.missingArea]),counts,components:[info.before.components,info.after.components],repairs:info.repairCounts};
  console.log(JSON.stringify(summary));
  if(surface.seamFailures||info.after.components>info.before.components)process.exitCode=1;
  road.roadRefinement.surface=info.surface=surface;
  fs.writeFileSync(path+'road-refinement-diagnostics.json',JSON.stringify(info,null,2));
  fs.writeFileSync(path+'roads.json',JSON.stringify(road));
  fs.writeFileSync(path+'road-diagnostics.svg',createRoadSvg(road,true));
}
