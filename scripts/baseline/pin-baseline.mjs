import {
  terrainSettings, streetInputs, sessionOptions, buildingInputs, groundInputs, furnitureInputs, clearanceInputs
} from '../../src/engine/pipeline/generation-settings.js';
import { defaultCheckpoint, resolveCheckpoint } from '../../src/engine/pipeline/checkpoints.js';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { buildEngine } from '../../vendor/mapgenerator/build.mjs';
import { expandedDefaults, streetGenerationSettings } from '../../src/engine/roads/mapgenerator-profiles.js';
import { robotDefaults } from '../../src/engine/pedestrian/robot.js';
import { amenityDefaults } from '../../src/engine/plazas/plaza-activity-settings.js';
import { createPedestrianStages, buildPedestrianSemantics } from '../../src/engine/pipeline/stages/index.js';
import { inspectTrafficApproaches } from '../../src/engine/roads/road-refinement.js';

const cases = ['2869955579','540810844','1622297815','2378081591','2830733702'];
const [seed, run] = process.argv.slice(2);
if (!cases.includes(seed) || !/^[\w-]+$/.test(run ?? '')) throw Error('Expected a reference seed and a unique run name');
const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const readHash = file => sha(fs.readFileSync(file));
const dir = 'Workspace/baselines/'+run+'/'+seed;
fs.mkdirSync('Workspace/baselines/'+run,{recursive:true});
fs.mkdirSync(dir);
const revision = git('rev-parse','HEAD');
const changes = git('status','--porcelain','-uno');
if (changes) throw Error('Tracked changes: '+changes);
const enginePath = dir+'/engine.mjs';
await buildEngine(enginePath);
const { createMapCheckpoints, defaults } = await import('../../'+enginePath);
const features = resolveCheckpoint(defaultCheckpoint);
const data = {
  ...features,
  settings: streetGenerationSettings(defaults, true),
  streetSettings: expandedDefaults,
  robot: robotDefaults,
  parkProbabilities: {ParkManager:33,'ProbableTrain Modified':33,Cells:34},
  amenitySettings: amenityDefaults
};
const full = cases.slice(0,2).includes(seed);
const inputs = [terrainSettings(data), streetInputs(data)];
if (full) inputs.push(buildingInputs(data), groundInputs(), furnitureInputs(data), clearanceInputs(data));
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
const session=await timed('terrain',()=>createMapCheckpoints(seed,inputs[0]));
capture('terrain',session.terrain);
const { local } = inputs[1];
const city=await timed('streets',()=>session.streets(local));
const streets=await timed('profiles',()=>createPedestrianStages(city,sessionOptions(inputs[1], session)));
capture('streets',{city,streets:await timed('preview',()=>streets.preview())});
if(full){
  const { parcels, robot, probabilities } = inputs[2];
  const built=await timed('parcels',()=>session.buildings(parcels));
  const buildings=await timed('buildings',()=>streets.buildings(built,undefined,robot,probabilities));
  capture('buildings',{city:built,...buildings.preview()});
  const ground=await timed('ground',()=>buildings.ground());
  const preview=ground.preview();
  capture('ground',preview);
  const model=await timed('furniture',()=>ground.furniture(undefined,inputs[4].amenityDefaults,inputs[4].robot));
  capture('furniture',{...preview,...model.geometry});
  const result=await timed('clearance',()=>buildPedestrianSemantics(model,inputs[5].robot));
  capture('clearance',result);
  capture('access',{connectivity:result.connectivity,buildings:result.buildings,crossings:result.crossings,parkEntrances:result.parkEntrances,validation:result.validation});
}
const roads=await timed('roadsExport',()=>streets.roadsExport());
capture('roads',roads);
capture('routing',inspectTrafficApproaches(roads.intersectionTraffic,roads.laneLayout.lanes));
manifest.complete=true;
save();
