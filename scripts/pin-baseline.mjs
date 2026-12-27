import { defaultCheckpoint, resolveCheckpoint } from '../src/engine/pipeline/checkpoints.js';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { buildEngine } from '../vendor/mapgenerator/build.mjs';
import { expandedDefaults, streetGenerationSettings } from '../src/city/mapgenerator-profiles.js';
import { robotDefaults } from '../src/city/semantics/robot.js';
import { amenityDefaults } from '../src/city/semantics/plaza-activity-settings.js';
import { createPedestrianStages, buildPedestrianSemantics } from '../src/city/semantics/index.js';
import { inspectTrafficApproaches } from '../src/city/semantics/road-refinement.js';

const cases = ['2869955579','540810844','1622297815','2378081591','2830733702'];
const [seed, run] = process.argv.slice(2);
if (!cases.includes(seed) || !/^[\w-]+$/.test(run ?? '')) throw Error('Expected a reference seed and a unique run name');
const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const readHash = file => sha(fs.readFileSync(file));
const dir = 'Exports/baselines/'+run+'/'+seed;
fs.mkdirSync('Exports/baselines/'+run,{recursive:true});
fs.mkdirSync(dir);
const revision = git('rev-parse','HEAD');
const changes = git('status','--porcelain','-uno');
if (changes) throw Error('Tracked changes: '+changes);
const enginePath = dir+'/engine.mjs';
await buildEngine(enginePath);
const { createMapCheckpoints, defaults } = await import('../'+enginePath);
const features = resolveCheckpoint(defaultCheckpoint);
const settings = {...streetGenerationSettings(defaults,true),designRadialCenters: features.designedPlazas,repairCircularRings: features.composedPlazas,rebuildRadialGraph: features.composedPlazas,upstreamCivicCenters: features.upstreamCivic};
const robot = robotDefaults;
const probabilities = {ParkManager:33,'ProbableTrain Modified':33,Cells:34};
const options = {metricStreets: features.linearGeneration,expandedSettings:expandedDefaults,designedPlazas: features.designedPlazas,composedPlazas: features.composedPlazas,
  refinedUrban: features.upstreamCivic,tracePlazas: features.upstreamCivic,architecturalPlazas: features.architecturalPlazas,activityPlazas: features.activityPlazas,miniParkAlgorithms: features.miniParkAlgorithms,
  corridorCheck: features.corridorCheck,surfaceIntegrity: features.surfaceIntegrity,roadRefinement: features.roadRefinement,miniParkRobot:robot,
  largeParkArchitecture:false,landscapeRooms:false,landscapeComposition:false};
const pick = keys => Object.fromEntries(keys.map(k=>[k,settings[k]]));
const local = {...pick(['minorSpacing','minorTest','minorLookahead','collideEarly','smallParks']),
  ...pick(['designRadialCenters','repairCircularRings','rebuildRadialGraph','upstreamCivicCenters'])};
const parcels = pick(['minArea','shrinkSpacing','chanceNoDivide','vacantLots']);
const full = cases.slice(0,2).includes(seed);
const inputs = [settings,{local,options,refineParcelNetwork: features.roadRefinement},{parcels,robot,probabilities},{},{amenityDefaults,robot},{robot}].slice(0,full?6:2);
const manifest = {schema:1,seed,checkpoint:defaultCheckpoint,revision,changes,inputs,
  node:process.version,platform:process.platform,arch:process.arch,lock:readHash('package-lock.json'),
  engine:readHash(enginePath),runner:readHash(new URL(import.meta.url)),hashes:{},seconds:{}};
const save = () => fs.writeFileSync(dir+'/manifest.json',JSON.stringify(manifest,null,2));
async function timed(name,fn){
  const start=performance.now();
  const result=await fn();
  manifest.seconds[name]=(performance.now()-start)/1000;
  console.log(seed,run,name,manifest.seconds[name]);
  save();
  return result;
}
function capture(name,value){
  const json=JSON.stringify(value);
  manifest.hashes[name]=sha(json);
  fs.writeFileSync(dir+'/'+name+'.json.gz',gzipSync(json,{level:1}));
  save();
}
save();
const session=await timed('terrain',()=>createMapCheckpoints(seed,settings));
capture('terrain',session.terrain);
const city=await timed('streets',()=>session.streets(local));
const streets=await timed('profiles',()=>createPedestrianStages(city,{...options,refineParcelNetwork:session.refineParcelNetwork}));
capture('streets',{city,streets:await timed('preview',()=>streets.preview())});
if(full){
  const built=await timed('parcels',()=>session.buildings(parcels));
  const buildings=await timed('buildings',()=>streets.buildings(built,undefined,robot,probabilities));
  capture('buildings',{city:built,...buildings.preview()});
  const ground=await timed('ground',()=>buildings.ground());
  const preview=ground.preview();
  capture('ground',preview);
  const model=await timed('furniture',()=>ground.furniture(undefined,amenityDefaults,robot));
  capture('furniture',{...preview,...model.geometry});
  const result=await timed('clearance',()=>buildPedestrianSemantics(model,robot));
  capture('clearance',result);
  capture('access',{connectivity:result.connectivity,buildings:result.buildings,crossings:result.crossings,parkEntrances:result.parkEntrances,validation:result.validation});
}
const roads=await timed('roadsExport',()=>streets.roadsExport());
capture('roads',roads);
capture('routing',inspectTrafficApproaches(roads.intersectionTraffic,roads.laneLayout.lanes));
manifest.complete=true;
save();
