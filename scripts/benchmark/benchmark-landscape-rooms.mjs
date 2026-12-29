import fs from 'node:fs/promises';
import path from 'node:path';
import { createMapCheckpoints, defaults } from '../../public/vendor/mapgenerator/engine.mjs';
import { expandedDefaults, streetGenerationSettings } from '../../src/engine/roads/mapgenerator-profiles.js';
import { createPedestrianStages, buildPedestrianSemantics } from '../../src/engine/pipeline/stages/index.js';
import { parkPathDefaults } from '../../src/engine/parks/large-park-settings.js';
import { robotDefaults } from '../../src/engine/pedestrian/robot.js';
import { createParkContactSheet } from '../../src/exporters/parks/large-park-diagrams.js';
import { parkLayoutDiagnostics } from '../../src/engine/parks/park-layout-diagnostics.js';
import { readGeometry, intersection } from '../../src/engine/geometry/geometry.js';

const [destination,seedFilter='all',mode='reference']=process.argv.slice(2);
if(!destination)throw new Error('Usage: node scripts/benchmark/benchmark-landscape-rooms.mjs <output> <seed|all> [reference|unseen|unseen-full|baseline-only]');
const options={metricStreets:true,designedPlazas:true,composedPlazas:true,refinedUrban:true,architecturalPlazas:true,activityPlazas:true,largeParkArchitecture:true};
const reference=[];
for(const entry of await fs.readdir('Workspace',{withFileTypes:true}))if(entry.isDirectory()&&entry.name.startsWith('CHUGGA-large-parks-')){
  const file=path.join('Workspace',entry.name,'large-park-architecture.json');
  const data=JSON.parse(await fs.readFile(file,'utf8'));
  if(data.experimentVersion==='large-park-architecture-v1')reference.push({...data,source:file});
}
await fs.mkdir(destination,{recursive:true});
function metrics(parks){return parks.map(park=>({id:park.id,program:park.program,...parkLayoutDiagnostics(park)}));}
if(mode==='baseline-only'){
  const evidence=reference.map(data=>({seed:data.seed,source:data.source,stage:data.checkpointStage,world:data.world,parks:metrics(data.parks)}));
  await fs.writeFile(path.join(destination,'exported-baseline-metrics.json'),JSON.stringify(evidence,null,2));
  console.log(JSON.stringify(evidence.map(s=>({seed:s.seed,parks:s.parks.map(p=>({id:p.id,majorNearBoundary:p.majorNearBoundaryShare,straight:p.straightPathLengthShare,lawn:p.largestLawnShare,scenic:p.pathLengths.scenic,facilities:p.facilityCount}))})),null,2));
  process.exit(0);
}

const unseen=['98731','612905','203109','234875','65107'].map(seed=>({seed,world:{width:500,height:500},engineSettings:streetGenerationSettings({...defaults,width:500,height:500,radials:1},true),streetSettings:expandedDefaults,parkSettings:parkPathDefaults,robot:robotDefaults}));
const inputs=(mode.startsWith('unseen')?unseen:reference).filter(input=>seedFilter==='all'||input.seed===seedFilter);
if(!inputs.length)throw new Error('No matching benchmark input.');
for(const input of inputs){
  const {seed}=input,settings={...input.engineSettings,designRadialCenters:true,repairCircularRings:true,rebuildRadialGraph:true,upstreamCivicCenters:true};
  const config={...options,expandedSettings:input.streetSettings};
  console.log(seed,'generating common streets');const session=await createMapCheckpoints(seed,settings),city=await session.streets(settings);
  const old=createPedestrianStages(city,config),next=createPedestrianStages(city,{...config,landscapeRooms:true});
  const pavementIdentical=JSON.stringify(old.preview().pavement)===JSON.stringify(next.preview().pavement);
  const start=performance.now(),legacy=old.parks(undefined,input.parkSettings,input.robot),oldSeconds=(performance.now()-start)/1000;
  const nextStart=performance.now(),parks=next.parks(undefined,input.parkSettings,input.robot),seconds=(performance.now()-nextStart)/1000;
  const replay=next.parks(undefined,input.parkSettings,input.robot);
  const overlap=parks.map(park=>{const original=input.parks?.find(p=>p.id===park.id);const geometry=readGeometry(park.boundary);
    return {id:park.id,sourceAreaOverlap:original?intersection(geometry,readGeometry(original.boundary)).getArea()/Math.max(geometry.getArea(),original.analysis.area):null};});
  const comparison={seed,world:input.world,settings,streetSettings:input.streetSettings,parkSettings:input.parkSettings,robot:input.robot,
    source:input.source??null,sourceStage:input.checkpointStage??null,sourceMetrics:input.parks?metrics(input.parks):null,sourceAreaOverlap:overlap,
    pavementIdentical,deterministic:JSON.stringify(parks)===JSON.stringify(replay),sameRegeneratedParkBoundaries:JSON.stringify(legacy.map(p=>p.boundary))===JSON.stringify(parks.map(p=>p.boundary)),
    oldSeconds,seconds,legacyMetrics:metrics(legacy),newMetrics:metrics(parks),legacy,parks};
  const folder=path.join(destination,seed);await fs.mkdir(folder,{recursive:true});
  const save=async()=>{
    await fs.writeFile(path.join(folder,'comparison.json'),JSON.stringify(comparison));
    await fs.writeFile(path.join(folder,'legacy-contact-sheet.svg'),createParkContactSheet(legacy,seed));
    await fs.writeFile(path.join(folder,'landscape-contact-sheet.svg'),createParkContactSheet(comparison.parks,seed));
  };
  await save();console.log(seed,'park stage',JSON.stringify({pavementIdentical,deterministic:comparison.deterministic,sourceAreaOverlap:overlap,parks:parks.map(p=>({id:p.id,rooms:p.rooms.length,facilities:p.facilities.length,loops:p.loops.length,validation:p.validation}))}));
  if(mode==='unseen-full'){
    const built=await session.buildings(settings),ground=next.buildings(built).ground(),preview=ground.preview();
    const legacyGround=old.buildings(built).ground().preview();
    comparison.miniParkPathsIdentical=JSON.stringify(preview.smallParkPaths)===JSON.stringify(legacyGround.smallParkPaths);
    const model=ground.furniture(undefined,undefined,input.robot),final=buildPedestrianSemantics(model,input.robot);
    comparison.parks=final.largeParkArchitecture;comparison.newMetrics=metrics(comparison.parks);comparison.finalValidation=final.validation;
    await save();console.log(seed,'full validation',JSON.stringify({miniParkPathsIdentical:comparison.miniParkPathsIdentical,parks:comparison.parks.map(p=>p.validation),surfaceIssues:final.validation.invalidPolygons.length+final.validation.overlappingSurfaces.length}));
  }
}
