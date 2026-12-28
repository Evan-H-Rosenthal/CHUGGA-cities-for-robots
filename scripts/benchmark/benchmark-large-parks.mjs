import fs from 'node:fs/promises';
import path from 'node:path';
import { createMapCheckpoints, defaults } from '../../public/vendor/mapgenerator/engine.mjs';
import { expandedDefaults, streetGenerationSettings } from '../../src/engine/roads/mapgenerator-profiles.js';
import { buildPedestrianSemantics, createPedestrianStages } from '../../src/engine/pipeline/stages/index.js';
import { parkPathDefaults } from '../../src/engine/parks/large-park-settings.js';
import { robotDefaults } from '../../src/engine/pedestrian/robot.js';
import { createParkContactSheet } from '../../src/exporters/parks/large-park-diagrams.js';

const [directory,seed='42',rawWidth='500',rawHeight=rawWidth,mode='full']=process.argv.slice(2);
if(!directory)throw new Error('Usage: node scripts/benchmark/benchmark-large-parks.mjs <directory> <seed> <width> <height> [full|park-only]');
const width=Number(rawWidth),height=Number(rawHeight);
const settings={...streetGenerationSettings({...defaults,width,height,radials:1},true),designRadialCenters:true,repairCircularRings:true,rebuildRadialGraph:true,upstreamCivicCenters:true};
const options={metricStreets:true,expandedSettings:expandedDefaults,designedPlazas:true,composedPlazas:true,refinedUrban:true,architecturalPlazas:true,activityPlazas:true};
const started=performance.now(),report=update=>console.log(seed,update.message);
const checkpoints=await createMapCheckpoints(seed,settings);
const city=await checkpoints.streets(settings);
const stages=createPedestrianStages(city,{...options,largeParkArchitecture:true});
const streetPreview=stages.preview(),legacy=createPedestrianStages(city,options),legacyPreview=legacy.preview();
const parkStarted=performance.now();
const parks=stages.parks(report,parkPathDefaults,robotDefaults);
const replay=stages.parks(undefined,parkPathDefaults,robotDefaults);
const result={schema:'chugga-large-parks-evaluation/1',seed,settings,pathSettings:parkPathDefaults,robot:robotDefaults,mode,
  parkSeconds:(performance.now()-parkStarted)/2000,deterministic:JSON.stringify(parks)===JSON.stringify(replay),
  unchangedStreetPavement:JSON.stringify(streetPreview.pavement)===JSON.stringify(legacyPreview.pavement),parks};
await fs.mkdir(directory,{recursive:true});
const filename=path.join(directory,seed+'-'+width+'x'+height+'.json');
await fs.writeFile(filename,JSON.stringify(result));
await fs.writeFile(filename.replace('.json','.svg'),createParkContactSheet(parks,seed));
console.log(seed,'park checkpoint',JSON.stringify(parks.map(park=>({id:park.id,program:park.program,gates:park.entrances.length,facilities:park.statistics.facilityCount,validation:park.validation,area:park.analysis.area,paths:park.statistics.pathLengths}))));
if(mode==='full') {
  const built=await checkpoints.buildings(settings),ground=stages.buildings(built,report).ground(report),preview=ground.preview();
  const model=ground.furniture(report,undefined,robotDefaults),final=buildPedestrianSemantics(model,robotDefaults);
  result.parks=final.largeParkArchitecture;result.finalValidation=final.validation;result.robot=final.robot;
  if(seed==='42'){
    const original=legacy.buildings(built).ground().preview();
    result.unchangedMiniParkPaths=JSON.stringify(original.smallParkPaths)===JSON.stringify(preview.smallParkPaths);
  }
  result.seconds=(performance.now()-started)/1000;
  await fs.writeFile(filename,JSON.stringify(result));
  await fs.writeFile(filename.replace('.json','.svg'),createParkContactSheet(result.parks,seed));
  console.log(seed,'final',JSON.stringify({validation:final.validation,parks:final.largeParkArchitecture.map(park=>({id:park.id,validation:park.validation})),unchangedMiniParkPaths:result.unchangedMiniParkPaths}));
}
