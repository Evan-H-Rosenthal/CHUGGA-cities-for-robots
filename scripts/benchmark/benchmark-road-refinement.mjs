import fs from 'node:fs/promises';
import path from 'node:path';
import {createMapCheckpoints} from '../../public/vendor/mapgenerator/engine.mjs';
import {createPedestrianStages} from '../../src/engine/pipeline/stages/index.js';
import {inspectTrafficApproaches} from '../../src/engine/roads/road-refinement.js';
import {createRoadSvg} from '../../src/exporters/roads/road-export.js';
const [directory,...args]=process.argv.slice(2);
const corridorCheck=args.includes('--corridors');
const surfaceIntegrity=corridorCheck||args.includes('--surface');
const seeds=args.filter(arg=>arg!=='--surface'&&arg!=='--corridors');
await fs.mkdir(directory,{recursive:true});
const names=await fs.readdir('Workspace');
for(const seed of seeds){
  const reference=names.find(n=>n.startsWith('CHUGGA-roads-'+seed+'-')&&!n.endsWith('.zip'));
  if(!reference)throw new Error('Missing exported regression seed '+seed);
  const baseline=JSON.parse(await fs.readFile(path.join('Workspace',reference,'roads.json'),'utf8')),settings=baseline.stageInputs[1].settings,streetSettings=baseline.stageInputs[1].streetSettings;
  const start=performance.now(),session=await createMapCheckpoints(seed,{...baseline.stageInputs[0].settings,designRadialCenters:true,repairCircularRings:true,rebuildRadialGraph:true,upstreamCivicCenters:true}),street=await session.streets({...settings,designRadialCenters:true,repairCircularRings:true,rebuildRadialGraph:true,upstreamCivicCenters:true});
  console.log(seed,'native roads ready',street.blocks.length);
  const stages=createPedestrianStages(street,{metricStreets:true,expandedSettings:streetSettings,designedPlazas:true,composedPlazas:true,refinedUrban:true,roadRefinement:true,corridorCheck,surfaceIntegrity,refineParcelNetwork:session.refineParcelNetwork});
  const road=stages.roadsExport(inspectTrafficApproaches(baseline.intersectionTraffic)),report={schema:'chugga-road-refinement/1',seed,world:{width:street.width,height:street.height},stageInputs:baseline.stageInputs.slice(0,2).map(input=>({...input,roadRefinement:true,corridorCheck,surfaceIntegrity})),...road.roadRefinement,baselineExportTraffic:inspectTrafficApproaches(baseline.intersectionTraffic),baselineSource:reference,seconds:(performance.now()-start)/1000,blocks:street.blocks.length};
  const examples=report.surface?[]:(seed==='1788529936'?[135,136]:seed==='2765743710'?[65]:[1,219]).map(id=>{
    const original=baseline.intersectionTraffic.find(j=>j.id===id);
    const nearest=road.intersectionTraffic.map(j=>({id:j.id,at:j.at,approaches:j.approaches.length,distance:Math.hypot(j.at[0]-original.at[0],j.at[1]-original.at[1])})).sort((a,b)=>a.distance-b.distance).slice(0,3);
    const connections=(road.networkConnections??[]).filter(j=>Math.hypot(j.at[0]-original.at[0],j.at[1]-original.at[1])<6).map(j=>({id:j.id,at:j.at,approaches:j.legs.length,trafficJunction:j.trafficJunction}));
    return {id,at:original.at,originalApproaches:original.approaches.length,nearest,connections};
  });
  report.examples=examples;
  const folder=path.join(directory,seed);await fs.mkdir(folder,{recursive:true});
  await fs.writeFile(path.join(folder,'roads.json'),JSON.stringify(road));await fs.writeFile(path.join(folder,'road-network.svg'),createRoadSvg(road));await fs.writeFile(path.join(folder,'road-diagnostics.svg'),createRoadSvg(road,true));await fs.writeFile(path.join(folder,'road-refinement-diagnostics.json'),JSON.stringify(report,null,2));
  if(corridorCheck)console.log(seed,report.corridors.before.counts,report.corridors.after.counts,report.corridors.repairs.map(r=>r.method),report.surface.seamFailures);else console.log(seed,JSON.stringify({before:report.before.counts,after:report.after.counts,trafficBefore:report.baselineExportTraffic,trafficAfter:report.exportedTraffic,repairs:report.repairs.length,examples,seconds:report.seconds,components:[report.before.components,report.after.components],blocks:report.blocks}));
}
