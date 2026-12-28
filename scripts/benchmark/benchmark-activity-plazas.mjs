import fs from 'node:fs/promises';
import path from 'node:path';
import { createMapCheckpoints, defaults } from '../../public/vendor/mapgenerator/engine.mjs';
import { expandedDefaults, streetGenerationSettings } from '../../src/engine/roads/mapgenerator-profiles.js';
import { createPedestrianStages, buildPedestrianSemantics } from '../../src/engine/pipeline/stages/index.js';
import { createPlazaDataset } from '../../src/exporters/plazas/plaza-dataset.js';
import { createPlazaPdf } from '../../src/exporters/plazas/plaza-contact-sheets.js';
import { architecturalTraceRecords } from '../../src/exporters/plazas/plaza-export-validation.js';
import { amenityDefaults } from '../../src/engine/plazas/plaza-activity-settings.js';
import { robotDefaults } from '../../src/engine/pedestrian/robot.js';

const [output, reference, ...seeds] = process.argv.slice(2);
if (!output || !reference || !seeds.length) throw new Error('Usage: node scripts/benchmark/benchmark-activity-plazas.mjs <output-dir> <reference-plazas.json> <seed> [seed...]');
const referenceData = JSON.parse(await fs.readFile(reference,'utf8')).metadata;
const report = message => console.log(message);
await fs.mkdir(output,{recursive:true});

const counts = items => Object.fromEntries([...new Set(items.map(item=>item.assetVariant??item.kind))].sort().map(kind=>[kind,items.filter(item=>(item.assetVariant??item.kind)===kind).length]));
const median = values => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]??0;
function summarize(dataset,trace,after,seconds) {
  const ordinary=dataset.plazas.filter(plaza=>!plaza.design?.civic), own=ordinary.flatMap(plaza=>plaza.furniture.filter(item=>item.belongsToPlaza&&item.kind!=='bollard'));
  return {seconds,ordinary:ordinary.length,civic:dataset.plazaCount-ordinary.length,
    furnished:ordinary.filter(plaza=>plaza.furniture.some(item=>item.belongsToPlaza&&item.kind!=='bollard')).length,
    socialPlazas:ordinary.filter(plaza=>plaza.furniture.some(item=>item.belongsToPlaza&&item.kind==='tableSet')).length,
    counts:counts(own),medianCoverage:median(ordinary.map(plaza=>plaza.statistics?.coverage??0)),medianOperatingCoverage:median(ordinary.map(plaza=>plaza.statistics?.operatingCoverage??0)),
    installedBays:ordinary.reduce((sum,plaza)=>sum+(plaza.statistics?.installedBays??0),0),
    pads:ordinary.reduce((sum,plaza)=>sum+(plaza.design?.architectural?.activity?.pads.length??0),0),
    patches:ordinary.reduce((sum,plaza)=>sum+(plaza.design?.architectural?.activity?.patches.length??0),0),
    unlinkedTerminals:ordinary.reduce((sum,plaza)=>sum+(plaza.statistics?.unlinkedTerminals??0),0),
    inaccessible:ordinary.filter(plaza=>!plaza.robotAccessible).map(plaza=>plaza.id),
    rejectionCounts:trace.reduce((sum,record)=>{for(const [key,count] of Object.entries(record.rejectionCounts)){const reason=key.split(':').at(-1);sum[reason]=(sum[reason]??0)+count;}return sum;},{}),
    amenityAllocation:dataset.metadata.amenityAllocation,validation:after.validation};
}
for(const seed of seeds) {
  const main=String(seed)===String(referenceData.seed);
  const stage=referenceData.stageInputs.find(input=>input.stage===5);
  const settings={...(main?stage.settings:streetGenerationSettings({...defaults,width:350,height:350,radials:1},true)),
    designRadialCenters:true,repairCircularRings:true,rebuildRadialGraph:true,upstreamCivicCenters:true};
  const robot=stage.robot??robotDefaults, streetSettings=stage.streetSettings??expandedDefaults;
  report('Generating common ground for '+seed);
  const session=await createMapCheckpoints(seed,settings);
  const streets=createPedestrianStages(await session.streets(settings),{metricStreets:true,expandedSettings:streetSettings,designedPlazas:true,composedPlazas:true,refinedUrban:true,architecturalPlazas:true,tracePlazas:true});
  const city=await session.buildings(settings),ground=streets.buildings(city).ground(),before=ground.preview();
  const directory=path.join(output,seed);await fs.mkdir(directory,{recursive:true});
  const result={seed,world:{width:city.width,height:city.height},settings,streetSettings,robot};
  let baseline;
  for(const programmed of [false,true]){
    const label=programmed?'activity-programming':'rooms-rails-bays';
    report(seed+' '+label+' furniture');const start=performance.now();
    const model=ground.furniture(undefined,amenityDefaults,robot,programmed),after=buildPedestrianSemantics(model,robot);
    const seconds=(performance.now()-start)/1000;
    const stageInputs=[{stage:5,seed,settings,streetSettings,robot,architecturalPlazas:true,activityPlazas:programmed,amenitySettings:amenityDefaults}];
    const dataset=createPlazaDataset({city,before,after,model,stageInputs,revision:'local-evaluation',sourceModified:true});
    const trace=architecturalTraceRecords(model);
    result[label]=summarize(dataset,trace,after,seconds);
    const snapshot=dataset.plazas.map(plaza=>({id:plaza.id,boundary:plaza.boundary,civic:!!plaza.design?.civic,robotAccessible:plaza.robotAccessible,
      furniture:plaza.furniture.filter(item=>item.belongsToPlaza).map(({kind,assetVariant,geometry,occupiedGeometry})=>({kind,assetVariant,geometry,occupiedGeometry})),
      terminals:plaza.design?.architectural?.terminals??[]}));
    if(!programmed)baseline=snapshot;
    else result.comparison={identicalBoundaries:snapshot.length===baseline.length&&snapshot.every((plaza,i)=>JSON.stringify(plaza.boundary)===JSON.stringify(baseline[i].boundary)),
      civicFurnitureIdentical:snapshot.filter(plaza=>plaza.civic).every(plaza=>JSON.stringify(plaza.furniture)===JSON.stringify(baseline.find(old=>old.id===plaza.id)?.furniture)),
      newlyInaccessible:snapshot.filter(plaza=>!plaza.robotAccessible&&baseline.find(old=>old.id===plaza.id)?.robotAccessible).map(plaza=>plaza.id)};
    const destination=path.join(directory,label);await fs.mkdir(destination,{recursive:true});
    await fs.writeFile(path.join(destination,'plazas.json'),JSON.stringify(dataset));
    await fs.writeFile(path.join(destination,'plaza-generation-diagnostics.json'),JSON.stringify({metadata:dataset.metadata,plazas:trace}));
    await fs.writeFile(path.join(destination,'plaza-contact-sheets.pdf'),Buffer.from(await (await createPlazaPdf(dataset)).arrayBuffer()));
    await fs.writeFile(path.join(destination,'evaluation-summary.json'),JSON.stringify(result[label],null,2));
    report(seed+' '+label+' completed '+JSON.stringify({counts:result[label].counts,seconds,social:result[label].socialPlazas,unlinked:result[label].unlinkedTerminals}));
  }
  await fs.writeFile(path.join(directory,'comparison.json'),JSON.stringify(result,null,2));
  report('Completed '+seed+' '+JSON.stringify(result.comparison));
}
