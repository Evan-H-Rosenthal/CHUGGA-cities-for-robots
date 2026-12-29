import fs from 'node:fs/promises';
import path from 'node:path';
import { createMapCheckpoints, defaults } from '../../public/vendor/mapgenerator/engine.mjs';
import { expandedDefaults, streetGenerationSettings } from '../../src/engine/roads/mapgenerator-profiles.js';
import { createPedestrianStages, buildPedestrianSemantics } from '../../src/engine/pipeline/stages/index.js';
import { parkPathDefaults } from '../../src/engine/parks/large-park-settings.js';
import { robotDefaults } from '../../src/engine/pedestrian/robot.js';
import { createParkContactSheet } from '../../src/exporters/parks/large-park-diagrams.js';
import { planLandscapeComposition } from '../../src/engine/parks/landscape-composition-planner.js';
import { compositionDiagnostics } from '../../src/engine/parks/landscape-composition-diagnostics.js';
import { readGeometry, intersection, polygon, subtract } from '../../src/engine/geometry/geometry.js';

const [destination,seedFilter='all',mode='reference']=process.argv.slice(2);
if(!destination)throw new Error('Usage: node scripts/benchmark/benchmark-landscape-composition.mjs <output> <seed|all> [reference|unseen|unseen-full|baseline-only|summary|synthetic]');
const options={metricStreets:true,designedPlazas:true,composedPlazas:true,refinedUrban:true,architecturalPlazas:true,activityPlazas:true,largeParkArchitecture:true};
const reference=[];
for(const entry of await fs.readdir('Workspace',{withFileTypes:true}))if(entry.isDirectory()&&entry.name.startsWith('CHUGGA-large-parks-')){
  const file=path.join('Workspace',entry.name,'large-park-architecture.json');
  const data=JSON.parse(await fs.readFile(file,'utf8'));
  if(data.experimentVersion==='landscape-rooms-v1'&&['1497451307','1727481571','1831541653','2024900355','208120727','2395759561','2438851758'].includes(String(data.seed)))reference.push({...data,source:file});
}
await fs.mkdir(destination,{recursive:true});
function metrics(parks){return parks.map(park=>({id:park.id,program:park.program,...compositionDiagnostics(park)}));}
if(mode==='synthetic'){
  const fixtures={strip:[[0,0],[185,0],[185,30],[0,30]],triangle:[[0,0],[100,0],[27,58]],concave:[[0,0],[120,0],[120,37],[55,37],[55,115],[0,115]],large:[[0,0],[197,0],[197,154],[0,154]]};
  const records=[];
  for(const [id,coordinates] of Object.entries(fixtures)){
    const shape=polygon(coordinates),land=shape.buffer(2.4),pavement=subtract(land.buffer(8),land);
    const result=planLandscapeComposition({id,shape,land,pavement,seed:'16603'});
    records.push(result.record);
    console.log(id,result.record.concept,result.record.validation);
  }
  const folder=path.join(destination,'synthetic');await fs.mkdir(folder,{recursive:true});
  await fs.writeFile(path.join(folder,'parks.json'),JSON.stringify(records));
  await fs.writeFile(path.join(folder,'contact-sheet.svg'),createParkContactSheet(records,'16603'));
  process.exit(0);
}
if(mode==='summary'){
  const rows=[];
  for(const folder of await fs.readdir(destination,{withFileTypes:true})){
    if(!folder.isDirectory()||folder.name==='synthetic')continue;
    const base=path.join(destination,folder.name),file=path.join(base,'comparison.json');
    const record=JSON.parse(await fs.readFile(file,'utf8'));
    if(record.source){const source=reference.find(entry=>entry.seed===record.seed);if(source)record.sourceMetrics=metrics(source.parks);}
    record.legacyMetrics=metrics(record.legacy);
    for(const park of record.parks)park.layoutDiagnostics=compositionDiagnostics(park);
    record.newMetrics=metrics(record.parks);
    if(record.source||record.finalValidation){
      await fs.writeFile(file,JSON.stringify(record));
      await fs.writeFile(path.join(base,'composition-contact-sheet.svg'),createParkContactSheet(record.parks,record.seed));
    }
    rows.push({seed:record.seed,world:record.world,source:record.source,stage:record.finalValidation?7:3,deterministic:record.deterministic,
      pavementIdentical:record.pavementIdentical,sameRegeneratedParkBoundaries:record.sameRegeneratedParkBoundaries,
      sourceAreaOverlap:record.sourceAreaOverlap,legacyRegenerated:record.legacyRegenerated??true,miniParkPathsIdentical:record.miniParkPathsIdentical??null,
      invalidPolygons:record.finalValidation?.invalidPolygons.length??null,overlappingSurfaces:record.finalValidation?.overlappingSurfaces.length??null,
      oldSeconds:record.oldSeconds,seconds:record.seconds,sourceMetrics:record.sourceMetrics,legacyMetrics:record.legacyMetrics,newMetrics:record.newMetrics,
      selectedConcepts:record.parks.map(park=>({id:park.id,concept:park.concept,validation:park.validation,candidates:park.composition.candidates.map(c=>({concept:c.concept,accepted:c.accepted,reason:c.reason,score:c.score}))}))});
  }
  const syntheticFile=path.join(destination,'synthetic','parks.json');
  let synthetic=[];
  try{const parks=JSON.parse(await fs.readFile(syntheticFile,'utf8'));for(const park of parks)park.layoutDiagnostics=compositionDiagnostics(park);synthetic=metrics(parks);await fs.writeFile(syntheticFile,JSON.stringify(parks));await fs.writeFile(path.join(destination,'synthetic','contact-sheet.svg'),createParkContactSheet(parks,'16603'));}catch(error){if(error.code!=='ENOENT')throw error;}
  await fs.writeFile(path.join(destination,'evaluation-summary.json'),JSON.stringify({schema:'chugga-landscape-composition-evaluation/1',units:'meters',seeds:rows,synthetic},null,2));
  console.log(rows.map(row=>({seed:row.seed,stage:row.stage,parks:row.newMetrics.length,deterministic:row.deterministic,invalidPolygons:row.invalidPolygons,overlappingSurfaces:row.overlappingSurfaces})));
  process.exit(0);
}
if(mode==='baseline-only'){
  const evidence=reference.map(data=>({seed:data.seed,source:data.source,stage:data.checkpointStage,world:data.world,parks:metrics(data.parks)}));
  await fs.writeFile(path.join(destination,'exported-baseline-metrics.json'),JSON.stringify(evidence,null,2));
  console.log(JSON.stringify(evidence.map(s=>({seed:s.seed,parks:s.parks.map(p=>({id:p.id,majorNearBoundary:p.majorNearBoundaryShare,straight:p.straightPathLengthShare,lawn:p.largestLawnShare,scenic:p.pathLengths.scenic,facilities:p.facilityCount}))})),null,2));
  process.exit(0);
}

