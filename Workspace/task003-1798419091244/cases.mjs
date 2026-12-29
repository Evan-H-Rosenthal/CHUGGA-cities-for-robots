import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {checkpoints, resolveCheckpoint} from '../../src/engine/pipeline/checkpoints.js';
import * as g from '../../src/engine/pipeline/generation-settings.js';
import {generateMap,createMapCheckpoints,defaults} from '../../public/vendor/mapgenerator/engine.mjs';
import {expandedDefaults,streetGenerationSettings} from '../../src/city/mapgenerator-profiles.js';
import {createPedestrianStages,derivePedestrianGeometry,buildPedestrianSemantics} from '../../src/city/semantics/index.js';
import {robotDefaults} from '../../src/city/semantics/robot.js';
import {amenityDefaults} from '../../src/city/semantics/plaza-activity-settings.js';
const seed='42';
for(const {id} of checkpoints){
 const f=resolveCheckpoint(id);
 const data={...f,robot:robotDefaults,streetSettings:expandedDefaults,amenitySettings:amenityDefaults,parkProbabilities:{ParkManager:33,'ProbableTrain Modified':33,Cells:34},settings:streetGenerationSettings({...defaults,width:350,height:350},f.linearGeneration||f.metricStreets)};
 const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
 const out={id};
 let city,model;
 if(!f.linearGeneration){
 city=await generateMap(seed,data.settings);
 model=derivePedestrianGeometry(city,{metricStreets:f.metricStreets,expandedSettings:f.expandedStreets?expandedDefaults:null});
 }else{
 const session=await createMapCheckpoints(seed,g.terrainSettings(data));
 const inputs=g.streetInputs(data);
 city=await session.streets(inputs.local);
 const streets=createPedestrianStages(city,g.sessionOptions(inputs,session));
 out.streets=hash(streets.preview());
 const b=g.buildingInputs(data);
 const built=await session.buildings(b.parcels);
 const buildings=streets.buildings(built,undefined,b.robot,b.probabilities);
 out.buildings=hash(buildings.preview());
 const ground=buildings.ground();
 out.ground=hash(ground.preview());
 model=ground.furniture(undefined,amenityDefaults,robotDefaults);
 city=built;
 }
 const result=buildPedestrianSemantics(model,robotDefaults);
 out.roads=Object.values(city.roads).flat().length;
 out.footprints=city.buildings.length;
 out.access=result.buildings?.length;
 out.flags=Object.keys(result.validation).filter(k=>result.validation[k]?.length);
 out.final=hash(result);
 console.log(id,out.roads,out.footprints,out.access,out.final.slice(0,8));
 fs.appendFileSync(new URL(process.argv[2]+'.jsonl',import.meta.url),JSON.stringify(out)+'\n');
}