const unseen=[...['76189493','802137','49301472','172204'].map(seed=>({seed,width:500,height:500})),{seed:'63812751',width:750,height:600},{seed:'89100427',width:750,height:600}].map(({seed,width,height})=>({seed,world:{width,height},engineSettings:streetGenerationSettings({...defaults,width,height,radials:1},true),streetSettings:expandedDefaults,parkSettings:parkPathDefaults,robot:robotDefaults}));
const inputs=(mode.startsWith('unseen')?unseen:reference).filter(input=>seedFilter==='all'||input.seed===seedFilter);
if(!inputs.length)throw new Error('No matching benchmark input.');
for(const input of inputs){
  const {seed}=input,settings={...input.engineSettings,designRadialCenters:true,repairCircularRings:true,rebuildRadialGraph:true,upstreamCivicCenters:true};
  const config={...options,expandedSettings:input.streetSettings};
  console.log(seed,'generating common streets');const session=await createMapCheckpoints(seed,settings),city=await session.streets(settings);
  const old=createPedestrianStages(city,{...config,landscapeRooms:true}),next=createPedestrianStages(city,{...config,landscapeComposition:true});
  const pavementIdentical=JSON.stringify(old.preview().pavement)===JSON.stringify(next.preview().pavement);
  const start=performance.now();let legacy,legacyRegenerated=true;
  console.log(seed,'legacy park stage');
  try{legacy=old.parks(undefined,input.parkSettings,input.robot);}catch(error){if(!input.parks)throw error;legacy=input.parks;legacyRegenerated=false;console.log(seed,'legacy regeneration error',String(error.message??error),'using actual exported baseline');}
  const oldSeconds=(performance.now()-start)/1000;console.log(seed,'composition park stage');
  const nextStart=performance.now(),parks=next.parks(undefined,input.parkSettings,input.robot),seconds=(performance.now()-nextStart)/1000;
  const replay=next.parks(undefined,input.parkSettings,input.robot);
  const overlap=parks.map(park=>{const original=input.parks?.find(p=>p.id===park.id);const geometry=readGeometry(park.boundary);
    return {id:park.id,sourceAreaOverlap:original?intersection(geometry,readGeometry(original.boundary)).getArea()/Math.max(geometry.getArea(),original.analysis.area):null};});
  const comparison={seed,world:input.world,settings,streetSettings:input.streetSettings,parkSettings:input.parkSettings,robot:input.robot,
    source:input.source??null,sourceStage:input.checkpointStage??null,sourceMetrics:input.parks?metrics(input.parks):null,sourceAreaOverlap:overlap,
    legacyRegenerated,pavementIdentical,deterministic:JSON.stringify(parks)===JSON.stringify(replay),sameRegeneratedParkBoundaries:JSON.stringify(legacy.map(p=>p.boundary))===JSON.stringify(parks.map(p=>p.boundary)),
    oldSeconds,seconds,legacyMetrics:metrics(legacy),newMetrics:metrics(parks),legacy,parks};
  const folder=path.join(destination,seed);await fs.mkdir(folder,{recursive:true});
  const save=async()=>{
    await fs.writeFile(path.join(folder,'comparison.json'),JSON.stringify(comparison));
    await fs.writeFile(path.join(folder,'legacy-contact-sheet.svg'),createParkContactSheet(legacy,seed));
    await fs.writeFile(path.join(folder,'composition-contact-sheet.svg'),createParkContactSheet(comparison.parks,seed));
  };
  await save();console.log(seed,'park stage',JSON.stringify({legacyRegenerated,pavementIdentical,deterministic:comparison.deterministic,sourceAreaOverlap:overlap,parks:parks.map(p=>({id:p.id,concept:p.concept,facilities:p.facilities.length,loops:p.loops.length,validation:p.validation}))}));
  if(mode==='unseen-full'||mode==='reference-full'){
    await fs.writeFile(path.join(folder,'park-stage-comparison.json'),JSON.stringify(comparison));
    const built=await session.buildings(settings),ground=next.buildings(built).ground(),preview=ground.preview();
    const legacyGround=old.buildings(built).ground().preview();
    comparison.miniParkPathsIdentical=JSON.stringify(preview.smallParkPaths)===JSON.stringify(legacyGround.smallParkPaths);
    const model=ground.furniture(undefined,undefined,input.robot),final=buildPedestrianSemantics(model,input.robot);
    comparison.parks=final.largeParkArchitecture;comparison.newMetrics=metrics(comparison.parks);comparison.finalValidation=final.validation;
    await save();console.log(seed,'full validation',JSON.stringify({miniParkPathsIdentical:comparison.miniParkPathsIdentical,parks:comparison.parks.map(p=>p.validation),surfaceIssues:final.validation.invalidPolygons.length+final.validation.overlappingSurfaces.length}));
  }
}
